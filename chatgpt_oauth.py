"""Sign in with ChatGPT for locally hosted apps. The caller owns protected storage."""
import base64
import hashlib
import json
import re
import secrets
import time
from http.client import HTTPException, HTTPSConnection
from urllib.parse import urlencode, urlsplit

ISSUER = 'https://auth.openai.com'
RESOURCE = 'https://api.openai.com/v1'
REGISTER = 'dynamic_agent_client'
DIRECT = 'chatgpt.tokens.use.direct'
SCOPE = 'openid profile email offline_access resource.invoke ' + DIRECT
TOKEN = '/api/accounts/oauth/token'
FAILURE = 'ChatGPT could not verify the connection. Please sign in again.'


class AuthError(Exception):
    """Only user-safe diagnostics should reach the browser."""


class _Unavailable(AuthError):
    pass


def _request(path, form=None):
    # Connect only to the issuer. In particular, do not follow POST redirects.
    conn = HTTPSConnection('auth.openai.com', timeout=10)
    try:
        headers = {'Accept': 'application/json'}
        body = None
        if form is not None:
            headers['Content-Type'] = 'application/x-www-form-urlencoded'
            body = urlencode(form).encode()
        conn.request('GET' if form is None else 'POST', path, body, headers)
        response = conn.getresponse()
        if response.status >= 500:
            raise _Unavailable('ChatGPT is temporarily unavailable. Try again later.')
        if response.status != 200:
            raise AuthError(FAILURE)
        raw = response.read(262145)
        if len(raw) > 262144:
            raise AuthError(FAILURE)
        if not raw and path.endswith('/revoke'):
            return {}
        data = json.loads(raw)
        if not isinstance(data, dict):
            raise AuthError(FAILURE)
        return data
    except (OSError, HTTPException):
        raise _Unavailable('Could not connect to ChatGPT. Check your network and try again.') from None
    except (ValueError, RecursionError):
        raise AuthError(FAILURE) from None
    finally:
        conn.close()


def _checked(value, limit=32768):
    if not isinstance(value, str) or not 0 < len(value) <= limit or not re.fullmatch(r'[!-~]+', value):
        raise AuthError(FAILURE)
    return value


def _client(value):
    value = _checked(value, 512)
    if value == REGISTER or not re.fullmatch(r'[A-Za-z0-9._~-]+', value):
        raise AuthError(FAILURE)
    return value


def authorize(registration, redirect_uri):
    if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]{1,5}/auth/callback', redirect_uri):
        raise AuthError('Use the local Branchview callback address.')
    host = _checked(registration.get('ext_agent_host_id'), 512)
    state, nonce, verifier = (secrets.token_urlsafe(40) for _ in range(3))
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip('=')
    params = dict(response_type='code', client_id=REGISTER, ext_agent_host_id=host,
                  redirect_uri=redirect_uri, scope=SCOPE, resource=RESOURCE, state=state,
                  nonce=nonce, code_challenge_method='S256', code_challenge=challenge)
    if registration.get('client_id'):
        params['client_id'] = _client(registration['client_id'])
    else:
        params['agent_name_hint'] = 'Branchview'
    pending = dict(state=state, nonce=nonce, verifier=verifier, redirect_uri=redirect_uri,
                   registration=dict(registration), deadline=time.monotonic()+600)
    return ISSUER+'/api/accounts/authorize?'+urlencode(params), pending


