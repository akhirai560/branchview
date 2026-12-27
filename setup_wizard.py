"""Host-only setup. Pending credentials never leave this process except to verify access."""
import base64
import re
import secrets
import shlex
import time
from threading import RLock, Timer
from urllib.error import HTTPError

from provider_connections import ConnectionIssue, verify, verify_github
from workspace import REPO

OWNER = re.compile(r'https://github\.com/([a-z0-9_-][a-z0-9_-]{0,99})/?', re.I | re.ASCII)
SITES = {'gh':'https://github.com/', 'bb':'https://bitbucket.org/'}


def authorization(token, email=''):
    if email:
        return 'Basic ' + base64.b64encode((email + ':' + token).encode()).decode()
    return 'Bearer ' + token


def saved_fields(src, fields, connection):
    # Resolve the reference on the host. Credentials stay within their original owner.
    if not isinstance(fields,dict) or 'savedUrl' not in fields:
        return fields
    url = fields.get('savedUrl')
    row = connection.records.get(url) if isinstance(url,str) else None
    if not row or not row.get('remember') or not row['names'] or set(fields)-{'savedUrl','url'}:
        raise ConnectionIssue('Saved connection unavailable. Reopen setup and choose a connection.')
    owner = SITES[src]+row['names'][0].split('/')[0].lower()
    target = fields.get('url') or owner
    if not isinstance(target,str) or not (target.lower().rstrip('/')==owner or target.lower().startswith(owner+'/')):
        raise ConnectionIssue('Use a URL belonging to this saved owner or workspace.')
    return dict(url=target,token=row['token'],email=row.get('email',''))


def discover(src, fields, read):
    if not isinstance(fields, dict):
        raise ConnectionIssue('Enter a URL and token.')
    url = fields.get('url', '').strip()
    token = fields.get('token', '')
    email = fields.get('email', '').strip()
    if not isinstance(token, str) or not re.fullmatch(r'[!-~]{1,4096}', token):
        raise ConnectionIssue('Enter a token without spaces.')
    if email and (src != 'bb' or len(email)>254 or not re.fullmatch(r'[^\s:@]+@[^\s:@]+',email)):
        raise ConnectionIssue('Check your Atlassian email.')
    headers = {'Authorization':authorization(token,email)}
    profile = OWNER.fullmatch(url) if src == 'gh' else None
    if profile:
        owner = profile[1].lower()
        try:
            login = read('https://api.github.com/user',headers)['login'].lower()
            if owner == login:
                endpoint = 'user/repos?affiliation=owner&'
            else:
                endpoint = 'orgs/'+owner+'/repos?'
            found = {}
            for page in range(1,1001):
                rows = read('https://api.github.com/'+endpoint+f'sort=updated&per_page=100&page={page}',headers)
                if not isinstance(rows,list) or len(rows)>100:
                    raise ValueError()
                batch = [r['full_name'].lower() for r in rows]
                if any(not n.startswith(owner+'/') or len(n)>253 or not REPO.fullmatch('gh:'+n) for n in batch):
                    raise ValueError()
                before = len(found)
                found.update(dict.fromkeys(batch))
                if len(rows)<100:
                    break
                if len(found)==before:
                    raise ValueError()
            else:
                raise ConnectionIssue('GitHub pagination did not finish. Try a repository URL.')
            names = list(found)
            if not names:
                raise ConnectionIssue('No repositories visible. Check the token’s repository selection or paste an exact repository URL.')
            more = False
        except HTTPError as exc:
            raise ConnectionIssue({
                401:'GitHub rejected this token. Paste a valid, unexpired personal access token.',
                403:'GitHub denied access. Check token permissions, organization approval and API limits.',
                404:'Use the profile of the account that created this token, an organization, or a full repository URL.',
                429:'GitHub rate limit reached. Try again later.'
            }.get(exc.code,'GitHub could not list repositories. Try again later.')) from None
        except (OSError,ValueError,KeyError,TypeError,AttributeError):
            raise ConnectionIssue('Could not load GitHub repositories. Check your network or enter a full repository URL.') from None
    elif src == 'gh':
        names, _, more = verify_github(fields,read)
    else:
        names, _, more = verify(fields,lambda path,_: read(path,headers),all_pages=True)
    return dict(names=names,token=token,email=email,more=more)


