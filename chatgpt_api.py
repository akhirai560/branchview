"""ChatGPT plan requests for a signed-in local account. No tools or API-key fallback."""
import http.client
import json
import re
import time
from contextlib import contextmanager

_HOST = 'api.openai.com'
_MAX_INPUT = 256 * 1024
_MAX_RESPONSE = 4 * 1024 * 1024
_MAX_TEXT = 256 * 1024
_SLUG = re.compile(r'[a-zA-Z0-9][a-zA-Z0-9_.:/+-]{0,190}')


class PlanError(Exception):
    def __init__(self, message, code='request_failed'):
        self.code = code
        super().__init__(message)


class PlanExpired(PlanError):
    pass


_ERRORS = {
    'subscription_sharing_user_not_eligible': 'ChatGPT plan usage is unavailable for this account or workspace.',
    'subscription_sharing_usage_limit_exceeded': 'ChatGPT usage limit reached. Check Manage usage in ChatGPT.',
    'subscription_sharing_usage_unavailable': 'ChatGPT could not check your usage. Please try later.',
    'subscription_sharing_user_unavailable': 'ChatGPT account information is temporarily unavailable. Please try later.',
    'subscription_sharing_unsupported_capability': 'This model or request is unsupported with your ChatGPT plan.',
    'subscription_sharing_route_not_supported': 'This request is unavailable with your ChatGPT plan.',
    'chatpass_v2_scope_not_authorized': 'This account has not granted permission to use its ChatGPT plan.',
    'chatpass_v2_invalid_authorization_context': 'Check this app’s ChatGPT permissions.',
}


def _failure(status, error):
    # Never return free-form upstream errors, which can echo credentials or input.
    code = error.get('code') if isinstance(error, dict) else None
    if status == 401 or code == 'subscription_sharing_invalid_user':
        raise PlanExpired('ChatGPT could not verify your sign-in.', 'unauthorized')
    if isinstance(code, str) and code in _ERRORS:
        raise PlanError(_ERRORS[code], code)
    if status == 403:
        raise PlanError('Your account, workspace or location does not allow this request.')
    if status == 429:
        raise PlanError('ChatGPT rate or usage limit reached. Check Manage usage in ChatGPT.')
    if status >= 500:
        raise PlanError('ChatGPT is temporarily unavailable. Please try later.')
    raise PlanError('ChatGPT could not complete this request.')


@contextmanager
def _request(token, body=None):
    if not isinstance(token, str) or not re.fullmatch(r'[!-~]{1,65536}', token):
        raise PlanExpired('Connect your ChatGPT account first.', 'unauthorized')
    headers = {'Authorization': 'Bearer ' + token, 'Accept': 'application/json'}
    if body is not None:
        headers.update({'Content-Type': 'application/json', 'Accept': 'text/event-stream'})
    # HTTPSConnection uses the system CA store and never follows a redirect.
    conn = http.client.HTTPSConnection(_HOST, timeout=120 if body else 15)
    try:
        if body is None:
            conn.request('GET', '/v1/models', headers=headers)
        else:
            conn.request('POST', '/v1/responses', body=body, headers=headers)
        with conn.getresponse() as res:
            if res.status != 200:
                error = None
                if 400 <= res.status < 600 and res.status != 401:
                    try:
                        data = json.loads(res.read(65536))
                        if isinstance(data, dict):
                            error = data.get('error')
                    except (ValueError, RecursionError):
                        pass
                _failure(res.status, error)
            yield res
    except TimeoutError:
        raise PlanError('ChatGPT timed out. Try a shorter question.') from None
    except (OSError, http.client.HTTPException):
        raise PlanError('ChatGPT connection interrupted. Check your network and try again.') from None
    except (ValueError, RecursionError):
        raise PlanError('ChatGPT returned an unreadable response.') from None
    finally:
        conn.close()


def models(access_token: str) -> list[str]:
    """Return only listed models in the order supplied for this account."""
    with _request(access_token) as res:
        raw = res.read(_MAX_RESPONSE + 1)
        if len(raw) > _MAX_RESPONSE:
            raise PlanError('ChatGPT returned an oversized model list.')
        data = json.loads(raw)
    rows = data.get('models') if isinstance(data, dict) else None
    if not isinstance(rows, list):
        raise PlanError('ChatGPT returned an unexpected model list.')
    choices = [row['slug'] for row in rows if isinstance(row, dict)
               and row.get('visibility') == 'list' and isinstance(row.get('slug'), str)
               and _SLUG.fullmatch(row['slug']) and access_token not in row['slug']]
    if not choices:
        raise PlanError('No models are available for this ChatGPT account.')
    return list(dict.fromkeys(choices))


def _events(res):
    remaining = _MAX_RESPONSE
    deadline = time.monotonic() + 120
    lines = []
    while True:
        line = res.readline(remaining + 1)
        if not line:
            return
        remaining -= len(line)
        if remaining < 0:
            raise PlanError('ChatGPT returned an oversized response.')
        if time.monotonic() > deadline:
            raise TimeoutError()
        line = line.rstrip(b'\r\n')
        if line.startswith(b'data:'):
            lines.append(line[5:].lstrip(b' '))
        elif not line and lines:
            raw = b'\n'.join(lines)
            lines = []
            if raw == b'[DONE]':
                return
            event = json.loads(raw)
            if not isinstance(event, dict):
                raise ValueError()
            yield event


def complete(access_token: str, model: str, system: str, payload: str) -> str:
    """Collect text deltas only after a successful terminal Responses event."""
    if not isinstance(model, str) or not _SLUG.fullmatch(model):
        raise PlanError('Choose a ChatGPT model.')
    if not all(isinstance(v, str) and v.strip() for v in (system, payload)):
        raise PlanError('Enter a question before sending.')
    if access_token and any(access_token in value for value in (model, system, payload)):
        raise PlanError('Remove credentials before sending.')
    body = json.dumps(dict(model=model, instructions=system, input=[dict(role='user', content=payload)],
                           store=False, stream=True), ensure_ascii=False).encode()
    if len(body) > _MAX_INPUT:
        raise PlanError('Shorten the message or remove some context.')
    parts = []
    size = 0
    with _request(access_token, body) as res:
        for event in _events(res):
            kind = event.get('type')
            if kind == 'response.output_text.delta':
                text = event.get('delta')
                if not isinstance(text, str):
                    raise ValueError()
                size += len(text)
                if size > _MAX_TEXT:
                    raise PlanError('The reply is too long. Ask for a shorter answer.')
                parts.append(text)
            elif kind == 'response.completed':
                result = ''.join(parts).strip()
                if not result or access_token in result:
                    raise PlanError('ChatGPT did not return a usable text answer.')
                return result
            elif kind == 'response.incomplete':
                raise PlanError('ChatGPT stopped before finishing. Try a shorter request.')
            elif kind in ('response.failed', 'error'):
                response = event.get('response')
                _failure(0, response.get('error') if isinstance(response, dict) else event.get('error', event))
    raise PlanError('ChatGPT connection ended before the answer was complete.')
