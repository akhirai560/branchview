import json
import time
from urllib.parse import urlsplit, parse_qs, urlencode
from unittest.mock import patch

import branchview as bv
import chatgpt_api as api
import chatgpt_oauth as oauth
import plan_access
from test_workspace import WorkspaceServer


class MemoryStore:
    def __init__(self):
        self.value = {}

    def read(self):
        return dict(self.value)

    def write(self, data):
        self.value = dict(data)


class TestPlan(WorkspaceServer):
    def setUp(self):
        super().setUp()
        self.auth = plan_access.Account(self.home,bv.HOST,MemoryStore())
        ctx = patch.object(bv,'CHATGPT',self.auth)
        ctx.start()
        self.addCleanup(ctx.stop)

    def post(self,name,data=None,status=200):
        return self.http('/ai/'+name, data or {},status,{'Origin':'http://'+bv.HOST})

    def connected(self):
        record = dict(access_token='test-oauth-secret',refresh_token='test-refresh',expires_at=time.time()+900,
                      registration={'client_id':'oaiapp_test','subject':'person'},email='test@example.org')
        self.auth.store.write(dict(record=record,registration=record['registration']))
        return record

    def test_local_sign_in_and_sign_out(self):
        self.http('/ai/login',{},403)
        self.assertEqual(self.post('account')['state'],'disconnected')
        start = self.post('login')
        self.assertEqual(start['state'],'waiting')
        params = parse_qs(urlsplit(start['url']).query)
        self.assertEqual(params['agent_name_hint'],['Branchview'])
        self.assertNotIn('code_verifier',params)
        self.http('/auth/callback?state=invalid&code=x',status=400)
        self.assertEqual(self.post('account')['state'],'waiting')
        callback = '/auth/callback?'+urlencode(dict(state=params['state'][0],code='fake',client_id='oaiapp_test'))
        with patch.object(oauth,'exchange',return_value=self.connected()):
            self.assertIn(b'connected',self.http(callback,headers={'Sec-Fetch-Site':'cross-site'}))
        self.http(callback,status=400)
        status = self.post('account')
        self.assertEqual(status['state'],'connected')
        self.assertNotIn('secret',json.dumps(status))
        with patch.object(oauth,'revoke') as revoke:
            self.assertEqual(self.post('logout')['state'],'disconnected')
            revoke.assert_called_once()
        self.assertEqual(list(self.auth.store.value),['registration'])

    def test_ask_checks_roles_and_renews(self):
        req = dict(provider='chatgpt', messages=[dict(role='user',content='Which task is next?')])
        self.post('ask',req,422)
        record=self.connected()
        self.post('ask',dict(req,messages=[dict(role='system',content='test')]),422)
        self.post('ask',dict(req,endpoint='other'),422)
        with patch.object(api,'models',return_value=['example-model']),patch.object(api,'complete',
                side_effect=[api.PlanExpired('expired'),'Do A']) as send,patch.object(oauth,'refresh',
                return_value=dict(record,access_token='renewed')) as renew:
            self.assertEqual(self.post('ask',req),dict(answer='Do A'))
            renew.assert_called_once()
            self.assertEqual(send.call_args.args[0],'renewed')
            self.assertEqual(json.loads(send.call_args.args[-1]),req['messages'])
            self.assertNotIn('example/site',send.call_args.args[-1])

    def test_plan_grouping_requires_approved_preview(self):
        data=self.snapshot()
        self.connected()
        req=dict(provider='chatgpt',asOf=data['asOf'],refs=[next(e['ref'] for e in data['events'] if e['kind']=='pr')])
        result={'groups':[dict(name='Change',ids=[0],summary='One PR',why='Shared key')]}
        with patch.object(api,'models',return_value=['example-model']),patch.object(api,'complete',return_value=json.dumps(result)) as send:
            preview=self.post('preview',req)
            self.assertNotIn('example/site',preview['body'])
            self.assertEqual(preview['profile']['provider'],'chatgpt')
            self.post('run',req,409)
            send.assert_not_called()
            actual=self.post('run',dict(req,signature=preview['signature']))
            self.assertEqual(actual['groups'],result['groups'])
            send.assert_called_once()
            self.assertEqual(send.call_args.args[-1],preview['body'])
