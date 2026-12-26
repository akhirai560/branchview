import json
import os
import shutil
import ssl
import subprocess
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from threading import Thread
from unittest.mock import patch

import branchview as bv
from test_workspace import WorkspaceServer


class SyntheticModel(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def do_POST(self):
        request=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        self.server.requests.append((self.path,self.headers,request))
        if self.path=='/redirect':
            self.send_response(302)
            self.send_header('Location','/v1/chat/completions')
            self.end_headers()
            return
        if self.path=='/limited':
            self.send_response(429)
            self.end_headers()
            self.wfile.write(b'provider-only rate limit body')
            return
        records=json.loads(request['input'] if 'input' in request else request['messages'][-1]['content'])
        content=json.dumps({'groups':[{'name':'Settings','summary':'Add preferences','why':'Related settings',
                                       'ids':[e['i'] for e in records]}]})
        if self.path.endswith('responses'):
            payload={'status':'completed','output':[{'type':'message','content':[{'type':'output_text','text':content}]}]}
        elif self.path.endswith('messages'):
            payload={'stop_reason':'end_turn','content':[{'type':'text','text':content}]}
        else:
            payload={'choices':[{'finish_reason':'stop','message':{'role':'assistant','content':content}}]}
        raw=json.dumps(payload).encode()
        self.send_response(200)
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)


@unittest.skipUnless(shutil.which('openssl'),'Requires openssl for a private TLS fixture')
class TestConnectivity(WorkspaceServer):
    def setUp(self):
        super().setUp()
        cert,key=self.home/'provider.pem',self.home/'provider.key'
        subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-days','1',
                        '-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1',
                        '-keyout',str(key),'-out',str(cert)],capture_output=True,check=True)
        self.mock=HTTPServer(('127.0.0.1',0),SyntheticModel)
        self.mock.requests=[]
        context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(cert,key)
        self.mock.socket=context.wrap_socket(self.mock.socket,server_side=True)
        self.url='https://127.0.0.1:'+str(self.mock.server_port)
        Thread(target=self.mock.serve_forever,args=(0.02,),daemon=True).start()
        self.addCleanup(self.mock.server_close)
        self.addCleanup(self.mock.shutdown)
        os.environ.update(SSL_CERT_FILE=str(cert),BV_AI_KEY='dummy-provider-key',BV_AI_MODEL='test-model',BV_AI='openai')

    def test_host_preview_request_round_trip(self):
        endpoints={'openai':'/v1/chat/completions','responses':'/v1/responses',
                   'azure':'/openai/v1/chat/completions','anthropic':'/v1/messages'}
        for kind,path in endpoints.items():
            with self.subTest(provider=kind):
                os.environ.update(BV_AI=kind,BV_AI_URL=self.url+path)
                bv.CACHE.clear()
                self.mock.requests.clear()
                catalog=self.http('/catalog')
                headers={'X-Branchview-Host':catalog['host']}
                data=self.snapshot()
                refs=[e['ref'] for e in data['events'] if e['kind']=='pr'][:2]
                body={'asOf':data['asOf'],'refs':refs}
                preview=self.http('/ai/preview',body,headers=headers)
                self.assertFalse(self.mock.requests)
                self.assertEqual(preview['profile']['provider'],kind)
                self.assertNotIn(os.environ['BV_AI_KEY'],json.dumps(preview))
                body['signature']=preview['signature']
                response=self.http('/ai/run',body,headers=headers)
                self.assertEqual(response['groups'][0]['ids'],list(range(len(refs))))
                self.assertFalse(response['cached'])
                self.assertTrue(self.http('/ai/run',dict(body,cachedOnly=True),headers=headers)['cached'])
                self.assertEqual(len(self.mock.requests),1)
                received,auth,payload=self.mock.requests[0]
                self.assertEqual(received,path)
                self.assertEqual(payload['model'],'test-model')
                if kind=='anthropic':
                    self.assertEqual(auth['x-api-key'],'dummy-provider-key')
                    self.assertNotIn('Authorization',auth)
                else:
                    self.assertEqual(auth['Authorization'],'Bearer dummy-provider-key')
                    self.assertNotIn('x-api-key',auth)
                actual=payload['input'] if kind=='responses' else payload['messages'][-1]['content']
                self.assertEqual(actual,preview['body'])
                self.assertNotIn('example/site',actual)
                self.assertNotIn('dummy-provider-key',actual)
                self.assertEqual(preview['size'],len(actual.encode()))

    def test_no_redirect_no_automatic_retry_or_untrusted_error_body(self):
        for route in ['/redirect','/limited']:
            with self.subTest(route=route):
                self.mock.requests.clear()
                os.environ['BV_AI_URL']=self.url+route
                result=self.http('/ai/test',{},status=422)
                self.assertNotIn('provider-only',result['error'])
                self.assertNotIn('dummy-provider-key',result['error'])
                self.assertEqual([item[0] for item in self.mock.requests],[route])
                if route=='/limited':
                    self.assertIn('limit',result['error'])


