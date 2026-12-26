import getpass
import os
import sys
import warnings
from urllib.parse import unquote

import ai_gateway

FORMATS={
    'openai':('OpenAI Chat Completions','/v1/chat/completions'),
    'responses':('OpenAI Responses','/v1/responses'),
    'anthropic':('Anthropic Messages','/v1/messages'),
    'azure':('Azure OpenAI v1','/openai/v1/chat/completions'),
    'ollama':('Local Ollama','/api/chat')
}
TERMINAL_HINT='Run --connect-ai in an interactive terminal with input and output attached.'
CANCELLED='Setup cancelled. No settings changed.'


def choose_provider():
    print('Set up manual AI analysis for this run. No connection is made during setup.')
    for i,(name,(label,_)) in enumerate(FORMATS.items(),1):
        print(f'  {i}. {label} ({name})')
    selected=input('Provider number or name (blank to cancel)  ').strip().lower()
    if not selected:
        raise ValueError(CANCELLED)
    for i,name in enumerate(FORMATS,1):
        if selected in (name,str(i)):
            return name
    raise ValueError('Choose one of the five listed provider names or numbers.')


def read_key():
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('error',getpass.GetPassWarning)
            return getpass.getpass('Dedicated API key for this endpoint (hidden)  ')
    except (getpass.GetPassWarning,OSError,ValueError):
        raise ValueError('Hidden entry unavailable. Use a terminal that can hide your API key.') from None


def configure():
    try:
        if not all(stream and stream.isatty() for stream in (sys.stdin,sys.stdout,sys.stderr)):
            raise ValueError(TERMINAL_HINT)
        provider=choose_provider()
        if provider=='ollama':
            print('Use a trusted local daemon started with OLLAMA_NO_CLOUD=1 and a locally installed model.')
            print('Example loopback URL  http://127.0.0.1:11434/api/chat')
        else:
            print('Use your approved HTTPS endpoint without credentials. Enter the API key only at the hidden prompt.')
            print('Standard endpoint path  '+FORMATS[provider][1])
        url=input('Full endpoint URL  ').strip()
        model=input('Deployment name  ' if provider=='azure' else 'Model ID  ').strip()
        status=ai_gateway.settings(provider,url,model,None)
        if not status['model']:
            raise ValueError(status['issue'])
        key=None
        if provider!='ollama':
            key=read_key()
            if not key:
                raise ValueError(CANCELLED)
            if key==os.getenv('BV_AI_KEY') and url!=os.getenv('BV_AI_URL'):
                raise ValueError('Use a dedicated API key for the newly selected endpoint.')
            if key==model or len(key)>=8 and (key in model or key in unquote(url)):
                raise ValueError('Remove credentials from the endpoint URL and model name.')
            status=ai_gateway.settings(provider,url,model,key)
        if not status['ready']:
            raise ValueError(status['issue'])
        print('Settings validated locally. Manual analysis only. Use the connection test to send one fictional PR.')
    except (EOFError,KeyboardInterrupt):
        raise ValueError(CANCELLED) from None
    except (OSError,UnicodeError):
        raise ValueError(TERMINAL_HINT) from None
    os.environ.update(BV_AI=provider,BV_AI_URL=url,BV_AI_MODEL=model,
                      BV_AI_MODE='manual',BV_AVATAR_AI='off',BV_SEND_DESCRIPTIONS='no')
    if key is None:
        os.environ.pop('BV_AI_KEY',None)
    else:
        os.environ['BV_AI_KEY']=key
    return status
