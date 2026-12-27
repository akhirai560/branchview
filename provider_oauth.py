"""Local OAuth sessions. Only device user codes and consent URLs go to the UI."""
import base64
import json
import re
import secrets
import time
from threading import RLock
from urllib.parse import urlencode
from urllib import request as http

from workspace import REPO

GH_CLIENT_ID = 'Ov23liTPXvJG5PFy1xl4'
DEVICE = 'https://github.com/login/device/code'
GITHUB = 'https://github.com/login/oauth/access_token'
BITBUCKET = 'https://bitbucket.org/site/oauth2/access_token'
CALLBACK = '/oauth/bitbucket/callback'
SLUG = re.compile(r'[A-Za-z0-9_-][A-Za-z0-9_.-]{0,200}')


class OAuthError(Exception):
    pass


class NoRedirect(http.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def exchange(endpoint, form, credentials=None):
    headers = {'Accept':'application/json', 'Content-Type':'application/x-www-form-urlencoded'}
    if credentials:
        headers['Authorization'] = 'Basic ' + base64.b64encode(':'.join(credentials).encode()).decode()
    req = http.Request(endpoint, urlencode(form).encode(), headers)
    try:
        with http.build_opener(NoRedirect()).open(req, timeout=15) as res:
            return json.loads(res.read(65536))
    except (OSError, ValueError):
        raise OAuthError('Authorization failed. Check the registered app settings and your network.') from None


def checked(value, limit=8192):
    if not isinstance(value,str) or not 0 < len(value) <= limit or not re.fullmatch(r'[!-~]+',value):
        raise OAuthError('Invalid OAuth credentials. Check your registration and retry.')
    return value


class Account:
    def __init__(self, src, store=None):
        self.src, self.store = src, store
        self.lock = RLock()
        self.pending = None
        self.locked = False
        self.data = {}
        self.offered = set()
        self.workspaces = set()
        if store:
            try:
                self.data = store.read()
                if not isinstance(self.data,dict):
                    raise ValueError()
            except Exception:
                self.data = {}
                self.locked = True

    def public(self):
        data = self.data
        return dict(configured=bool(data.get('client') or (self.src=='gh' and GH_CLIENT_ID)),
                    login=data.get('login',''), selected=data.get('names',[]),
                    stored=bool(self.store), locked=self.locked)

    def save(self, data):
        if self.store:
            try:
                self.store.write(data)
            except Exception:
                raise OAuthError('Could not update Keychain. Check access, then retry.') from None
        self.data = data

    def begin(self, payload):
        if self.locked:
            raise OAuthError('Unlock Keychain and restart Branchview.')
        if self.data.get('login'):
            raise OAuthError('Disconnect this account before starting a new sign-in.')
        client = checked(GH_CLIENT_ID if self.src=='gh' else payload.get('client'), 200)
        if not re.fullmatch(r'[A-Za-z0-9_.-]+',client):
            raise OAuthError('Invalid client ID.')
        now = time.monotonic()
        self.pending = None
        if self.src=='gh':
            form = dict(client_id=client, scope='repo' if payload.get('private') is True else '')
            res = exchange(DEVICE,form)
            if res.get('error'):
                raise OAuthError('Check your GitHub OAuth client ID and enable Device Flow in GitHub.')
            interval = max(5,int(res.get('interval',5)))
            code = checked(res['user_code'],64)
            self.pending = dict(client=client,device=checked(res['device_code']),interval=interval,
                                next=now+interval,end=now+min(900,int(res['expires_in'])))
            return dict(code=code, url='https://github.com/login/device', interval=interval)
        secret = checked(payload.get('secret') or self.data.get('secret'),512)
        state = secrets.token_urlsafe(32)
        self.pending = dict(client=client,secret=secret,state=state,browser=secrets.token_urlsafe(32),end=now+600)
        return dict(url='https://bitbucket.org/site/oauth2/authorize?'+urlencode(
            dict(client_id=client,response_type='code',state=state)))

    def callback(self, params, browser, read):
        with self.lock:
            p = self.pending
            if (not p or time.monotonic() >= p['end'] or not browser or not browser.isascii()
                    or not secrets.compare_digest(p['browser'],browser)
                    or params.get('state') != [p['state']]):
                raise OAuthError('Invalid sign-in session.')
            self.pending = None
            if 'error' in params or len(params.get('code',[]))!=1:
                raise OAuthError('Authorization declined.')
            result = exchange(BITBUCKET,dict(grant_type='authorization_code',code=checked(params['code'][0])),
                              (p['client'],p['secret']))
            self.finish(p,result,read)

    def poll(self, read):
        if self.data.get('login'):
            return dict(ready=True)
        p = self.pending
        now = time.monotonic()
        if not p or now>=p['end']:
            self.pending = None
            raise OAuthError('Sign-in expired or was declined. Start again.')
        if self.src=='bb':
            return dict(interval=3)
        if now < p['next']:
            return dict(interval=max(1,int(p['next']-now)+1))
        result = exchange(GITHUB,dict(client_id=p['client'],device_code=p['device'],
                                      grant_type='urn:ietf:params:oauth:grant-type:device_code'))
        if result.get('error') in ('authorization_pending','slow_down'):
            if result['error']=='slow_down':
                p['interval']+=5
            p['next']=time.monotonic()+p['interval']
            return dict(interval=p['interval'])
        self.pending = None
        self.finish(p,result,read)
        return dict(ready=True)

    def issued(self,result):
        if 'error' in result or not result.get('access_token'):
            raise OAuthError('Authorization was declined or expired. Reconnect in Connections.')
        expires = int(result.get('expires_in',7200 if self.src=='bb' else 0))
        return dict(access=checked(result['access_token']), refresh=checked(result['refresh_token'])
                    if result.get('refresh_token') else '', expiry=time.time()+expires if expires else 0)

    def finish(self,p,result,read):
        tokens = self.issued(result)
        gh = self.src=='gh'
        user = read('https://api.github.com/user' if gh else 'https://api.bitbucket.org/2.0/user',
                    {'Authorization':'Bearer '+tokens['access']})
        identity = checked(user['login' if gh else 'uuid'],150)
        self.save(dict(client=p['client'],secret=p.get('secret',''),identity=identity,
                       login=identity if gh else str(user.get('display_name') or identity)[:150],
                       names=[],**tokens))

    def token(self,name=None):
        with self.lock:
            d = self.data
            if name is not None and name.lower() not in d.get('names',[]):
                return None
            if not d.get('access'):
                raise OAuthError('Sign in first.')
            if d['expiry'] and d['expiry']<=time.time()+60:
                if not d['refresh']:
                    raise OAuthError('Your session expired. Disconnect and sign in again.')
                form = dict(grant_type='refresh_token',refresh_token=d['refresh'])
                if self.src=='bb':
                    res = exchange(BITBUCKET,form,(d['client'],d['secret']))
                else:
                    res = exchange(GITHUB,dict(form,client_id=d['client']))
                self.save(dict(d,**self.issued(res)))
            return self.data['access']

    def discover(self,payload,read):
        page=payload.get('page',1)
        if type(page) is not int or not 1<=page<=1000:
            raise OAuthError('Invalid page.')
        group=payload.get('workspace','')
        if group and (not isinstance(group,str) or group not in self.workspaces):
            raise OAuthError('Select an available workspace.')
        headers={'Authorization':'Bearer '+self.token()}
        gh=self.src=='gh'
        if gh:
            rows=read(f'https://api.github.com/user/repos?sort=updated&per_page=50&page={page}',headers)
            more=len(rows)==50
        else:
            path='repositories/'+group if group else 'user/workspaces'
            data=read(f'https://api.bitbucket.org/2.0/{path}?pagelen=50&page={page}',headers)
            rows,more=data['values'],bool(data.get('next'))
            if not group:
                items=[r.get('workspace',r).get('slug','') for r in rows]
                items=[n for n in items if SLUG.fullmatch(n)]
                self.workspaces.update(items)
                return dict(workspaces=items,more=more)
        names=[r['full_name'].lower() for r in rows]
        names=[n for n in names if len(n)<=253 and REPO.fullmatch(self.src+':'+n)
               and (gh or n.startswith(group.lower()+'/'))]
        self.offered.update(names)
        return dict(names=names,more=more)

    def validate_selection(self,names):
        if (not isinstance(names,list) or not 1<=len(names)<=25
                or not all(isinstance(n,str) and n in self.offered for n in names)):
            raise OAuthError('Select 1–25 repositories from the list.')
    def select(self,names):
        self.validate_selection(names)
        self.save(dict(self.data,names=sorted(set(self.data['names']).union(names))))

    def disconnect(self):
        self.save({})
        self.pending=None
        self.offered.clear()
        self.workspaces.clear()
