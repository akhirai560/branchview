import http.client
import ipaddress
import json
import os
import re
import time
from collections import deque
from threading import Lock
from urllib.error import HTTPError, URLError
from urllib.parse import unquote, urlsplit

PROVIDERS=('openai','responses','anthropic','azure','ollama')
ROUTES={
    '/v1/chat/completions':('openai','azure'),
    '/v1/responses':('responses',),
    '/v1/messages':('anthropic',)
}
MAX_REQUEST_BYTES=256*1024
MAX_RESPONSE_BYTES=512*1024
MAX_OUTPUT_TOKENS=8192
ERRORS={
    'budget':'The local hourly request limit has been reached. Check Company AI for usage and reset time.',
    'auth':'The model service denied access. Check your API key and model permissions.',
    'quota':'The model service reported a rate or spending limit. Check your allowance before retrying.',
    'timeout':'The model service timed out. Check its availability or try a smaller selection.',
    'config':'Check the selected provider, endpoint, network access, model and credential settings.',
    'protocol':'The request or response was incomplete, too large or in an unexpected format. Check the API format and model output limit.'
}
MODEL=re.compile(r'[A-Za-z0-9_][A-Za-z0-9_.:/+-]{0,191}')
HOST_LABEL=re.compile(r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?')
OLLAMA_HINT='Set BV_AI_URL to the numeric loopback address of your local Ollama server, including its port and /api/chat.'
HTTPS_HINT='Set BV_AI_URL to the full approved HTTPS endpoint. Leave out credentials, queries and fragments.'


def request_limit():
    value=os.getenv('BV_AI_MAX_PER_HOUR')
    if value is None:
        return None
    if not re.fullmatch(r'[0-9]{1,4}',value):
        raise ValueError('Choose an integer from 0 to 9999 for BV_AI_MAX_PER_HOUR.')
    return int(value)


class RequestWindow:
    def __init__(self):
        self.lock=Lock()
        self.attempts=deque(maxlen=10000)

    def status(self,reserve=False):
        with self.lock:
            now=time.monotonic()
            while self.attempts and self.attempts[0]<=now-3600:
                self.attempts.popleft()
            limit=request_limit()
            used=len(self.attempts)
            allowed=limit is None or used<limit
            if reserve:
                if not allowed:
                    raise GatewayError('budget')
                self.attempts.append(now)
                return
            wait=0
            if limit and not allowed:
                wait=int(self.attempts[used-limit]+3600-now)+1
            return dict(used=used,limit=limit,wait=wait,available=allowed)


WINDOW=RequestWindow()


class GatewayError(ValueError):
    def __init__(self,code):
        self.code=code if code in ERRORS else 'protocol'
        super().__init__(ERRORS[self.code])


def status_code(status):
    if status in (401,403):
        return 'auth'
    if status in (402,429):
        return 'quota'
    if status in (408,504):
        return 'timeout'
    if status in (404,405):
        return 'config'
    return 'protocol'


def classify(exc):
    if isinstance(exc,GatewayError):
        return exc.code
    if isinstance(exc,HTTPError):
        return status_code(exc.code)
    if isinstance(exc,TimeoutError) or isinstance(exc,URLError) and isinstance(exc.reason,TimeoutError):
        return 'timeout'
    if isinstance(exc,OSError):
        return 'config'
    return 'protocol'


def safe_error(exc):
    return ERRORS.get(classify(exc),ERRORS['protocol'])


def contains_credential(text):
    if 'sk-ant-' in text:
        return True
    for field in ('BV_AI_KEY','BV_GITHUB_TOKEN','BV_BITBUCKET_TOKEN'):
        value=os.environ.get(field)
        if value and (text==value or len(value)>=8 and value in text):
            return True
    return False


def parse_endpoint(provider,url):
    if (not isinstance(url,str) or not 1<=len(url)<=2048 or not url.isascii()
            or not url.isprintable() or any(c in url for c in (' ','#','\\'))
            or contains_credential(unquote(url))):
        return None
    try:
        endpoint=urlsplit(url)
        host=endpoint.hostname
        port=endpoint.port
        if not host or port==0 or endpoint.username is not None or endpoint.netloc.endswith(':'):
            return None
        if provider=='ollama':
            if (endpoint.scheme not in ('http','https') or not port or host not in ('127.0.0.1','::1')
                    or endpoint.path!='/api/chat' or '?' in url):
                return None
            return endpoint
        if endpoint.scheme!='https' or not endpoint.path:
            return None
        if ':' in host:
            if '%' in host or ipaddress.ip_address(host).version!=6:
                return None
        elif len(host)>253 or not all(HOST_LABEL.fullmatch(part) for part in host.split('.')):
            return None
        if '?' in url and not (provider=='azure' and endpoint.query in ('api-version=v1','api-version=preview')):
            return None
        if provider=='azure' and not endpoint.path.rstrip('/').endswith('/openai/v1/chat/completions'):
            return None
        return endpoint
    except ValueError:
        return None


def settings(provider,url,model,key):
    enabled=provider not in (None,'','off')
    name=provider if provider in PROVIDERS else 'unknown' if enabled else 'off'
    status=dict(enabled=enabled,ready=False,provider=name,host='',model='',issue='')
    if not enabled:
        return status
    if name=='unknown':
        status['issue']='Choose openai, responses, anthropic, azure, ollama or off.'
        return status
    endpoint=parse_endpoint(provider,url)
    if not endpoint:
        if provider=='azure':
            status['issue']='Set BV_AI_URL to an approved Azure HTTPS endpoint ending in /openai/v1/chat/completions.'
        else:
            status['issue']=OLLAMA_HINT if provider=='ollama' else HTTPS_HINT
        return status
    status['host']=endpoint.hostname
    for path,compatible in ROUTES.items():
        if endpoint.path.rstrip('/').endswith(path) and provider not in compatible:
            status['issue']='The endpoint path does not match the selected provider. Check BV_AI_URL and the API format.'
            return status
    if (not isinstance(model,str) or not MODEL.fullmatch(model) or '//' in model or contains_credential(model)
            or model.lower().startswith(('sk-','ghp_','github_pat_','xoxb-'))):
        status['issue']='Set BV_AI_MODEL to a model ID or deployment name.'
        return status
    if provider=='ollama' and re.search(r'(^|[./:+_-])cloud($|[./:+_-])',model,re.I):
        status['issue']='Choose an installed local Ollama model. Cloud models are disabled.'
        return status
    status['model']=model
    if provider!='ollama':
        if (not key or not re.fullmatch(r'[!-~]{1,8192}',key) or key.startswith(('ghp_','github_pat_'))
                or key in (os.environ.get('BV_GITHUB_TOKEN'),os.environ.get('BV_BITBUCKET_TOKEN'))):
            status['issue']='Set BV_AI_KEY to a dedicated API key for this endpoint, without spaces or a header prefix.'
            return status
    status['ready']=True
    return status


def describe(provider):
    return settings(provider,os.environ.get('BV_AI_URL'),os.environ.get('BV_AI_MODEL'),os.environ.get('BV_AI_KEY'))


def encode_bounded(value,limit):
    encoded=json.dumps(value,allow_nan=False).encode('utf8')
    if len(encoded)>limit:
        raise GatewayError('protocol')
    return encoded


def local_chat(url,encoded):
    endpoint=parse_endpoint('ollama',url)
    if not endpoint:
        raise GatewayError('config')
    transport=http.client.HTTPSConnection if endpoint.scheme=='https' else http.client.HTTPConnection
    conn=transport(endpoint.hostname,endpoint.port,timeout=40)
    try:
        conn.request('POST',endpoint.path,encoded,{'Content-Type':'application/json','Accept':'application/json'})
        response=conn.getresponse()
        if response.status!=200:
            raise GatewayError(status_code(response.status))
        data=response.read(MAX_RESPONSE_BYTES+1)
        if len(data)>MAX_RESPONSE_BYTES:
            raise GatewayError('protocol')
        return json.loads(data)
    finally:
        conn.close()


def request_parts(provider,model,key,payload,system,max_tokens):
    if type(max_tokens) is not int or not 1<=max_tokens<=MAX_OUTPUT_TOKENS:
        raise GatewayError('config')
    if not all(isinstance(s,str) and 0<len(s)<=MAX_REQUEST_BYTES and s.strip() for s in (payload,system)):
        raise GatewayError('protocol')
    if contains_credential(payload) or contains_credential(system):
        raise GatewayError('config')
    if 'JSON' not in system:
        system+='\nReturn a JSON object only.'
    headers={'Content-Type':'application/json'}
    messages=[{'role':'system','content':system},{'role':'user','content':payload}]
    if provider=='ollama':
        body=dict(model=model,messages=messages,stream=False,format='json',options=dict(num_predict=max_tokens))
    elif provider=='anthropic':
        headers.update({'x-api-key':key,'anthropic-version':'2023-06-01'})
        body=dict(model=model,system=system,messages=messages[1:],max_tokens=max_tokens)
    else:
        headers['Authorization']='Bearer '+key
        if provider=='responses':
            body=dict(model=model,instructions=system,input=payload,store=False,max_output_tokens=max_tokens,
                      text=dict(format=dict(type='json_object')))
        else:
            body=dict(model=model,messages=messages,store=False,max_completion_tokens=max_tokens,
                      response_format=dict(type='json_object'))
    return headers,body


def text_blocks(blocks,kind,ignored=()):
    parts=[]
    for block in blocks:
        if block['type'] in ignored:
            continue
        if block['type']!=kind:
            raise GatewayError('protocol')
        parts.append(block['text'])
    return ''.join(parts)


def extract_text(provider,out):
    error=out.get('error')
    if error:
        if isinstance(error,dict):
            code=error.get('code') or error.get('type')
            if code in ('invalid_api_key','authentication_error','permission_error'):
                raise GatewayError('auth')
            if code in ('insufficient_quota','rate_limit_exceeded','rate_limit_error','billing_error'):
                raise GatewayError('quota')
        raise GatewayError('protocol')
    if provider=='responses':
        if out.get('status','completed')!='completed' or out.get('incomplete_details'):
            raise GatewayError('protocol')
        if 'output' not in out:
            return out['output_text']
        parts=[]
        for item in out['output']:
            if item['type']=='reasoning':
                continue
            if (item['type']!='message' or item.get('role','assistant')!='assistant'
                    or item.get('status','completed')!='completed'):
                raise GatewayError('protocol')
            parts.append(text_blocks(item['content'],'output_text'))
        return ''.join(parts)
    if provider=='anthropic':
        if out.get('stop_reason','end_turn') not in ('end_turn','stop_sequence'):
            raise GatewayError('protocol')
        return text_blocks(out['content'],'text',('thinking','redacted_thinking'))
    if provider=='ollama':
        if out.get('done') is not True or out.get('done_reason','stop')!='stop':
            raise GatewayError('protocol')
        message=out['message']
    else:
        choice=out['choices'][0]
        if choice.get('finish_reason','stop')!='stop':
            raise GatewayError('protocol')
        message=choice['message']
    if message.get('refusal') or message.get('tool_calls') or message.get('function_call'):
        raise GatewayError('protocol')
    return message['content']


def unique_object(pairs):
    result=dict(pairs)
    if len(result)!=len(pairs):
        raise GatewayError('protocol')
    return result


def parse_object(text):
    text=text.strip()
    if text.startswith('```') and text.endswith('```'):
        text=re.sub('^json', '', text[3:-3], flags=re.I).strip()
    if contains_credential(text):
        raise GatewayError('protocol')
    obj=json.loads(text,object_pairs_hook=unique_object)
    if not isinstance(obj,dict):
        raise GatewayError('protocol')
    normalized=json.dumps(obj,ensure_ascii=False,allow_nan=False)
    normalized.encode('utf8')
    if contains_credential(normalized):
        raise GatewayError('protocol')
    return obj


def call(provider,url,model,payload,system,max_tokens,request,*,key=None):
    try:
        if key is None:
            key=os.environ.get('BV_AI_KEY')
        if not settings(provider,url,model,key)['ready']:
            raise GatewayError('config')
        headers,body=request_parts(provider,model,key,payload,system,max_tokens)
        encoded=encode_bounded(body,MAX_REQUEST_BYTES)
        WINDOW.status(reserve=True)
        out=local_chat(url,encoded) if provider=='ollama' else request(url,headers,body)
        encode_bounded(out,MAX_RESPONSE_BYTES)
        return parse_object(extract_text(provider,out))
    except Exception as exc:
        if isinstance(exc,HTTPError):
            exc.close()
        raise GatewayError(classify(exc)) from None
