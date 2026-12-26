"""Session-only Bitbucket Cloud credentials scoped to verified repositories."""
import re
from urllib.error import HTTPError

from workspace import REPO

URL = re.compile(r'https://bitbucket\.org/([a-z0-9_-][a-z0-9_.-]*)(?:/([a-z0-9_.-]+))?/?', re.I)
BASE = 'https://api.bitbucket.org/2.0/repositories/'


class ConnectionIssue(Exception):
    pass


def verify(payload, request):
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
        data = request(BASE + workspace + '?pagelen=25&sort=-updated_on&fields=next,values.full_name', headers)
        names = [item['full_name'].lower() for item in data['values']]
        if not names:
            raise ConnectionIssue('No visible repositories. Check the workspace or use a repository URL.')
        if len(names) > 25 or any(not n.startswith(workspace + '/') or not REPO.fullmatch('bb:' + n)
                                  or len(n) > 253 for n in names):
            raise ValueError()
        return names, token, bool(data.get('next'))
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
    def __init__(self, store=None):
        self.store = store
        self.records = {}
        self.locked = False
        if store:
            try:
                saved = store.read()
                if not isinstance(saved, dict):
                    raise ValueError()
                for key, row in saved.items():
                    if (not URL.fullmatch(key) or not isinstance(row['names'], list)
                            or not all(REPO.fullmatch('bb:' + n) for n in row['names'])
                            or not re.fullmatch(r'[!-~]{1,4096}', row['token'])):
                        raise ValueError()
                self.records = saved
            except Exception:
                self.locked = True

    def public(self):
        return dict(keychain=bool(self.store), locked=self.locked,
                    urls=[dict(url=url, remembered=row['remember'])
                          for url, row in self.records.items()])

    def tokens(self):
        return {name: row['token'] for row in self.records.values() for name in row['names']}

    def change(self, url, names=(), token=None, remember=False):
        if self.locked or (remember and not self.store):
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