def _identity(token, client, nonce):
    try:
        import jwt
        from jwt.algorithms import RSAAlgorithm
    except ImportError:
        raise AuthError('ChatGPT sign-in requires PyJWT with cryptography. Update Branchview and restart.') from None
    try:
        header = jwt.get_unverified_header(token)
        kid = _checked(header.get('kid'), 512)
        if header.get('alg') != 'RS256':
            raise AuthError(FAILURE)
        keys = _request('/.well-known/jwks.json')['keys']
        key, = [k for k in keys if k.get('kid') == kid and k.get('kty') == 'RSA'
                and k.get('use', 'sig') == 'sig' and k.get('alg', 'RS256') == 'RS256']
        claims = jwt.decode(token, RSAAlgorithm.from_jwk(key), algorithms=['RS256'],
                            issuer=ISSUER, audience=client,
                            options={'require': ['iss', 'aud', 'sub', 'exp', 'iat']})
        if nonce is not None and not secrets.compare_digest(_checked(claims.get('nonce')), nonce):
            raise AuthError(FAILURE)
        if claims.get('azp', client) != client:
            raise AuthError(FAILURE)
        return claims
    except AuthError:
        raise
    except Exception:
        raise AuthError(FAILURE) from None


def _record(result, registration, nonce=None, previous=None):
    previous = previous or {}
    scope = result.get('scope', previous.get('scope', ''))
    if not isinstance(scope, str) or DIRECT not in scope.split() or 'resource.invoke' not in scope.split():
        raise AuthError('ChatGPT plan access was not granted. Check plan eligibility and grant plan usage during sign-in.')
    lifetime = result.get('expires_in')
    if type(lifetime) is not int or lifetime <= 0 or str(result.get('token_type')).lower() != 'bearer':
        raise AuthError(FAILURE)
    registration = dict(registration)
    email = previous.get('email', '')
    token = _checked(result.get('id_token', previous.get('id_token')))
    if not previous or 'id_token' in result:
        claims = _identity(token, registration['client_id'], nonce)
        subject = _checked(claims.get('sub'), 512)
        if registration.get('subject') and registration['subject'] != subject:
            raise AuthError('The signed-in ChatGPT account does not match this registration.')
        registration['subject'] = subject
        if isinstance(claims.get('email'), str):
            email = claims['email'][:320]
    return dict(registration=registration, access_token=_checked(result.get('access_token')),
                refresh_token=_checked(result.get('refresh_token')), id_token=token,
                expires_at=int(time.time())+lifetime, scope=scope, email=email)


def exchange(pending, query, save_registration):
    if (time.monotonic() >= pending['deadline'] or
            not secrets.compare_digest(_checked(query.get('state'), 256), pending['state']) or
            query.get('iss', ISSUER) != ISSUER):
        raise AuthError('This sign-in link is invalid or expired. Start again in Branchview.')
    if 'error' in query:
        raise AuthError('ChatGPT sign-in was not approved. Start again when ready.')
    code = _checked(query.get('code'))
    registration = dict(pending['registration'])
    client = _client(query.get('client_id', registration.get('client_id')))
    if registration.get('client_id') and registration['client_id'] != client:
        raise AuthError(FAILURE)
    if not registration.get('client_id'):
        registration['client_id'] = client
        save_registration(dict(registration))
    result = _request(TOKEN, dict(grant_type='authorization_code', client_id=client, code=code,
                                  code_verifier=pending['verifier'], redirect_uri=pending['redirect_uri'],
                                  resource=RESOURCE))
    record = _record(result, registration, pending['nonce'])
    save_registration(dict(record['registration']))
    return record


def refresh(record):
    registration = record['registration']
    result = _request(TOKEN, dict(grant_type='refresh_token', client_id=_client(registration.get('client_id')),
                                  refresh_token=_checked(record.get('refresh_token')), resource=RESOURCE))
    return _record(result, registration, previous=record)


def revoke(record):
    form = dict(token=_checked(record.get('refresh_token')), token_type_hint='refresh_token',
                client_id=_client(record['registration'].get('client_id')))
    for attempt in range(2):
        try:
            endpoint = _request('/.well-known/openid-configuration').get('revocation_endpoint')
            if endpoint != ISSUER+'/api/accounts/oauth/revoke':
                raise AuthError(FAILURE)
            _request(urlsplit(endpoint).path, form)
            return
        except _Unavailable:
            if attempt == 0:
                time.sleep(0.5)
                continue
        except AuthError:
            pass
        raise AuthError('Remote sign-out was not confirmed. Disconnect Branchview in ChatGPT settings.')
