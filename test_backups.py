import json
import os
from pathlib import Path
import stat
import tempfile
import unittest
from unittest.mock import patch
import warnings
import zipfile

import backups
from backups import create_backup, restore_backup, verify_backup


SIGNAL='signals/claude-11111111-1111-1111-1111-111111111111.json'


class BackupTests(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root=Path(temp.name)
        self.home=self.root/'home'
        self.archive=self.root/'backup.zip'
        self.target=self.root/'restore'
        self.files={
            'board.json':dict(version=8,tasks=[dict(id=1,title='Old card'),dict(id=2,title='Read 📚',type='Read',lane='To do',url='https://example.org/')]),
            'config.json':dict(repositories=['gh:example/ui'],watch=['gh:example/ui'],brief=['bb:example/app'],
                               github_orgs=['example'],import_inventory=True,pr_only=True,ai_repositories=['gh:example/ui'],
                               sessions=dict(signals=True,discover_files=False,providers=['claude','codex']),
                               features={'Search':['DEV-22','fácil']}),
            'inventory.json':{'bb:example/app':'2026-09-08T11:10:00.123+00:00','gh:example/server':'2026-03-01T00:00:00Z','gh:example/new':''},
            'local-repos.json':['gh:local/repo'],
            SIGNAL:dict(time=1738499272000,status='Turn finished')
        }
        for name,data in self.files.items():
            self.write(name,data)

    def write(self,name,data):
        path=self.home/name
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_text(json.dumps(data,ensure_ascii=False),encoding='utf8')

    def crafted(self,entries,version=1):
        manifest=backups._manifest({k if isinstance(k,str) else k.filename:v for k,v in entries})
        manifest['version']=version
        with zipfile.ZipFile(self.archive,'w') as archive:
            archive.writestr('manifest.json',json.dumps(manifest))
            for name,raw in entries:
                archive.writestr(name,raw)

    def roundtrip(self):
        self.assertEqual(create_backup(self.home,self.archive),len(self.files))
        self.assertEqual(verify_backup(self.archive),len(self.files))
        self.assertEqual(restore_backup(self.archive,self.target),len(self.files))

    def test_round_trip_keeps_only_expected_data_and_private_modes(self):
        for name in ('storage.json','private-key.pem','wifi.pem','.env','other.json','branchview.py','signals/foreign.json'):
            self.write(name,'excluded-marker')
        with patch.dict(os.environ,{'BV_AI_KEY':'private-marker'}):
            self.roundtrip()
        with zipfile.ZipFile(self.archive) as archive:
            self.assertEqual(set(archive.namelist()),set(self.files)|{'manifest.json'})
            for name in archive.namelist():
                self.assertNotIn(b'marker',archive.read(name))
        for name in self.files:
            self.assertEqual((self.home/name).read_bytes(),(self.target/name).read_bytes())
        if os.name=='posix':
            for path in [self.archive]+[self.target/name for name in self.files]:
                self.assertEqual(stat.S_IMODE(path.stat().st_mode),0o600)
            for path in (self.target,self.target/'signals'):
                self.assertEqual(stat.S_IMODE(path.stat().st_mode),0o700)

    def test_backup_preserves_topics_lists_and_checklist_progress(self):
        group=dict(title='QA',items=[dict(text='Run tests',done=True),dict(text='Smoke test',done=False)])
        card=dict(id=3,title='Deploy',topic='Release',labels=['Infra'],listId='Ready to ship',
                  position=7.5,archived=True,checklists=[group])
        board=self.files['board.json']
        board['tasks'].append(card)
        self.write('board.json',board)
        self.roundtrip()
        self.assertEqual(json.loads((self.target/'board.json').read_text()),board)
        group['items'][0]['extra']=True
        self.crafted([('board.json',json.dumps(board).encode())])
        with self.assertRaises(ValueError):
            verify_backup(self.archive)

    def test_empty_destination_and_legacy_board(self):
        source=self.root/'legacy'
        source.mkdir()
        self.assertEqual(create_backup(source,self.archive),0)
        self.assertFalse(self.archive.exists())
        old=b'{"version":3,"tasks":[{"id":3,"title":"Legacy"}]}'
        (source/'board.json').write_bytes(old)
        self.target.mkdir()
        self.assertEqual(create_backup(source,self.archive),1)
        self.assertEqual(restore_backup(self.archive,self.target),1)
        self.assertEqual((self.target/'board.json').read_bytes(),old)

    def test_no_overwrites_and_preexisting_backup_preserved(self):
        self.roundtrip()
        raw=self.archive.read_bytes()
        self.write('board.json',dict(version=9,tasks=[]))
        with self.assertRaisesRegex(ValueError,'exists'):
            create_backup(self.home,self.archive)
        self.assertEqual(self.archive.read_bytes(),raw)
        (self.target/'other.txt').write_text('existing')
        with self.assertRaisesRegex(ValueError,'empty'):
            restore_backup(self.archive,self.target)
        self.assertEqual((self.target/'other.txt').read_text(),'existing')

    def test_backup_cannot_create_reserved_data_files(self):
        (self.home/'board.json').unlink()
        for name in ('board.json','storage.json'):
            with self.assertRaisesRegex(ValueError,'separate'):
                create_backup(self.home,self.home/name)
            self.assertFalse((self.home/name).exists())

    def test_normal_task_titles_and_repo_names_are_kept(self):
        self.write('board.json',dict(version=1,tasks=[dict(id=1,title='Basic implementation of token refresh')]))
        self.write('local-repos.json',['gh:example/sk-dashboard'])
        self.roundtrip()

    def test_invalid_schema_rejected_on_both_paths(self):
        for name,bad in (
            ('config.json',{'repositories':[],'token':'private-marker'}),
            ('config.json',{'sessions':{'credential':'private-marker'}}),
            ('config.json',{'features':{'UI':'invalid'}}),
            ('config.json',{'watch':['gh:missing/repo']}),
            ('config.json',{'repositories':['gh:team/ui','gh:TEAM/UI']}),
            ('config.json',{'ai_repositories':['unsupported']}),
            ('inventory.json',{'gh:demo/r':'not-a-date'}),
            ('local-repos.json',['gh:demo/..']),
            ('board.json',{'tasks':[],'version':True}),
            ('board.json',{'tasks':[{'id':1,'title':'Task','note':'ghp_12345678900000'}],'version':1}),
            (SIGNAL,{'time':5,'status':'Running','content':'private-marker'}),
            (SIGNAL,{'time':True,'status':'Unexpected'})
        ):
            with self.subTest(name=name,bad=bad):
                self.write(name,bad)
                with self.assertRaises(ValueError) as err:
                    create_backup(self.home,self.archive)
                self.assertNotIn('private-marker',str(err.exception))
                self.assertFalse(self.archive.exists())
                self.write(name,self.files[name])
                self.crafted([(name,json.dumps(bad).encode())])
                with self.assertRaises(ValueError):
                    restore_backup(self.archive,self.target)
                self.assertFalse(self.target.exists())
                self.archive.unlink()

    def test_configured_credentials_never_exported(self):
        self.write('board.json',dict(version=0,tasks=[dict(id=1,title='Review',note='private-marker')]))
        with patch.dict(os.environ,{'BV_GITHUB_TOKEN':'private-marker'}):
            with self.assertRaisesRegex(ValueError,'credentials'):
                create_backup(self.home,self.archive)
        self.assertFalse(self.archive.exists())

    def test_tamper_damage_missing_manifest_and_bad_versions(self):
        name='board.json'
        raw=(self.home/name).read_bytes()
        self.archive.write_bytes(b'incomplete')
        with self.assertRaises(ValueError):
            verify_backup(self.archive)
        for version in (True,0,2,'1'):
            self.crafted([(name,raw)],version)
            with self.assertRaisesRegex(ValueError,'version'):
                verify_backup(self.archive)
        for include in (False,True):
            with zipfile.ZipFile(self.archive,'w') as archive:
                if include:
                    archive.writestr('manifest.json',json.dumps(backups._manifest({name:b'changed'})))
                archive.writestr(name,raw)
            with self.assertRaisesRegex(ValueError,'manifest'):
                verify_backup(self.archive)

    def test_untrusted_archive_names_duplicates_links_and_size_limits(self):
        link=zipfile.ZipInfo('board.json')
        link.external_attr=(stat.S_IFLNK|0o600)<<16
        board=('board.json',(self.home/'board.json').read_bytes())
        for entries in ([board,board],[(link,board[1])],[('/board.json',b'{}')],[('../outside',b'{}')],
                        [('signals/../board.json',b'{}')],[('signals\\file.json',b'{}')],[('wifi.pem',b'{}')],
                        [(SIGNAL,b' '*1025)],[('board.json',b'{"version":1,"version":2,"tasks":[]}')]):
            with self.subTest(entries=entries):
                with warnings.catch_warnings():
                    warnings.simplefilter('ignore',UserWarning)
                    self.crafted(entries)
                with self.assertRaises(ValueError):
                    restore_backup(self.archive,self.target)
                self.assertFalse(self.target.exists())
                self.assertFalse((self.root/'outside').exists())
        self.crafted([board])
        with patch.object(backups,'MAX_BYTES',10),self.assertRaises(ValueError):
            verify_backup(self.archive)

    @unittest.skipUnless(os.name=='posix','Requires symbolic links')
    def test_reject_symlinked_input_and_destination(self):
        create_backup(self.home,self.archive)
        real=self.root/'empty'
        real.mkdir()
        self.target.symlink_to(real,target_is_directory=True)
        with self.assertRaises(ValueError):
            restore_backup(self.archive,self.target)
        self.assertEqual(list(real.iterdir()),[])
        self.archive.unlink()
        signal=self.home/SIGNAL
        source=signal.rename(self.root/'source')
        signal.symlink_to(source)
        with self.assertRaises(ValueError):
            create_backup(self.home,self.archive)
        self.assertFalse(self.archive.exists())

    def test_failed_write_or_install_leaves_no_partial_files(self):
        with patch.object(backups.os,'fsync',side_effect=OSError),self.assertRaises(ValueError):
            create_backup(self.home,self.archive)
        self.assertEqual(set(self.root.iterdir()),{self.home})
        create_backup(self.home,self.archive)
        with patch.object(backups.os,'fsync',side_effect=[None,OSError]),self.assertRaises(ValueError):
            restore_backup(self.archive,self.target)
        self.assertEqual(set(self.root.iterdir()),{self.home,self.archive})
        self.target.mkdir()
        with patch.object(Path,'rename',side_effect=OSError),self.assertRaises(ValueError):
            restore_backup(self.archive,self.target)
        self.assertEqual(list(self.target.iterdir()),[])
        self.assertEqual(set(self.root.iterdir()),{self.home,self.archive,self.target})


if __name__=='__main__':
    unittest.main()
