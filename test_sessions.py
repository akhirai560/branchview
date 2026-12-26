import json
import os
from pathlib import Path
import shlex
import stat
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

import hook_config
import session_hook as hook

CLAUDE='e36a9d03-abcd-4120-889e-83610875310c'
CODEX='019c1e7a-819d-7200-b4b9-db5aac945ff8'
NOW=int(time.time()*1000)


class TestSessions(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home=Path(tmp.name)
        env=patch.dict(os.environ,{'CLAUDE_CONFIG_DIR':tmp.name,'CODEX_HOME':tmp.name,'BV_HOME':tmp.name},clear=True)
        env.start()
        self.addCleanup(env.stop)
        clock=patch.object(hook.time,'time',return_value=NOW/1000)
        clock.start()
        self.addCleanup(clock.stop)
        self.claude=self.home/'projects'/'example'/f'{CLAUDE}.jsonl'
        self.codex=self.home/'sessions'/'2026'/'12'/'25'/f'rollout-2026-12-25T11-02-24-{CODEX}.jsonl'
        self.signal=self.home/'signals'/f'codex-{CODEX}.json'
        self.settings={'discover_files':True,'signals':True}

    def touch(self,path,age=0):
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_text('private transcript',encoding='utf8')
        stamp=(NOW-age)*1000000
        os.utime(path,ns=(stamp,stamp))

    def listing(self,**options):
        return hook.discover({**self.settings,**options},self.home)

    def event(self,name,**extra):
        hook.record('codex',dict(session_id=CODEX,hook_event_name=name,**extra),self.home)

    def test_default_disabled_and_provider_scope(self):
        self.touch(self.claude)
        self.event('Stop')
        with patch.object(hook.os,'scandir',side_effect=AssertionError('discovery disabled')):
            self.assertEqual(hook.discover({},self.home),[])
            self.assertEqual(self.listing(providers=[]),[])
            self.assertEqual(self.listing(providers='claude'),[])
        self.assertEqual([r['tool'] for r in self.listing(providers=['claude'])],['Claude Code'])
        self.assertEqual([r['tool'] for r in self.listing(providers=['codex'])],['Codex'])
        self.assertEqual(len(self.listing()),2)

    def test_files_use_names_only_with_stable_codex_identity(self):
        self.touch(self.claude)
        self.touch(self.codex,180000)
        self.touch(self.codex.with_suffix('.jsonl.zst'))
        self.touch(self.codex.with_name(self.codex.stem+'_'+CLAUDE+'.jsonl.zst'),75000)
        self.touch(self.claude.with_name('other-'+CODEX+'.jsonl'))
        with patch.object(Path,'open',side_effect=AssertionError('transcript was opened')):
            rows=self.listing()
        self.assertEqual([r['uuid'] for r in rows],[CLAUDE,CODEX])
        self.assertEqual(rows[1]['time'],NOW-75000)
        self.assertTrue(all(r['source']=='file' and r['status']=='Recent' for r in rows))
        self.assertNotIn(str(self.home),json.dumps(rows))

    def test_signal_and_file_precedence(self):
        self.touch(self.codex)
        for age,state,expected in [(120000,'Turn finished','Recent'),(1000,'Needs approval','Needs approval')]:
            hook.write_private(self.signal,dict(status=state,time=NOW-age))
            self.assertEqual(self.listing()[0]['status'],expected)
        self.codex.unlink()
        hook.write_private(self.signal,dict(status='Running',time=NOW-hook.STALE_AFTER-1))
        self.assertEqual(self.listing()[0]['status'],'Check session')
        hook.write_private(self.signal,dict(status='Turn finished',time=NOW-hook.MAX_AGE-1))
        self.assertFalse(self.listing())

    def test_hooks_keep_only_state_and_time(self):
        for name,state in [('UserPromptSubmit','Running'),('PermissionRequest','Needs approval'),
                           ('PostToolUse','Running'),('Interrupt','Interrupted'),('SessionEnd','Ended')]:
            self.event(name,tool_input={'command':'sensitive'},last_assistant_message='sensitive')
            self.assertEqual(json.loads(self.signal.read_text()),{'time':NOW,'status':state})
            self.assertEqual(self.listing()[0]['source'],'hook')
        self.event('Stop',agent_id='child')
        self.assertEqual(self.listing()[0]['status'],'Ended')
        hook.record('claude',dict(session_id=CLAUDE,hook_event_name='StopFailure',error_details='sensitive'),self.home)
        self.assertEqual(self.listing(providers=['claude'])[0]['status'],'Turn failed')
        if os.name=='posix':
            self.assertEqual(stat.S_IMODE(self.signal.stat().st_mode),0o600)
            self.assertEqual(stat.S_IMODE(self.signal.parent.stat().st_mode),0o700)

    def test_duplicate_running_updates_debounced(self):
        self.event('UserPromptSubmit')
        with patch.object(hook,'write_private',wraps=hook.write_private) as writer:
            self.event('PostToolUse')
            writer.assert_not_called()
            self.event('PermissionRequest')
            self.event('PostToolUse')
            self.assertEqual(writer.call_count,2)
            self.assertEqual(self.listing()[0]['status'],'Running')

    def test_avoid_opening_expired_signal_files(self):
        self.touch(self.signal,hook.MAX_AGE+1)
        with patch.object(Path,'open',side_effect=AssertionError('expired signal was opened')):
            self.assertFalse(self.listing())

    def test_skip_damaged_files_and_out_of_range_times(self):
        self.touch(self.claude)
        self.signal.parent.mkdir()
        for value in ('bad JSON','{}','null','["unexpected"]',' ' * 1200,
                      '{"status":"Running","time":1e999}',
                      json.dumps({'status':'Running','time':NOW+86400000})):
            self.signal.write_text(value)
            self.assertEqual([r['uuid'] for r in self.listing()],[CLAUDE])

    @unittest.skipUnless(os.name=='posix','Symlinks require local permissions')
    def test_skip_symlinked_files_and_directories(self):
        self.touch(self.home/'elsewhere'/self.claude.name)
        self.claude.parent.parent.mkdir()
        self.claude.parent.symlink_to(self.home/'elsewhere',target_is_directory=True)
        self.codex.parent.mkdir(parents=True)
        self.codex.symlink_to(self.home/'elsewhere'/self.claude.name)
        (self.home/'signals').symlink_to(self.home/'elsewhere',target_is_directory=True)
        self.event('Stop')
        self.assertFalse(self.signal.exists())
        self.assertEqual(self.listing(),[])

    def test_private_write_preserves_previous_version_and_cleans_failed_tmp(self):
        path=self.home/'board.json'
        hook.write_private(path,{'version':1})
        with patch.object(hook.os,'replace',side_effect=OSError('disk unavailable')):
            with self.assertRaises(OSError):
                hook.write_private(path,{'version':2,'note':'sensitive'})
        self.assertEqual(list(self.home.iterdir()),[path])
        self.assertEqual(json.loads(path.read_text()),{'version':1})

    def test_generated_hooks_run_in_isolation_without_approval_decisions(self):
        for tool in ('claude','codex'):
            data=hook_config.config(tool)['hooks']
            self.assertEqual('StopFailure' in data,tool=='claude')
            self.assertTrue({'Interrupt','Stop','SessionEnd','PermissionRequest'}<=data.keys())
            for event in ('PermissionRequest','Stop'):
                command=shlex.split(data[event][0]['hooks'][0]['command'])
                self.assertEqual(command[0],sys.executable)
                raw=json.dumps({'hook_event_name':event,'session_id':CODEX,'prompt':'sensitive'})
                proc=subprocess.run(command,input=raw,capture_output=True,text=True,check=True,timeout=5)
                self.assertEqual(proc.stderr,'')
                self.assertEqual(proc.stdout.strip(),'{}' if event=='Stop' and tool=='codex' else '')
                path=self.home/'signals'/f'{tool}-{CODEX}.json'
                self.assertEqual(json.loads(path.read_text())['status'],hook.STATES[event])
                self.assertNotIn('sensitive',path.read_text())

    def test_invalid_and_over_limit_hook_payloads_do_nothing(self):
        hook.record('codex',dict(session_id='unknown',hook_event_name='Stop'),self.home)
        hook.record('unsupported',dict(session_id=CODEX,hook_event_name='Stop'),self.home)
        self.event('Unknown')
        self.event('PermissionRequest',agent_id='child')
        command=shlex.split(hook_config.config('codex')['hooks']['UserPromptSubmit'][0]['hooks'][0]['command'])
        raw=json.dumps(dict(session_id=CODEX,hook_event_name='UserPromptSubmit',prompt='x'*hook.MAX_INPUT))
        proc=subprocess.run(command,input=raw,capture_output=True,text=True,check=True,timeout=5)
        self.assertEqual((proc.stdout,proc.stderr),('',''))
        self.assertFalse((self.home/'signals').exists())

    def test_most_recent_hundred_and_file_expiry(self):
        for i in range(102):
            uid=f'99000000-1234-5678-8888-{i:012x}'
            self.touch(self.claude.with_name(uid+'.jsonl'),i*1000)
        self.touch(self.claude,hook.MAX_AGE+1)
        rows=self.listing()
        self.assertEqual(len(rows),100)
        self.assertEqual(rows[0]['time'],NOW)
        self.assertEqual(rows[-1]['time'],NOW-99000)
        self.assertEqual(len({r['name'] for r in rows}),100)
