import getpass
import io
import json
import os
import sys
import unittest
import warnings
from unittest.mock import patch

import ai_gateway
import guided


URL='https://company.example.invalid/v1/chat/completions'
LOCAL='http://127.0.0.1:11434/api/chat'
OLD='old-credential-for-another-endpoint'
NEW='new-credential-for-this-endpoint'
REPO='dedicated-repository-token'


class Terminal(io.StringIO):
    def isatty(self):
        return True


class GuidedSetup(unittest.TestCase):
    def setUp(self):
        self.initial=dict(BV_AI='responses',BV_AI_KEY=OLD,BV_AI_URL='https://previous.example.invalid/v1/responses',
                          BV_AI_MODEL='old-model',BV_AI_MODE='refresh',BV_AVATAR_AI='responses',
                          BV_SEND_DESCRIPTIONS='yes',BV_GITHUB_TOKEN=REPO)
        for ctx in (patch.dict(os.environ,self.initial,clear=True),patch.object(sys,'stdin',Terminal()),
                    patch.object(sys,'stderr',Terminal()),patch.object(sys,'stdout',Terminal()),
                    patch.object(ai_gateway,'call',side_effect=AssertionError('No provider calls during setup'))):
            ctx.start()
            self.addCleanup(ctx.stop)
        key=patch.object(getpass,'getpass',return_value=NEW)
        self.get_key=key.start()
        self.addCleanup(key.stop)

    def enter(self,provider='1',url=URL,model='demo-model'):
        sys.stdin=Terminal('\n'.join([provider,url,model])+'\n')
        return guided.configure()

    def assert_private(self,result):
        output=sys.stdout.getvalue()+sys.stderr.getvalue()+str(result)
        for secret in (OLD,NEW,REPO):
            self.assertNotIn(secret,output)

    def assert_rejected(self,*args):
        with self.assertRaises(ValueError) as exc:
            self.enter(*args)
        self.assert_private(exc.exception)
        self.assertEqual(dict(os.environ),self.initial)

    def test_each_remote_format_prompts_for_a_fresh_key(self):
        cases=[('1','openai',URL),
               ('responses','responses','https://company.example.invalid/v1/responses'),
               ('3','anthropic','https://company.example.invalid/v1/messages'),
               ('azure','azure','https://company.example.invalid/openai/v1/chat/completions')]
        for choice,name,url in cases:
            with self.subTest(choice=choice),patch.dict(os.environ,self.initial,clear=True):
                self.get_key.reset_mock()
                def hidden(prompt):
                    self.assertEqual(dict(os.environ),self.initial)
                    self.assertNotIn(OLD,prompt)
                    return NEW
                self.get_key.side_effect=hidden
                status=self.enter(choice,url)
                self.get_key.assert_called_once()
                self.assertTrue(status['ready'])
                self.assertEqual(status,ai_gateway.describe(name))
                self.assertEqual(dict(os.environ),dict(self.initial,BV_AI=name,BV_AI_URL=url,BV_AI_MODEL='demo-model',
                                 BV_AI_KEY=NEW,BV_AI_MODE='manual',BV_AVATAR_AI='off',BV_SEND_DESCRIPTIONS='no'))
                self.assert_private(json.dumps(status))

    def test_first_run_needs_no_existing_credentials_or_files(self):
        with patch.dict(os.environ,{},clear=True),patch('builtins.open',side_effect=AssertionError('No files')):
            status=self.enter('OpenAI')
            self.assertTrue(status['ready'])
            self.assertEqual(os.environ['BV_AI_KEY'],NEW)
            self.assert_private(status)

    def test_local_setup_discards_stale_credentials_and_skips_secret_prompt(self):
        status=self.enter('5',LOCAL,'model:4b')
        self.assertTrue(status['ready'])
        self.assertEqual(os.environ['BV_AI'],'ollama')
        self.assertEqual(os.environ['BV_AI_MODE'],'manual')
        self.assertEqual(os.environ['BV_AVATAR_AI'],'off')
        self.assertEqual(os.environ['BV_SEND_DESCRIPTIONS'],'no')
        self.assertNotIn('BV_AI_KEY',os.environ)
        self.assertIn('OLLAMA_NO_CLOUD=1',sys.stdout.getvalue())
        self.get_key.assert_not_called()
        self.assert_private(status)

    def test_invalid_format_endpoint_or_model_stops_before_secret_prompt(self):
        for args in [('',),('0',),('6',),('bad-provider',),('ollama',URL),('ollama',LOCAL,'model:cloud'),
                     ('1','','model'),('2',URL),('1',URL+'?token='+OLD),('1',URL,''),
                     ('1',URL,'not a model'),('azure',URL),('openai','http://private.invalid/api')]:
            with self.subTest(args=args):
                self.assert_rejected(*args)
        self.get_key.assert_not_called()

    def test_no_reuse_after_endpoint_change_or_empty_prompt(self):
        for answer in ('',OLD,REPO,'\r\nsecret','Bearer '+NEW):
            self.get_key.return_value=answer
            self.assert_rejected()
        self.get_key.return_value=NEW
        self.assert_rejected('1',URL,NEW)
        self.assert_rejected('1',URL+'/'+NEW)

    def test_no_terminal_no_setup(self):
        for stream in ('stdin','stdout','stderr'):
            with patch.object(sys,stream,io.StringIO()):
                with self.assertRaisesRegex(ValueError,'interactive terminal'):
                    guided.configure()
                self.assertEqual(dict(os.environ),self.initial)
        self.get_key.assert_not_called()

    def test_getpass_fallback_is_rejected_before_read(self):
        def fallback(prompt):
            warnings.warn(NEW,getpass.GetPassWarning)
            self.fail('A warning must stop getpass before its fallback read.')
        self.get_key.side_effect=fallback
        self.assert_rejected()

    def test_cancel_and_input_errors_leave_environment_untouched(self):
        for error in (EOFError(),KeyboardInterrupt(),OSError(NEW),ValueError(NEW)):
            self.get_key.side_effect=error
            self.assert_rejected()
        self.get_key.reset_mock()
        sys.stdin=Terminal('openai\n')
        with self.assertRaisesRegex(ValueError,'cancelled'):
            guided.configure()
        self.get_key.assert_not_called()
        self.assertEqual(dict(os.environ),self.initial)
