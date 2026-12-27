import json
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlsplit

import branchview as bv
import provider_oauth as oauth
from test_workspace import WorkspaceServer


class TestSignIn(WorkspaceServer):
    def setUp(self):
        super().setUp()
        accounts = {src: oauth.Account(src) for src in ('gh', 'bb')}
        ctx = patch.dict(bv.OAUTH, accounts)
        ctx.start()
        self.addCleanup(ctx.stop)

    def call(self, src, op, status=200, **data):
        return self.http('/oauth', dict(src=src, op=op, **data), status,
                         headers={'Origin': 'http://' + bv.HOST})

    @patch('branchview.request')
    @patch('provider_oauth.exchange')
    def test_device_flow(self, exchange, read):
        gh = bv.OAUTH['gh']
        exchange.return_value = dict(user_code='TEST', device_code='hidden-device', expires_in=600)
        self.assertEqual(self.call('gh', 'begin')['code'], 'TEST')
        self.assertEqual(exchange.call_args.args[1]['scope'], '')
        self.call('gh', 'begin', private=True)
        self.assertEqual(exchange.call_args.args[1]['scope'], 'repo')
        gh.pending['next'] = 0
        exchange.return_value = dict(error='slow_down')
        self.assertEqual(self.call('gh', 'poll')['interval'], 10)
        gh.pending['next'] = 0
        exchange.return_value = dict(access_token='hidden-access')
        read.return_value = dict(login='octo')
        result = self.call('gh', 'poll')
        self.assertTrue(result['ready'])
        self.assertNotIn('hidden-', json.dumps(result))
        revision = self.http('/catalog')['revision']
        self.call('gh', 'select', 422, names=['octo/web'], revision=revision)
        read.return_value = [dict(full_name='Octo/Web')]
        names = self.call('gh', 'discover')['names']
        result = self.call('gh', 'select', names=names, revision=revision)
        self.assertNotIn('hidden-', json.dumps(result))
        self.assertEqual(bv.feeds('gh', 'octo/web')[0]['Authorization'], 'Bearer hidden-access')
        self.assertFalse(bv.feeds('gh', 'other/web')[0])
        self.assertNotIn('oauth', bv.catalog(bv.config, local=False)['connections'])
        self.call('gh', 'disconnect', revision=result['revision'])
        self.assertFalse(bv.feeds('gh', 'octo/web')[0])

    @patch('branchview.request')
    @patch('provider_oauth.exchange')
    def test_callback_and_discovery(self, exchange, read):
        bb = bv.OAUTH['bb']
        url = self.call('bb', 'begin', client='key', secret='hidden-secret')['url']
        self.assertNotIn('hidden-secret', url)
        state = parse_qs(urlsplit(url).query)['state'][0]
        path = oauth.CALLBACK + '?code=test&state=' + state
        headers = {'Sec-Fetch-Site':'cross-site','Cookie':'bv_oauth='+bb.pending['browser']}
        self.http(path, status=403)
        self.http(path+'invalid', status=403, headers=headers)
        exchange.assert_not_called()
        exchange.return_value = dict(access_token='hidden-access', refresh_token='hidden-refresh')
        read.return_value = dict(uuid='{id}',display_name='Test')
        self.assertIn(b'Signed in', self.http(path, headers=headers))
        self.http(path, status=403, headers=headers)
        self.assertNotIn('hidden-', json.dumps(self.call('bb','poll')))
        self.call('bb','discover',422,workspace='unknown')
        read.return_value = dict(values=[dict(workspace=dict(slug='team'))])
        self.assertEqual(self.call('bb','discover')['workspaces'], ['team'])
        read.return_value = dict(values=[dict(full_name='team/web')])
        self.assertEqual(self.call('bb','discover',workspace='team')['names'], ['team/web'])

    def test_origin_and_restart(self):
        self.http('/oauth', dict(src='gh',op='begin'), status=403)
        store = Mock()
        store.read.return_value = dict(access='expired',expiry=1,refresh='old',client='key',names=['team/web'])
        with patch('provider_oauth.exchange',return_value=dict(access_token='new',refresh_token='rotated')):
            self.assertEqual(oauth.Account('gh',store).token('team/web'),'new')
        store.read.return_value = store.write.call_args.args[0]
        self.assertEqual(oauth.Account('gh',store).token('team/web'),'new')
        self.assertEqual(store.read.return_value['refresh'],'rotated')
