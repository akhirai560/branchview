import json
import os
import unittest
from io import BytesIO
from unittest.mock import Mock, patch
from urllib.error import HTTPError, URLError

import ai_gateway as ai
import branchview


ENDPOINT='https://gateway.example.invalid/private/v1/chat/completions'
AZURE='https://resource.example.invalid/openai/v1/chat/completions'
LOOPBACK='http://127.0.0.1:11434/api/chat'
KEY='unit-test-credential'
MODEL='model-v2'
PROMPT='[{"i": 0, "title": "Synthetic review"}]'
SYSTEM='Group these changes. Return a JSON object.'
CONTENT='{"groups":[{"ids":[0]}]}'
EXPECTED={'groups':[{'ids':[0]}]}


def chat_response(text=CONTENT):
    return {'choices':[{'finish_reason':'stop','message':{'role':'assistant','content':text}}]}


class TestGateway(unittest.TestCase):
    def setUp(self):
        clean=patch.dict(os.environ,{'BV_AI_KEY':KEY,'BV_AI_MODEL':MODEL,'BV_AI_URL':ENDPOINT},clear=True)
        clean.start()
        self.addCleanup(clean.stop)
        self.send=Mock(return_value=chat_response())

    def call(self,provider='openai',url=ENDPOINT,model=MODEL,payload=PROMPT,system=SYSTEM,budget=400,request=None):
        return ai.call(provider,url,model,payload,system,budget,request or self.send)

    def assert_failure(self,category,**kwargs):
        with self.assertRaises(ai.GatewayError) as result:
            self.call(**kwargs)
        exc=result.exception
        self.assertEqual(exc.code,category)
        self.assertEqual(str(exc),ai.safe_error(exc))
        for private in (KEY,PROMPT,'private detail',ENDPOINT):
            self.assertNotIn(private,ai.safe_error(exc))

    def test_off_unknown_and_default_are_inert(self):
        for name in (None,'','off'):
            status=ai.describe(name)
            self.assertFalse(status['enabled'])
            self.assertFalse(status['ready'])
            self.assertEqual(status['model'],'')
            self.assertEqual(status['host'],'')
            self.assert_failure('config',provider=name)
        self.assertNotIn(KEY,json.dumps(ai.describe(KEY)))
        self.assert_failure('config',provider='unconfigured-model')
        self.send.assert_not_called()

    def test_describe_only_exposes_validated_labels(self):
        self.assertEqual(ai.describe('openai'),dict(enabled=True,ready=True,provider='openai',
                         host='gateway.example.invalid',model=MODEL,issue=''))
        os.environ.pop('BV_AI_KEY')
        status=ai.describe('openai')
        self.assertIn('BV_AI_KEY',status['issue'])
        self.assertFalse(status['ready'])
        self.assert_failure('config')
        os.environ['BV_AI_URL']=LOOPBACK
        self.assertTrue(ai.describe('ollama')['ready'])
        self.send.assert_not_called()

    def test_remote_requests_require_explicit_clean_https_endpoints(self):
        for url in ('','http://gateway.example.invalid/test','https://gateway.example.invalid',
                    ENDPOINT+'#anchor',ENDPOINT+'?token='+KEY,'https://user:pass@gateway.example.invalid/path',
                    'https://bad\\site.example.invalid/v1','https://site.example.invalid:70000/v1',
                    'https://site.example.invalid:0/v1',ENDPOINT+'\n',ENDPOINT+'/'+KEY):
            with self.subTest(url=url):
                os.environ['BV_AI_URL']=url
                status=ai.describe('openai')
                self.assertFalse(status['ready'])
                self.assertFalse(status['host'])
                self.assertNotIn(KEY,json.dumps(status))
                self.assert_failure('config',url=url)
        self.send.assert_not_called()

    def test_rejects_invalid_credentials_and_accidental_reuse(self):
        for key in ('','Bearer '+KEY,'ghp_example','line\r\nheader','unit test','é'):
            os.environ['BV_AI_KEY']=key
            self.assert_failure('config')
        os.environ.update(BV_AI_KEY=KEY,BV_GITHUB_TOKEN=KEY)
        self.assert_failure('config')
        os.environ['BV_GITHUB_TOKEN']='some-other-credential'
        self.assert_failure('config',payload='Title '+os.environ['BV_GITHUB_TOKEN'])
        self.assert_failure('config',payload=KEY)
        self.assert_failure('config',model=KEY)
        self.assert_failure('config',system=KEY)
        self.send.assert_not_called()

    def test_known_endpoint_mismatch_stops_before_any_data_transfer(self):
        for protocol,path in [('openai','responses'),('openai','messages'),('responses','chat/completions'),
                              ('anthropic','responses')]:
            endpoint='https://gateway.example.invalid/v1/'+path
            os.environ['BV_AI_URL']=endpoint
            self.assertFalse(ai.describe(protocol)['ready'])
            self.assert_failure('config',provider=protocol,url=endpoint)
        self.send.assert_not_called()
        os.environ['BV_AI_URL']='https://gateway.example.invalid/custom'
        self.assertTrue(ai.describe('responses')['ready'])

    def test_openai_and_azure_chat_completion_formats(self):
        for provider,url in [('openai',ENDPOINT),('azure',AZURE),('azure',AZURE+'?api-version=v1')]:
            with self.subTest(provider=provider,url=url):
                self.send.reset_mock()
                self.assertEqual(self.call(provider,url),EXPECTED)
                self.send.assert_called_once()
                endpoint,headers,body=self.send.call_args.args
                self.assertEqual(endpoint,url)
                self.assertEqual(headers,{'Authorization':'Bearer '+KEY,'Content-Type':'application/json'})
                self.assertEqual(body,dict(model=MODEL,max_completion_tokens=400,store=False,
                                 messages=[dict(role='system',content=SYSTEM),dict(role='user',content=PROMPT)],
                                 response_format=dict(type='json_object')))
        self.assert_failure('config',provider='azure',url=ENDPOINT)
        self.assert_failure('config',provider='azure',url=AZURE+'?api-key='+KEY)

    def test_synthetic_https_request_uses_existing_transport_without_redirects(self):
        with patch.object(branchview.http,'build_opener') as build:
            opener=build.return_value
            opener.open.return_value=BytesIO(json.dumps(chat_response()).encode())
            result=self.call(request=branchview.request)
            self.assertEqual(result,EXPECTED)
            self.assertIsInstance(build.call_args.args[0],branchview.NoRedirect)
            opener.open.assert_called_once()
            req=opener.open.call_args.args[0]
            self.assertEqual(req.get_method(),'POST')
            self.assertEqual(req.full_url,ENDPOINT)
            self.assertEqual(req.get_header('Authorization'),'Bearer '+KEY)
            self.assertNotIn(KEY,req.data.decode())
            self.assertEqual(json.loads(req.data)['messages'][-1]['content'],PROMPT)
            self.assertIsNone(build.call_args.args[0].redirect_request(req,None,307,None,{},'https://other.invalid'))

    def test_responses_reads_message_blocks_and_skips_reasoning(self):
        url='https://gateway.example.invalid/v1/responses'
        self.send.return_value=dict(status='completed',output=[
            {'type':'reasoning','summary':[{'text':'private detail'}]},
            dict(type='message',role='assistant',status='completed',
                 content=[dict(type='output_text',text=CONTENT[:6]),dict(type='output_text',text=CONTENT[6:])])])
        self.assertEqual(self.call('responses',url),EXPECTED)
        self.send.assert_called_once()
        self.assertEqual(self.send.call_args.args[2],dict(model=MODEL,input=PROMPT,instructions=SYSTEM,store=False,
                         max_output_tokens=400,text=dict(format=dict(type='json_object'))))
        self.send.return_value=dict(output_text=CONTENT)
        self.assertEqual(self.call('responses',url),EXPECTED)

    def test_anthropic_messages_use_separate_system_and_key(self):
        url='https://gateway.example.invalid/v1/messages'
        self.send.return_value=dict(stop_reason='end_turn',content=[
            dict(type='thinking',thinking='private detail'),dict(type='text',text=CONTENT)])
        self.assertEqual(self.call('anthropic',url),EXPECTED)
        self.send.assert_called_once()
        _,headers,body=self.send.call_args.args
        self.assertNotIn('Authorization',headers)
        self.assertEqual(headers['x-api-key'],KEY)
        self.assertEqual(headers['anthropic-version'],'2023-06-01')
        self.assertEqual(body,dict(model=MODEL,system=SYSTEM,max_tokens=400,messages=[dict(role='user',content=PROMPT)]))

    def test_ollama_rejects_remote_cloud_and_nonchat_endpoints(self):
        with patch.object(ai,'local_chat') as post:
            for url in ('http://localhost:11434/api/chat','https://127.0.0.1/api/chat',
                        'http://10.0.0.2:11434/api/chat','http://127.0.0.1:11434/api/generate',
                        'http://user@127.0.0.1:11434/api/chat',LOOPBACK+'?token=demo',ENDPOINT):
                self.assert_failure('config',provider='ollama',url=url)
            for model in ('model:cloud','model:8b-cloud','cloud/model','model-cloud:latest','model:CLouD'):
                self.assert_failure('config',provider='ollama',url=LOOPBACK,model=model)
            post.assert_not_called()
        self.send.assert_not_called()

    def test_ollama_numeric_loopback_without_proxy_or_credentials(self):
        os.environ.update(HTTP_PROXY='http://other.invalid',HTTPS_PROXY='https://other.invalid')
        for host,url in [('127.0.0.1',LOOPBACK),('::1','http://[::1]:11434/api/chat')]:
            with patch.object(ai.http.client,'HTTPConnection') as client:
                connection=client.return_value
                response=connection.getresponse.return_value
                response.status=200
                response.read.return_value=json.dumps(dict(done=True,done_reason='stop',
                    message=dict(content='```json\n'+CONTENT+'\n```'))).encode()
                self.assertEqual(self.call('ollama',url,model='model:4b'),EXPECTED)
                client.assert_called_once_with(host,11434,timeout=40)
                connection.request.assert_called_once()
                method,path,payload,headers=connection.request.call_args.args
                self.assertEqual((method,path),('POST','/api/chat'))
                self.assertNotIn(KEY,payload.decode()+json.dumps(headers))
                self.assertEqual(json.loads(payload),dict(model='model:4b',format='json',stream=False,
                    options=dict(num_predict=400),messages=[dict(role='system',content=SYSTEM),dict(role='user',content=PROMPT)]))
                connection.close.assert_called_once()
        self.send.assert_not_called()

    def test_ollama_rejects_redirect_partial_and_oversized_responses(self):
        for status,data in ((307,b''),(200,b'x'*(ai.MAX_RESPONSE_BYTES+1)),(200,b'{"done":false}')):
            with patch.object(ai.http.client,'HTTPConnection') as client:
                conn=client.return_value
                response=conn.getresponse.return_value
                response.status=status
                response.read.return_value=data
                self.assert_failure('protocol',provider='ollama',url=LOOPBACK)
                conn.request.assert_called_once()
                conn.close.assert_called_once()
        self.send.assert_not_called()

    def test_limits_are_enforced_before_and_after_model_call(self):
        for budget in (0,-1,True,1.5,8193):
            self.assert_failure('config',budget=budget)
        self.assert_failure('protocol',payload='x'*ai.MAX_REQUEST_BYTES)
        self.assert_failure('protocol',payload='文'*ai.MAX_REQUEST_BYTES)
        self.send.assert_not_called()
        self.send.return_value=chat_response(' '*ai.MAX_RESPONSE_BYTES+CONTENT)
        self.assert_failure('protocol')
        self.send.assert_called_once()

    def test_refusal_error_and_incomplete_payloads_never_look_successful(self):
        for provider,answer in [
            ('openai',dict(choices=[dict(finish_reason='length',message=dict(content=CONTENT))])),
            ('openai',dict(choices=[dict(message=dict(content=CONTENT,refusal='private detail'))])),
            ('responses',dict(status='incomplete',output_text=CONTENT)),
            ('responses',dict(output=[dict(type='function_call')],output_text=CONTENT)),
            ('anthropic',dict(stop_reason='max_tokens',content=[dict(type='text',text=CONTENT)])),
            ('anthropic',dict(content=[dict(type='tool_use')])),
            ('openai',chat_response('{"data": "private detail marks invalid JSON"')),
            ('openai',chat_response(json.dumps(dict(value=KEY)))),
            ('openai',chat_response('{"groups":[],"groups":[1]}')),
            ('openai',chat_response('{"value":NaN}')),
            ('openai',chat_response('[]'))]:
            self.send.return_value=answer
            self.assert_failure('protocol',provider=provider,url='https://gateway.example.invalid/custom')

    def test_all_errors_are_safe_and_single_attempt(self):
        for exc,category in [(TimeoutError(KEY),'timeout'),(URLError(TimeoutError(KEY)),'timeout'),
                             (OSError(KEY),'config'),(ValueError(KEY),'protocol')]:
            self.send.reset_mock()
            self.send.side_effect=exc
            self.assert_failure(category)
            self.send.assert_called_once()
        for status,category in [(401,'auth'),(403,'auth'),(429,'quota'),(408,'timeout'),(404,'config'),(307,'protocol')]:
            self.send.reset_mock()
            self.send.side_effect=HTTPError(ENDPOINT,status,KEY,{},BytesIO(b'private detail'))
            self.assert_failure(category)
            self.send.assert_called_once()
        self.send.side_effect=None
        self.send.return_value=dict(error=dict(code='insufficient_quota',message=KEY))
        self.assert_failure('quota')
