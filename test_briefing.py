import json
import os
from http.server import BaseHTTPRequestHandler, HTTPServer
from threading import Thread
from unittest.mock import patch

import ai_gateway
import branchview as bv
import briefing
from test_workspace import WorkspaceServer


def response(ids):
    return dict(groups=[dict(name='Checkout',summary='Add a payment form',why='Common issue key',ids=ids)])


class TestBriefing(WorkspaceServer):
    def setUp(self):
        super().setUp()
        os.environ.update(BV_AI='openai',BV_AI_URL='https://gateway.example/v1/chat/completions',
                          BV_AI_KEY='testing-only-private',BV_AI_MODEL='testing-model')

    def test_settings_never_include_secret_or_full_url(self):
        os.environ.update(BV_GITHUB_TOKEN='secret-github',BV_BITBUCKET_TOKEN='secret-bb')
        meta=self.http('/catalog')
        self.assertTrue(meta['ai'])
        self.assertFalse(meta['aiSettings']['auto'])
        self.assertEqual(meta['aiSettings']['grouping']['host'],'gateway.example')
        for key in ('BV_AI_KEY','BV_AI_URL','BV_GITHUB_TOKEN','BV_BITBUCKET_TOKEN'):
            self.assertNotIn(os.environ[key],json.dumps(meta))

    def test_manual_default_does_not_send_on_refresh(self):
        with patch.object(bv,'infer') as contact:
            data=self.snapshot()
            self.assertEqual(data['groupMode'],'local')
            contact.assert_not_called()

    def test_allowlist_and_stale_preview(self):
        self.cfg['ai_repositories']=[self.specs[0]]
        data=self.snapshot([0,1])
        selected=[e['ref'] for e in data['events'] if e['kind']=='pr' and e['r']==0][:3]
        other=next(e['ref'] for e in data['events'] if e['r']==1 and e['kind']=='pr')
        self.assertEqual(data['eligible'],[0])
        q={'asOf':data['asOf'],'refs':selected}
        with patch.object(bv,'request') as send:
            self.http('/ai/preview',dict(q,refs=[other]),status=403)
            self.http('/ai/preview',dict(q,extra=['description']),status=403)
            self.http('/ai/preview',dict(q,asOf=0),status=409)
            self.http('/ai/run',q,status=409)
            draft=self.http('/ai/preview',q)
            self.assertNotIn('example/site',json.dumps(draft))
            self.assertNotIn('internal text',json.dumps(draft))
            for row in draft['records']:
                self.assertEqual(set(row),{'i','repo','title','status'})
            self.http('/ai/run',dict(q,refs=selected[1:],signature=draft['signature']),status=409)
            self.http('/ai/run',dict(q,signature=draft['signature'],cachedOnly=True),status=409)
            send.assert_not_called()
        self.snapshot([1],[0])
        self.http('/ai/run',dict(q,signature=draft['signature']),status=409)

    def test_cache_and_manual_approval(self):
        data=self.snapshot()
        selected=[e['ref'] for e in data['events'] if e['kind']=='pr'][:3]
        q=dict(asOf=data['asOf'],refs=selected,extra=['branch'])
        with patch.object(bv,'request',return_value={'choices':[{'message':{'content':json.dumps(response([0,1,2]))}}]}) as send:
            draft=self.http('/ai/preview',q)
            self.assertFalse(draft['cached'])
            self.assertIn('branch',draft['records'][0])
            send.assert_not_called()
            run=dict(q,signature=draft['signature'])
            self.assertFalse(self.http('/ai/run',run)['cached'])
            self.assertTrue(self.http('/ai/preview',q)['cached'])
            self.assertTrue(self.http('/ai/run',dict(run,cachedOnly=True))['cached'])
            self.assertEqual(send.call_count,1)
            body=send.call_args.args[2]
            self.assertEqual(body['messages'][-1]['content'],draft['body'])
            self.assertEqual(body['messages'][0]['content'],draft['system'])
            self.assertFalse(body['store'])
            self.assertNotIn('testing-only-private',json.dumps(body))

    def test_synthetic_probe_and_invalid_reply(self):
        with patch.object(bv,'request',return_value={'choices':[{'message':{'content':json.dumps(response([0]))}}]}) as send:
            self.assertTrue(self.http('/ai/test',{})['ready'])
            self.assertEqual(json.loads(send.call_args.args[2]['messages'][-1]['content']),briefing.SAMPLE)
            self.http('/ai/test',{'arbitrary':'data'},status=400)
            self.assertEqual(send.call_count,1)
        with patch.object(bv,'request',side_effect=TimeoutError('secret details')):
            self.assertEqual(self.http('/ai/test',{},status=422)['error'],ai_gateway.ERRORS['timeout'])
        for ids in [[1],[0,0],['0'],[],[True]]:
            with self.assertRaises(ValueError):
                briefing.validate_groups(response(ids)['groups'],1)

    def test_config_error_stops_requests(self):
        for value in ['http://example.org','https://person:secret@example.org/api','https://example.org/api?test=secret']:
            os.environ['BV_AI_URL']=value
            with patch.object(bv,'request') as send:
                self.assertFalse(self.http('/catalog')['ai'])
                self.http('/ai/test',{},status=403)
                send.assert_not_called()

    def test_redaction(self):
        for value in ('testing-only-private','https://example.org/foo','demo@example.org','api_key=ABCDEF','ghp_1234567890','sk-secretsecret'):
            self.assertNotIn(value,briefing.minimize('Ticket '+value,120))

    def test_explicit_automatic_mode_honours_restricted_repos(self):
        os.environ['BV_AI_MODE']='refresh'
        self.cfg['ai_repositories']=[self.specs[0]]
        with patch.object(bv,'infer') as send:
            data=self.snapshot([0,1])
            self.assertEqual(data['groupMode'],'local')
            self.assertTrue(any('allowlist' in w for w in data['warnings']))
            send.assert_not_called()

    def test_loopback_ollama_protocol_end_to_end(self):
        requests=[]
        class LocalModel(BaseHTTPRequestHandler):
            def log_message(self,*args):
                pass

            def do_POST(self):
                body=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                requests.append((self.path,self.headers,body))
                result=dict(done=True,message=dict(role='assistant',content=json.dumps(response([0]))))
                self.send_response(200)
                self.send_header('Content-Type','application/json')
                self.end_headers()
                self.wfile.write(json.dumps(result).encode())
        with HTTPServer(('127.0.0.1',0),LocalModel) as server:
            Thread(target=server.serve_forever,args=(.02,),daemon=True).start()
            try:
                os.environ.update(BV_AI='ollama',BV_AI_URL=f'http://127.0.0.1:{server.server_port}/api/chat',
                                  BV_AI_MODEL='local:test')
                self.assertTrue(self.http('/ai/test',{})['ready'])
            finally:
                server.shutdown()
        self.assertEqual(len(requests),1)
        path,headers,payload=requests[0]
        self.assertEqual(path,'/api/chat')
        self.assertNotIn('Authorization',headers)
        self.assertFalse(payload['stream'])
        self.assertEqual(payload['format'],'json')
