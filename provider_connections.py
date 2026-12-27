"""GitHub and Bitbucket Cloud credentials scoped to verified repositories."""
import re
from urllib.error import HTTPError
from urllib.parse import urlsplit

from workspace import REPO

URL = re.compile(r'https://bitbucket\.org/([a-z0-9_-][a-z0-9_.-]*)(?:/([a-z0-9_.-]+))?/?', re.I)
GITHUB_URL = re.compile(r'https://github\.com/([a-z0-9_-][a-z0-9_.-]*)/([a-z0-9_.-]+)/?', re.I | re.ASCII)
BASE = 'https://api.bitbucket.org/2.0/repositories/'


class ConnectionIssue(Exception):
    pass


def verify_github(payload, request):
    url, token = payload.get('url'), payload.get('token')
    match = GITHUB_URL.fullmatch(url.strip()) if isinstance(url, str) and len(url) <= 280 else None
    if not match:
        raise ConnectionIssue('Use https://github.com/owner/repository.')
    name = '/'.join(match.groups()).lower().removesuffix('.git')
    if not REPO.fullmatch('gh:' + name) or len(name) > 253:
        raise ConnectionIssue('Check the repository URL.')
    if not isinstance(token, str) or not re.fullmatch(r'[!-~]{1,4096}', token):
        raise ConnectionIssue('Paste just the token without spaces or a Bearer prefix.')
    try:
        result = request('https://api.github.com/repos/' + name + '/pulls?per_page=1',
                         {'Authorization': 'Bearer ' + token})
        if not isinstance(result, list):
            raise ValueError()
        return [name], token, False
    except HTTPError as exc:
        raise ConnectionIssue({
            401: 'GitHub rejected the token. Check whether it expired.',
            403: 'Check pull request read permissions, organization approval and API limits.',
            404: 'Check the GitHub URL and token access to this repository.',
            429: 'GitHub rate limit reached. Try again later.'
        }.get(exc.code, 'GitHub could not verify access. Try again later.')) from None
    except (ValueError, OSError, TypeError):
        raise ConnectionIssue('Could not verify GitHub access. Check your network and try again.') from None


def verify(payload, request, *, all_pages=False):
    url, token = payload.get('url'), payload.get('token')
    match = URL.fullmatch(url.strip()) if isinstance(url, str) and len(url) <= 280 else None
    if not match:
        raise ConnectionIssue('Use https://bitbucket.org/workspace or https://bitbucket.org/workspace/repository.')
    workspace, repo = match.groups()
    if not isinstance(token, str) or not re.fullmatch(r'[!-~]{1,4096}', token):
        raise ConnectionIssue('Paste the token without spaces or a Bearer prefix.')
    headers = {'Authorization': 'Bearer ' + token}
    workspace = workspace.lower()
    if repo:
        name = workspace + '/' + repo.lower().removesuffix('.git')
        if not REPO.fullmatch('bb:' + name) or len(name) > 253:
            raise ConnectionIssue('Check the repository URL.')
    try:
        if repo:
            data = request(BASE + name + '/pullrequests?pagelen=1&fields=values.id', headers)
            if not isinstance(data.get('values'), list):
                raise ValueError()
            return [name], token, False
        size = 100 if all_pages else 25
        path = BASE + workspace
        page = path + f'?pagelen={size}&sort=-updated_on&fields=next,values.full_name'
        names, seen = {}, set()
        while page:
            if page in seen or len(seen)>=1000:
                raise ConnectionIssue('Bitbucket pagination did not finish. Try a repository URL.')
            seen.add(page)
            data = request(page, headers)
            batch = [item['full_name'].lower() for item in data['values']]
            if len(batch)>size or any(not n.startswith(workspace + '/') or not REPO.fullmatch('bb:' + n)
                                       or len(n)>253 for n in batch):
                raise ValueError()
            names.update(dict.fromkeys(batch))
            page = data.get('next')
            if not page or not all_pages:
                break
            # Never forward the workspace token to another host or API route.
            parsed = urlsplit(page)
            if (parsed.scheme!='https' or parsed.netloc!='api.bitbucket.org' or parsed.fragment
                    or parsed.path.rstrip('/')!=urlsplit(path).path):
                raise ValueError()
        if not names:
            raise ConnectionIssue('No visible repositories. Check the workspace or use a repository URL.')
        return list(names), token, bool(page)
    except HTTPError as exc:
        raise ConnectionIssue({
            401: 'Bitbucket rejected the token. Check whether it has expired.',
            403: 'Check read access to repositories and pull requests.',
            404: 'Check the URL and whether this token can access it.',
            429: 'Bitbucket rate limit reached. Try again later.'
        }.get(exc.code, 'Bitbucket could not verify access. Try again later.')) from None
    except (ValueError, OSError, TypeError, KeyError, AttributeError):
        raise ConnectionIssue('Could not verify access. Check your network and the Bitbucket URL.') from None


class Connections:
    """One record per URL. A repo belongs to at most one credential."""
    def __init__(self, store=None, provider="bb"):
        self.store = store
        pattern = GITHUB_URL if provider == "gh" else URL
        self.records = {}
        self.version = 0
        self.locked = False
        if store:
            try:
                saved = store.read()
                if not isinstance(saved, dict):
                    raise ValueError()
                for key, row in saved.items():
                    if (not pattern.fullmatch(key) or row.get('remember') is not True or not isinstance(row['names'], list)
                            or not all(REPO.fullmatch(provider + ':' + n) for n in row['names'])
                            or not re.fullmatch(r'[!-~]{1,4096}', row['token'])):
                        raise ValueError()
                self.records = saved
            except Exception:
                self.locked = True

    def public(self):
        urls, seen = [], set()
        for url,row in self.records.items():
            item = dict(url=url,remembered=row['remember'])
            if row.get('email'):
                item['apiToken'] = True
            if row['remember'] and not self.locked and row['names']:
                owner = row['names'][0].split('/')[0].lower()
                identity = (owner,row['token'],row.get('email',''))
                if identity not in seen:
                    item['browse'] = owner
                    seen.add(identity)
            urls.append(item)
        return dict(keychain=bool(self.store),locked=self.locked,urls=urls)

    def tokens(self):
        return {name: row['token'] for row in self.records.values() for name in row['names']}

    def change(self, url, names=(), token=None, remember=False):
        if remember and (self.locked or not self.store):
            raise ConnectionIssue('Keychain unavailable. Unlock your login keychain and reopen Branchview.')
        updated = {}
        for key, row in self.records.items():
            if key != url:
                keep = [n for n in row['names'] if n not in names]
                if keep:
                    updated[key] = dict(row, names=keep)
        if token:
            updated[url] = dict(names=names, token=token, remember=remember)
        def saved(rows):
            return {k:v for k,v in rows.items() if v['remember']}
        if saved(self.records) != saved(updated):
            try:
                self.store.write(saved(updated))
            except Exception:
                raise ConnectionIssue('Keychain could not update this connection. Check access, reload the dashboard and try again.') from None
        self.records = updated
        self.version += 1
