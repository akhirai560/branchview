import json
from unittest.mock import patch
from urllib.error import HTTPError

import branchview as bv
from test_workspace import WorkspaceServer


class TestConnect(WorkspaceServer):
    def setUp(self):
        super().setUp()
        tokens = patch.object(bv, 'BB_CONNECTIONS', bv.provider_connections.Connections())
        tokens.start()
        self.addCleanup(tokens.stop)
        self.data = dict(url='https://bitbucket.org/Example/Desktop.git', token='sample-token',
                         revision=self.http('/catalog')['revision'])

    def connect(self, status=200):
        return self.http('/bitbucket/connect', self.data, status, {'Origin': 'http://' + bv.HOST})

    def test_verified_repo(self):
        with patch.object(bv, 'request', return_value={'values': []}) as provider:
            meta = self.connect()
            provider.assert_called_once()
            url, headers = provider.call_args.args
            self.assertTrue(url.startswith('https://api.bitbucket.org/2.0/repositories/example/desktop/'))
            self.assertEqual(headers, {'Authorization': 'Bearer sample-token'})
            self.assertEqual(bv.feeds('bb', 'example/desktop')[0], headers)
            self.assertFalse(bv.feeds('bb', 'other/repo')[0])
            self.assertNotIn(self.data['token'], json.dumps(meta))
            self.assertEqual(len(meta['repos']), 2)

    def test_workspace(self):
        self.data['url'] = 'https://bitbucket.org/example/'
        with patch.object(bv, 'request', return_value={'values':[{'full_name':'example/web'}], 'next':'more'}):
            self.assertTrue(self.connect()['more'])
            self.assertEqual(json.loads(bv.EXTRA_REPOS.read_text()), ['bb:example/web'])

    def test_unsafe_requests(self):
        with patch.object(bv,'request') as provider:
            self.http('/bitbucket/connect',self.data,403)
            for url in ('http://bitbucket.org/a/b','https://bitbucket.org.evil/a/b',
                        'https://user@bitbucket.org/a/b','https://bitbucket.org/a/..'):
                self.data['url'] = url
                self.connect(422)
            provider.assert_not_called()

    def test_no_save_on_failure(self):
        with patch.object(bv,'request',side_effect=HTTPError('',401,'sample-token',{},None)):
            self.assertNotIn('sample-token',str(self.connect(422)))
            self.assertFalse(bv.BB_CONNECTIONS.records)
            self.assertFalse(bv.EXTRA_REPOS.exists())

    def test_remember_restart_change_disconnect(self):
        store = MemoryStore()
        bv.BB_CONNECTIONS = bv.provider_connections.Connections(store)
        self.data['remember'] = True
        with patch.object(bv, 'request', return_value={'values': []}):
            for token in ('first-test-token', 'replacement-test-token'):
                self.data['token'] = token
                result = self.connect()
                self.assertNotIn(token, json.dumps(result))
                bv.BB_CONNECTIONS = bv.provider_connections.Connections(store)
                self.assertEqual(bv.feeds('bb','example/desktop')[0]['Authorization'],'Bearer '+token)
                self.assertNotIn(token, json.dumps(self.http('/catalog')))
                self.assertNotIn('bitbucket',bv.catalog(bv.config,False)['connections'])
        self.assertEqual(len(store.saved),1)
        disconnect = dict(url='https://bitbucket.org/example/desktop',revision=result['revision'])
        self.http('/bitbucket/disconnect',disconnect,403)
        self.http('/bitbucket/disconnect',disconnect,headers={'Origin':'http://'+bv.HOST})
        self.assertFalse(store.saved)
        self.assertFalse(bv.provider_connections.Connections(store).tokens())

    def test_disabled_session_does_not_restore_token(self):
        store = MemoryStore()
        connections = bv.provider_connections.Connections(store)
        url = 'https://bitbucket.org/team/app'
        connections.change(url,['team/app'],'first',True)
        connections.change(url,['team/app'],'second',False)
        self.assertEqual(connections.tokens(),{'team/app':'second'})
        self.assertFalse(bv.provider_connections.Connections(store).tokens())

    def test_failed_save_does_not_replace_existing_secret(self):
        store = MemoryStore()
        connections = bv.provider_connections.Connections(store)
        url = 'https://bitbucket.org/team/app'
        connections.change(url,['team/app'],'first',True)
        with patch.object(store,'write',side_effect=OSError('denied')):
            with self.assertRaises(bv.provider_connections.ConnectionIssue):
                connections.change(url,['team/app'],'second',True)
        self.assertEqual(connections.tokens(),{'team/app':'first'})


class MemoryStore:
    def __init__(self):
        self.saved = {}

    def read(self):
        return self.saved

    def write(self,records):
        self.saved = records


class TestGitHub(WorkspaceServer):
    def setUp(self):
        super().setUp()
        self.store = MemoryStore()
        ctx = patch.object(bv,'GH_CONNECTIONS',bv.provider_connections.Connections(self.store,'gh'))
        ctx.start()
        self.addCleanup(ctx.stop)
        self.data = dict(url='https://github.com/Example/Site.git',token='github-test-token',
                         revision=self.http('/catalog')['revision'],remember=True)
        self.headers = {'Origin':'http://'+bv.HOST}

    def test_persistence_is_scoped(self):
        with patch.object(bv,'request',return_value=[]) as provider:
            result=self.http('/github/connect',self.data,headers=self.headers)
            provider.assert_called_once_with('https://api.github.com/repos/example/site/pulls?per_page=1',
                {'Authorization':'Bearer github-test-token'})
        self.assertNotIn('github-test-token',json.dumps(result))
        bv.GH_CONNECTIONS=bv.provider_connections.Connections(self.store,'gh')
        self.assertTrue(self.http('/catalog')['connections']['github']['urls'][0]['remembered'])
        self.assertNotIn('github',bv.catalog(bv.config,False)['connections'])
        self.assertEqual(bv.feeds('gh','Example/Site')[0],{'Authorization':'Bearer github-test-token'})
        self.assertFalse(bv.feeds('gh','example/other')[0])
        self.assertFalse(bv.feeds('bb','example/site')[0])
        self.http('/github/disconnect',dict(url=self.data['url'],revision=result['revision']),headers=self.headers)
        self.assertFalse(self.store.saved)

    def test_rejects_wrong_origin_host_and_missing_access(self):
        with patch.object(bv,'request') as provider:
            self.http('/github/connect',self.data,403)
            for url in ['https://github.com.example/a/b','https://github.com/a/..',
                        'https://bitbucket.org/a/b','https://github.com/a/repo?key=x']:
                self.http('/github/connect',dict(self.data,url=url),422,self.headers)
            provider.assert_not_called()
            provider.side_effect=HTTPError('',401,'github-test-token',{},None)
            error=self.http('/github/connect',self.data,422,self.headers)
            self.assertNotIn('github-test-token',json.dumps(error))
            self.assertFalse(self.store.saved)