class Wizard:
    def __init__(self):
        self.lock = RLock()
        self.pending = {}

    def expire(self, key):
        with self.lock:
            self.pending.pop(key,None)

    def stage(self, providers, revision, versions):
        with self.lock:
            if len(self.pending)>=16:
                raise ConnectionIssue('Too many pending setups. Wait five minutes and retry.')
            key = secrets.token_urlsafe(32)
            self.pending[key] = dict(providers=providers, revision=revision, versions=versions,
                                     end=time.monotonic()+300)
            timer = Timer(300,self.expire,(key,))
            timer.daemon = True
            timer.start()
            return dict(key=key, names=[src+':'+n for src,row in providers.items() for n in row['names']],
                        more=any(row['more'] for row in providers.values()))

    def get(self, key):
        row = self.pending.get(key)
        if not row or row['end'] <= time.monotonic():
            self.expire(key)
            raise ConnectionIssue('Setup expired or already used. Start again.')
        return row

    def select(self, row, names):
        offered = {src+':'+n for src,p in row['providers'].items() for n in p['names']}
        if not isinstance(names,list) or not 1<=len(names)<=100 or any(
                not isinstance(n,str) or n not in offered for n in names):
            raise ConnectionIssue('Select 1–100 repositories from the verified list.')
        row['names'] = list(dict.fromkeys(names))

    def command(self, row, launcher, host):
        ticket = secrets.token_urlsafe(32)
        row['ticket'] = ticket
        return dict(command=shlex.quote(str(launcher))+' setup --import '+host+'.'+ticket,
                    seconds=max(0,int(row['end']-time.monotonic())))

    def redeem(self, ticket):
        if isinstance(ticket,str) and re.fullmatch('[a-zA-Z0-9_-]{43}',ticket):
            for key,row in self.pending.items():
                if secrets.compare_digest(row.get('ticket',''),ticket):
                    self.get(key)
                    del row['ticket']
                    return row
        raise ConnectionIssue('Invalid or expired setup code.')


def persist(row, connections, append):
    """Write only selected providers. Restore earlier writes if a later step fails."""
    changes = {}
    for src, fields in row['providers'].items():
        selected = [spec[3:] for spec in row['names'] if spec.startswith(src+':')]
        if not selected:
            continue
        conn = connections[src]
        if not conn.store or conn.locked:
            raise ConnectionIssue('Unlock macOS Keychain and restart Branchview.')
        if row['versions'][src] != conn.version:
            raise ConnectionIssue('Connections changed. Start setup again.')
        updated = {}
        for url, old in conn.records.items():
            keep = [name for name in old['names'] if name not in selected]
            if keep:
                updated[url] = dict(old,names=keep)
        for name in selected:
            updated[SITES[src]+name] = dict(names=[name],token=fields['token'],remember=True,
                                             email=fields['email'])
        changes[conn] = updated
    def saved(records):
        return {k:v for k,v in records.items() if v['remember']}
    written = []
    try:
        for conn, updated in changes.items():
            if saved(updated)!=saved(conn.records):
                conn.store.write(saved(updated))
                written.append(conn)
        config = append()
    except Exception:
        failed = False
        for conn in reversed(written):
            try:
                conn.store.write(saved(conn.records))
            except Exception:
                conn.locked = failed = True
        if failed:
            raise ConnectionIssue('Keychain rollback failed. Restart and check saved connections.') from None
        raise ConnectionIssue('Could not save. Check Keychain and workspace access, then retry.') from None
    for conn, updated in changes.items():
        conn.records = updated
        conn.version += 1
    row.pop('providers')
    row.pop('ticket',None)
    row['done'] = True
    return config
