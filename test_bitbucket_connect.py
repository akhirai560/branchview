import json
from unittest.mock import patch
from urllib.error import HTTPError

import branchview as bv
from test_workspace import WorkspaceServer


class TestConnect(WorkspaceServer):
    def setUp(self):
        super().setUp()
        tokens = patch.object(bv, 'BB_CONNECTIONS', bv.bitbucket_connect.Connections())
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
        bv.BB_CONNECTIONS = bv.bitbucket_connect.Connections(store)
        self.data['remember'] = True
        with patch.object(bv, 'request', return_value={'values': []}):
            for token in ('first-test-token', 'replacement-test-token'):
                self.data['token'] = token
                result = self.connect()
                self.assertNotIn(token, json.dumps(result))
                bv.BB_CONNECTIONS = bv.bitbucket_connect.Connections(store)
                self.assertEqual(bv.feeds('bb','example/desktop')[0]['Authorization'],'Bearer '+token)
                self.assertNotIn(token, json.dumps(self.http('/catalog')))
                self.assertNotIn('bitbucket',bv.catalog(bv.config,False)['connections'])
        self.assertEqual(len(store.saved),1)
        disconnect = dict(url='https://bitbucket.org/example/desktop',revision=result['revision'])
        self.http('/bitbucket/disconnect',disconnect,403)
        self.http('/bitbucket/disconnect',disconnect,headers={'Origin':'http://'+bv.HOST})
        self.assertFalse(store.saved)
        self.assertFalse(bv.bitbucket_connect.Connections(store).tokens())

    def test_disabled_session_does_not_restore_token(self):
        store = MemoryStore()
        connections = bv.bitbucket_connect.Connections(store)
        url = 'https://bitbucket.org/team/app'
        connections.change(url,['team/app'],'first',True)
        connections.change(url,['team/app'],'second',False)
        self.assertEqual(connections.tokens(),{'team/app':'second'})
        self.assertFalse(bv.bitbucket_connect.Connections(store).tokens())

    def test_failed_save_does_not_replace_existing_secret(self):
        store = MemoryStore()
        connections = bv.bitbucket_connect.Connections(store)
        url = 'https://bitbucket.org/team/app'
        connections.change(url,['team/app'],'first',True)
        with patch.object(store,'write',side_effect=OSError('denied')):
            with self.assertRaises(bv.bitbucket_connect.ConnectionIssue):
                connections.change(url,['team/app'],'second',True)
        self.assertEqual(connections.tokens(),{'team/app':'first'})


class MemoryStore:
    def __init__(self):
        self.saved = {}

    def read(self):
        return self.saved

    def write(self,records):
        self.saved = records
