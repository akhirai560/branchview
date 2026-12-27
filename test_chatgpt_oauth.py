import base64
import hashlib
import time
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

import chatgpt_oauth as auth


class TestChatGPTAuth(unittest.TestCase):
    def setUp(self):
        self.host = {'ext_agent_host_id': 'urn:uuid:0b4cb005-b67b-4095-8751-47f0b806c839'}
        self.redirect = 'http://127.0.0.1:18765/auth/callback'
        self.url, self.pending = auth.authorize(self.host, self.redirect)
        self.query = dict(code='dummy', client_id='oaiapp_123', state=self.pending['state'])
        self.saved = []
        self.result = dict(access_token='mock_access', refresh_token='mock_refresh', id_token='mock_id',
                           expires_in=3600, scope=auth.SCOPE, token_type='Bearer')
        self.identity = dict(sub='test-user', email='test@example.org')

    def test_authorization_and_reauthorization(self):
        params = parse_qs(urlsplit(self.url).query)
        self.assertEqual(params['agent_name_hint'], ['Branchview'])
        self.assertEqual(params['client_id'], [auth.REGISTER])
        self.assertEqual(params['redirect_uri'], [self.redirect])
        self.assertIn(auth.DIRECT, params['scope'][0].split())
        verifier = self.pending['verifier']
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip('=')
        self.assertEqual(params['code_challenge'], [challenge])
        self.assertNotIn(verifier, self.url)
        with patch.object(auth, '_request', return_value=self.result) as request, \
                patch.object(auth, '_identity', return_value=self.identity) as verify:
            record = auth.exchange(self.pending, self.query, self.saved.append)
            verify.assert_called_once_with('mock_id','oaiapp_123',self.pending['nonce'])
            self.assertEqual(request.call_args.args[1]['client_id'], 'oaiapp_123')
            self.assertEqual(request.call_args.args[1]['code_verifier'], verifier)
            self.assertEqual(record['registration'], self.saved[-1])
            self.assertEqual(record['registration']['subject'], 'test-user')
            self.assertEqual(record['email'], 'test@example.org')
            url, pending = auth.authorize(record['registration'], self.redirect)
            self.assertNotIn('agent_name_hint',url)
            self.assertNotIn('mock_access',url)
            self.assertNotEqual(pending['state'],self.pending['state'])
            query = dict(code='second', state=pending['state'])
            auth.exchange(pending, query, self.saved.append)
            with self.assertRaises(auth.AuthError):
                auth.exchange(pending, dict(query,client_id='mismatch'), self.saved.append)
            verify.return_value = dict(self.identity, sub='wrong-user')
            with self.assertRaises(auth.AuthError):
                auth.exchange(pending, query, self.saved.append)

    def test_invalid_callback_never_exchanges(self):
        with patch.object(auth, '_request') as request:
            for args in [dict(state='wrong'),dict(state='é'),dict(iss='bad'),dict(error='denied'),
                         dict(client_id=''),dict(client_id=auth.REGISTER),dict(code=None)]:
                with self.assertRaises(auth.AuthError):
                    auth.exchange(self.pending, dict(self.query, **args), self.saved.append)
            self.pending['deadline'] = 0
            with self.assertRaises(auth.AuthError):
                auth.exchange(self.pending, self.query, self.saved.append)
            self.assertFalse(self.saved)
            request.assert_not_called()

    def test_permission_required_and_registration_kept(self):
        with patch.object(auth, '_request', return_value=dict(self.result,scope='openid profile')):
            with self.assertRaises(auth.AuthError):
                auth.exchange(self.pending, self.query, self.saved.append)
        self.assertEqual(self.saved, [dict(self.host, client_id='oaiapp_123')])

    def test_refresh_and_revoke(self):
        with patch.object(auth, '_request', return_value=self.result) as request, \
                patch.object(auth, '_identity', return_value=self.identity):
            original = auth.exchange(self.pending, self.query, self.saved.append)
            request.return_value = dict(self.result, refresh_token='rotated')
            updated = auth.refresh(original)
            self.assertNotIn('scope', request.call_args.args[1])
            self.assertEqual(updated['refresh_token'], 'rotated')
            self.assertEqual(original['refresh_token'], 'mock_refresh')
            endpoint = dict(revocation_endpoint=auth.ISSUER+'/api/accounts/oauth/revoke')
            request.side_effect = [endpoint, {}]
            self.assertIsNone(auth.revoke(updated))
            self.assertEqual(request.call_args.args[1]['token'], 'rotated')
            request.side_effect = [dict(revocation_endpoint='https://example.com/revoke')]
            with self.assertRaises(auth.AuthError):
                auth.revoke(updated)

    def test_signed_identity(self):
        try:
            import jwt
            from cryptography.hazmat.primitives.asymmetric import rsa
        except ImportError:
            self.skipTest('Optional ChatGPT dependencies unavailable')
        key = rsa.generate_private_key(public_exponent=65537,key_size=2048)
        jwk = jwt.algorithms.RSAAlgorithm.to_jwk(key.public_key(),as_dict=True)
        jwk['kid'] = 'test'
        claims = dict(iss=auth.ISSUER, sub='test-user', iat=int(time.time()), exp=int(time.time())+60,
                      aud='oaiapp_123', nonce='expected')
        def sign(**overrides):
            return jwt.encode(dict(claims,**overrides),key,algorithm='RS256',headers={'kid':'test'})
        with patch.object(auth,'_request',return_value={'keys':[jwk]}):
            self.assertEqual(auth._identity(sign(),'oaiapp_123','expected'),claims)
            for bad in [dict(nonce='other'),dict(aud='wrong'),dict(iss='wrong'),dict(exp=1)]:
                with self.assertRaises(auth.AuthError):
                    auth._identity(sign(**bad),'oaiapp_123','expected')


if __name__ == '__main__':
    unittest.main()
