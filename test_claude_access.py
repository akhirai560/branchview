import json
from unittest.mock import Mock, patch
from urllib.error import HTTPError

import branchview as bv
from claude_access import Claude, BASE
from test_plan_access import MemoryStore
from test_workspace import WorkspaceServer


def message(data):
    return {'content':[{'type':'text','text':json.dumps(data)}], 'stop_reason':'end_turn'}


class TestClaude(WorkspaceServer):
    def setUp(self):
        super().setUp()
        self.store=MemoryStore()
        self.request=Mock(return_value={'data':[{'id':'claude-example'},{'id':'claude-sonnet-example'}]})
        self.account=Claude(self.home,self.request,self.store)
        ctx=patch.object(bv,'CLAUDE',self.account)
        ctx.start()
        self.addCleanup(ctx.stop)
        self.setup=dict(action='connect',model='',key='sk-ant-'+'fake'*6)

    def post(self,path,data,status=200):
        return self.http('/ai/'+path,data,status,{'Origin':'http://'+bv.HOST})

    def test_host_only_verify_restore_and_disconnect(self):
        self.http('/ai/claude',self.setup,403)
        self.post('claude',dict(self.setup,url='https://example.org'),422)
        self.post('claude',dict(self.setup,key='invalid'),422)
        self.request.assert_not_called()
        result=self.post('claude',self.setup)
        self.assertEqual(result,{'model':'claude-sonnet-example','ready':True})
        self.request.assert_called_once_with(BASE+'models?limit=100',{'x-api-key':self.setup['key'],'anthropic-version':'2023-06-01'})
        self.assertEqual(Claude(self.home,self.request,self.store).status(),result)
        self.assertNotIn(self.setup['key'],str(self.http('/catalog')))
        self.assertNotIn('claude',bv.catalog(self.cfg,False)['connections'])
        self.request.side_effect=HTTPError(BASE,401,'denied',{},None)
        self.post('claude',dict(self.setup,key='sk-ant-'+'other'*6),422)
        self.assertEqual(self.store.value['key'],self.setup['key'])
        self.assertFalse(self.post('claude',dict(action='disconnect'))['ready'])
        self.assertFalse(self.store.value)

    def test_chat_isolated_from_environment_and_chatgpt(self):
        data=dict(provider='claude',messages=[dict(role='user',content='Hello')])
        self.post('ask',data,422)
        self.post('claude',self.setup)
        self.request.return_value=message({'answer':'Hello back'})
        with patch.dict('os.environ',BV_AI_KEY='unrelated'),patch.object(bv.CHATGPT,'complete') as other:
            self.assertEqual(self.post('ask',data),{'answer':'Hello back'})
            other.assert_not_called()
        url,headers,body=self.request.call_args.args
        self.assertEqual(url,BASE+'messages')
        self.assertEqual(headers['x-api-key'],self.setup['key'])
        self.assertNotIn(self.setup['key'],str(body))
        self.assertEqual(body['model'],'claude-sonnet-example')
        self.assertIn('Hello',body['messages'][0]['content'])

    def test_daily_and_preview(self):
        self.post('claude',self.setup)
        data=self.snapshot()
        ref=next(e['ref'] for e in data['events'] if e['kind']=='pr')
        req=dict(provider='claude',asOf=data['asOf'])
        self.request.return_value=message({'text':'Team draft'})
        result=self.post('insights',dict(req,kind='daily',generate=True,rows=[[ref,1]]))
        self.assertEqual(result,{'text':'Team draft'})
        req.update(refs=[ref])
        preview=self.post('preview',req)
        self.assertEqual(preview['profile']['provider'],'claude')
        self.post('run',req,409)
        groups=[dict(name='Change',ids=[0],summary='One PR',why='Shared key')]
        self.request.return_value=message(dict(groups=groups))
        self.assertEqual(self.post('run',dict(req,signature=preview['signature']))['groups'],groups)

    def test_replaced_credential_requires_schedule_reapproval(self):
        import datetime as dt
        import insights
        self.post('claude',self.setup)
        path=self.home/'standups.json'
        now=dt.datetime(2026,12,28,8,0)
        options=dict(enabled=True,time='09:00',days=[0],provider='claude')
        insights.schedule(path,options,now,self.account)
        self.post('claude',self.setup)
        self.request.reset_mock()
        insights.tick(path,now.replace(hour=10),lambda:dict(tasks=[dict(title='Test')]),
                      bv.CHATGPT,None,claude=self.account)
        self.request.assert_not_called()
        self.assertIn('Review and save',insights.load(path)['error'])
