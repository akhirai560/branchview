"""Dedicated Anthropic connection. The destination cannot be changed by a client."""
import json
import re
import secrets
from threading import RLock
from urllib.error import HTTPError

import ai_gateway
from mac_keychain import KeychainError
from plan_access import ProtectedStore, Unavailable

BASE = 'https://api.anthropic.com/v1/'
MODEL = re.compile(r'claude-[a-z0-9.-]{1,100}')
KEY = re.compile(r'sk-ant-[A-Za-z0-9_-]{12,1024}')


class Claude:
    def __init__(self, home, request, store=None):
        self.store = store or ProtectedStore(home, 'claude')
        self.request = request
        self.lock = RLock()
        self.record = None

    def load(self):
        with self.lock:
            if self.record is None:
                try:
                    record = self.store.read()
                    if record and not (KEY.fullmatch(record['key']) and MODEL.fullmatch(record['model'])
                                       and isinstance(record['generation'], str)):
                        raise ValueError()
                    self.record = record or {}
                except (KeychainError, OSError, ValueError, KeyError, TypeError):
                    raise Unavailable('Unlock your keychain or check private storage permissions.') from None
            return self.record

    def status(self):
        try:
            record = self.load()
        except Unavailable as exc:
            return dict(ready=False, error=str(exc))
        return dict(ready=bool(record), model=record.get('model',''))

    def configure(self, data):
        if data == {'action':'disconnect'}:
            record = {}
        elif set(data)=={'action','key','model'} and data['action']=='connect':
            key, model = data['key'], data['model']
            if not isinstance(key,str) or not KEY.fullmatch(key) or key.startswith(('sk-ant-admin','sk-ant-oat')):
                raise Unavailable('Enter an Anthropic developer API key, not an admin key.')
            if not isinstance(model,str) or model and not MODEL.fullmatch(model):
                raise Unavailable('Enter a Claude model ID or leave it blank for automatic selection.')
            headers = {'x-api-key':key,'anthropic-version':'2023-06-01'}
            try:
                result = self.request(BASE+('models/'+model if model else 'models?limit=100'),headers)
                rows = [result] if model else result['data']
                ids = [row['id'] for row in rows if isinstance(row.get('id'),str) and MODEL.fullmatch(row['id'])]
            except HTTPError as exc:
                exc.close()
                if exc.code in (401,403):
                    raise Unavailable('Anthropic denied access. Check your API key and workspace permissions.') from None
                raise Unavailable('Claude model lookup failed. Check the model ID and try again.') from None
            except (OSError,ValueError,KeyError,TypeError,AttributeError):
                raise Unavailable('Could not verify models with Anthropic. Check your network and retry.') from None
            if not ids:
                raise Unavailable('No Claude models were available with this key.')
            model = next((name for name in ids if 'sonnet' in name),ids[0])
            record = dict(key=key,model=model,generation=secrets.token_hex(16))
        else:
            raise Unavailable('Invalid Claude setup action.')
        with self.lock:
            try:
                self.store.write(record)
            except (KeychainError,OSError,ValueError):
                raise Unavailable('Could not update protected storage. Check your keychain or permissions.') from None
            self.record = record
            return self.status()

    @property
    def generation(self):
        record = self.load()
        if not record:
            raise Unavailable('Connect Claude in Connections first.')
        return record['generation']

    def profile(self):
        return dict(provider='claude',host='api.anthropic.com',model=self.load()['model'],ready=True)

    def complete(self, system, payload, expected=None):
        record = self.load()
        if not record:
            raise Unavailable('Connect Claude in Connections first.')
        if expected and expected != record['generation']:
            raise Unavailable('Claude connection changed. Review your selection again.')
        result = ai_gateway.call('anthropic',BASE+'messages',record['model'],payload,system,
                                 6144,self.request,key=record['key'])
        return json.dumps(result,ensure_ascii=False)