class TestDashboardLaunch(unittest.TestCase):
    def test_browser_process_has_no_branchview_environment(self):
        with patch.dict(os.environ,{'BV_AI_KEY':'example','BV_GITHUB_TOKEN':'token','PATH':'/bin'},clear=True):
            with patch.object(bv.subprocess,'run') as run:
                bv.open_dashboard()
                self.assertEqual(run.call_args.kwargs['env'],{'PATH':'/bin'})
                self.assertEqual(run.call_args.args[0][-1],'http://127.0.0.1:8765/')


class TestRequestLimit(WorkspaceServer):
    def setUp(self):
        super().setUp()
        isolated=patch.object(bv.ai_gateway,'WINDOW',bv.ai_gateway.RequestWindow())
        isolated.start()
        self.addCleanup(isolated.stop)
        os.environ.update(BV_AI='openai',BV_AI_URL='https://model.example/v1/chat/completions',
                          BV_AI_MODEL='example-model',BV_AI_KEY='local-dummy-key',BV_AI_MAX_PER_HOUR='1')

    def test_limit_blocks_dispatch_across_features_and_reopens_after_one_hour(self):
        with patch.object(bv,'request',side_effect=TimeoutError()) as model,patch.object(bv.ai_gateway.time,'monotonic',return_value=30) as clock:
            self.assertEqual(self.http('/ai/usage')['used'],0)
            self.http('/ai/test',{},status=422)
            self.assertEqual(model.call_count,1)
            clock.return_value=1220
            status=self.http('/ai/usage')
            self.assertEqual(status['limit'],1)
            self.assertFalse(status['available'])
            self.assertGreater(status['wait'],2000)
            result=self.http('/ai/test',{},status=422)
            self.assertIn('local hourly',result['error'])
            os.environ['BV_AVATAR_AI']='openai'
            avatar=self.http('/avatar',dict(prompt='Illustrated hat'),status=422)
            self.assertIn('local hourly',avatar['error'])
            self.assertEqual(model.call_count,1)
            clock.return_value=3630
            self.assertTrue(self.http('/ai/usage')['available'])
            self.http('/ai/test',{},status=422)
            self.assertEqual(model.call_count,2)

    def test_paused_host_never_sends_to_a_model(self):
        os.environ['BV_AI_MAX_PER_HOUR']='0'
        with patch.object(bv,'request') as send:
            status=self.http('/ai/usage')
            self.assertFalse(status['available'])
            self.http('/ai/test',{},status=422)
            send.assert_not_called()
        for bad in ('','-5','5.5','1e1','true','10000'):
            os.environ['BV_AI_MAX_PER_HOUR']=bad
            with self.assertRaises(ValueError):
                bv.ai_gateway.request_limit()

    def test_preview_and_cached_answers_do_not_consume_allowance(self):
        data=self.snapshot()
        ref=next(e['ref'] for e in data['events'] if e['kind']=='pr')
        query=dict(asOf=data['asOf'],refs=[ref])
        groups=[dict(name='Preview',summary='Test',why='Evidence',ids=[0])]
        with patch.object(bv,'request',return_value=dict(choices=[dict(message=dict(content=json.dumps(dict(groups=groups))))])) as provider:
            preview=self.http('/ai/preview',query)
            self.assertEqual(preview['usage']['used'],0)
            query['signature']=preview['signature']
            self.assertFalse(self.http('/ai/run',query)['cached'])
            self.assertTrue(self.http('/ai/run',dict(query,cachedOnly=True))['cached'])
            self.assertEqual(self.http('/ai/usage')['used'],1)
            provider.assert_called_once()
