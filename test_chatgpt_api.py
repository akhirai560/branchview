import io
import json
import unittest
from unittest.mock import patch

import chatgpt_api as api


TOKEN = 'fake-test-token'
MODEL = 'gpt-sample'
INPUT = 'What is the next step?'


def events(*records):
    return b''.join(b'data: ' + json.dumps(r).encode() + b'\r\n\r\n' for r in records)


def delta(text):
    return {'type': 'response.output_text.delta', 'delta': text}


COMPLETE = {'type': 'response.completed'}


class ChatGPTPlanTests(unittest.TestCase):
    def setUp(self):
        https = patch.object(api.http.client, 'HTTPSConnection')
        self.factory = https.start()
        self.addCleanup(https.stop)
        self.connection = self.factory.return_value

    def reply(self, raw, status=200):
        response = io.BytesIO(raw)
        response.status = status
        self.connection.getresponse.return_value = response

    def generate(self):
        return api.complete(TOKEN, MODEL, 'Answer briefly.', INPUT)

    def test_catalog_retains_server_preference_and_hides_unlisted(self):
        self.reply(json.dumps({'models': [
            {'slug': 'z', 'visibility': 'list'}, {'slug': 'a', 'visibility': 'list'},
            {'slug': 'z', 'visibility': 'list'}, {'slug': 'secret', 'visibility': 'hide'},
            {'slug': '<script>', 'visibility': 'list'}, {'slug': 'hidden'}, None,
        ]}).encode())
        self.assertEqual(api.models(TOKEN), ['z', 'a'])
        self.factory.assert_called_once_with('api.openai.com', timeout=15)
        args, kw = self.connection.request.call_args
        self.assertEqual(args, ('GET', '/v1/models'))
        self.assertEqual(kw['headers']['Authorization'], 'Bearer ' + TOKEN)
        self.connection.close.assert_called_once()

    def test_public_stream_only_uses_supplied_input_and_no_tools(self):
        self.reply(b': heartbeat\n\nevent: response.created\ndata: {"type":\ndata: "response.created"}\n\n' +
                   events(delta('Next '), delta('step.'), COMPLETE))
        self.assertEqual(self.generate(), 'Next step.')
        self.factory.assert_called_once_with('api.openai.com', timeout=120)
        args, kw = self.connection.request.call_args
        self.assertEqual(args, ('POST', '/v1/responses'))
        self.assertEqual(kw['headers']['Authorization'], 'Bearer ' + TOKEN)
        self.assertEqual(kw['headers']['Accept'], 'text/event-stream')
        self.assertEqual(json.loads(kw['body']), dict(model=MODEL, instructions='Answer briefly.',
                         input=[dict(role='user', content=INPUT)], stream=True, store=False))

    def test_redirect_and_http_failures_never_echo_or_retry(self):
        for status in (302, 400, 401, 403, 429, 503):
            self.connection.request.reset_mock()
            self.reply(json.dumps({'error': {'code': TOKEN, 'message': INPUT}}).encode(), status)
            with self.assertRaises(api.PlanError) as failure:
                self.generate()
            self.assertEqual(isinstance(failure.exception, api.PlanExpired), status == 401)
            self.assertNotIn(TOKEN, str(failure.exception))
            self.assertNotIn(INPUT, str(failure.exception))
            self.connection.request.assert_called_once()

    def test_terminal_plan_error_after_text_does_not_return_partial_answer(self):
        code = 'subscription_sharing_usage_limit_exceeded'
        self.reply(events(delta('Partial text'), {'type': 'response.failed',
                          'response': {'error': {'code': code, 'message': TOKEN}}}))
        with self.assertRaises(api.PlanError) as failure:
            self.generate()
        self.assertEqual(failure.exception.code, code)
        self.assertNotIn(TOKEN, str(failure.exception))

    def test_terminal_success_is_required(self):
        for raw in (events(delta('Partial')), events(delta('x')) + b'data: [DONE]\n\n',
                    events(delta('partial'), {'type': 'response.incomplete'}),
                    events({'type': 'error', 'message': TOKEN}), events(COMPLETE),
                    events(delta(TOKEN), COMPLETE), b'data: invalid\n\n'):
            self.reply(raw)
            with self.assertRaises(api.PlanError):
                self.generate()

    def test_bounded_requests_and_replies(self):
        with self.assertRaises(api.PlanError):
            api.complete(TOKEN, MODEL, 'test', 'x' * api._MAX_INPUT)
        with self.assertRaises(api.PlanError):
            api.models(TOKEN + '\r\nBad')
        self.factory.assert_not_called()
        with patch.object(api, '_MAX_RESPONSE', 64):
            self.reply(b'x' * 65)
            with self.assertRaises(api.PlanError):
                api.models(TOKEN)
            self.reply(b'data: ' + b'x' * 65)
            with self.assertRaises(api.PlanError):
                self.generate()

    def test_network_failure_safe_message(self):
        self.connection.getresponse.side_effect = TimeoutError(TOKEN)
        with self.assertRaises(api.PlanError) as failure:
            self.generate()
        self.assertNotIn(TOKEN, str(failure.exception))
        self.connection.close.assert_called_once()
