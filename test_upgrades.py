import json
import os
from pathlib import Path
import subprocess
import sys
from unittest.mock import patch

import branchview as bv
import backups
import upgrades
from session_hook import write_private
from test_workspace import WorkspaceServer


class TestUpgrades(WorkspaceServer):
    def setUp(self):
        super().setUp()
        self.data=self.home/'first'
        self.old=self.home/'previous'
        self.saved=dict(version=4,tasks=[dict(id=10,title='Inspect changes',type='Review',lane='In progress',
                                              done=False,ref='gh:demo',priority='High',due='2026-12-28',note='Keep this')])
        write_private(self.data/'board.json',self.saved)

    def cli(self,*args,success=True):
        result=subprocess.run([sys.executable,str(bv.ROOT/'branchview.py'),*args],capture_output=True,text=True,
                              env=dict(os.environ,HOME=str(self.home),BV_HOME=str(self.data),PYTHONDONTWRITEBYTECODE='1'))
        self.assertEqual(result.returncode==0,success,result.stderr)
        return result.stdout if success else result.stderr

    def test_read_only_doctor_exposes_counts_and_catches_missing_or_broken_boards(self):
        summary=self.cli('--doctor')
        self.assertIn('Saved cards: 1 | Board revision: 4',summary)
        self.assertNotIn('Inspect changes',summary)
        self.assertEqual(list(self.data.iterdir()),[self.data/'board.json'])
        write_private(self.data/'board.json',{'tasks':[]})
        self.assertIn('Could not validate',self.cli('--doctor',success=False))
        (self.data/'board.json').unlink()
        self.assertIn('No saved board found',self.cli('--doctor'))
        self.assertEqual(list(self.data.iterdir()),[])

    def test_older_tabs_cannot_write_or_refresh_after_upgrade(self):
        without={'X-Branchview-Host':None}
        self.assertIn('host',self.http('/catalog',headers=without))
        with patch.object(bv,'request') as provider:
            for path in ('/sessions','/board','/updates','/ai/usage','/snapshot?r=0'):
                self.http(path,headers=without,status=412)
            for path in ('/board','/backup','/ai/test','/ai/run','/avatar','/repositories'):
                self.http(path,{'version':0,'tasks':[]},headers=without,status=412)
            provider.assert_not_called()
        self.assertFalse((self.home/'board.json').exists())
        self.assertFalse((self.home/'backups').exists())

    def test_custom_data_path_diagnostics(self):
        def doctor(value):
            return subprocess.run([sys.executable,str(bv.ROOT/'branchview.py'),'--doctor'],cwd=self.home,
                                  capture_output=True,text=True,env=dict(os.environ,BV_HOME=value,PYTHONDONTWRITEBYTECODE='1'))
        result=doctor('first')
        self.assertEqual(result.returncode,0)
        self.assertIn(str(self.data),result.stdout)
        self.assertIn('relative BV_HOME',result.stderr)
        self.assertNotEqual(doctor('').returncode,0)
        self.assertNotIn('Warning:',doctor(str(self.data)).stderr)

    def test_one_preflight_per_version_and_safe_downgrade_refusal(self):
        original=(self.data/'board.json').read_bytes()
        first=upgrades.initialize(self.data)
        self.assertEqual(backups.verify_backup(first),1)
        self.assertIsNone(upgrades.initialize(self.data))
        with patch.object(upgrades,'VERSION','0.6.0'):
            second=upgrades.initialize(self.data)
            self.assertNotEqual(first,second)
            self.assertIsNone(upgrades.initialize(self.data))
        with self.assertRaisesRegex(ValueError,'newer'):
            upgrades.initialize(self.data)
        self.assertEqual((self.data/'board.json').read_bytes(),original)
        self.assertEqual(len(list((self.data/'backups').iterdir())),2)

    def test_validation_failure_does_not_mark_release_or_overwrite_user_data(self):
        original=(self.data/'board.json').read_bytes()
        with patch.object(upgrades,'verify_backup',return_value=0):
            with self.assertRaisesRegex(ValueError,'verified'):
                upgrades.initialize(self.data)
        self.assertEqual((self.data/'board.json').read_bytes(),original)
        self.assertFalse((self.data/upgrades.MARKER).exists())
        for value in [dict(schema=8,app='0.5.0'),dict(schema=True,app='0.5.0'),dict(schema=1,app='test')]:
            write_private(self.data/upgrades.MARKER,value)
            with self.assertRaises(ValueError):
                upgrades.initialize(self.data)

    def test_full_board_and_500_repo_upgrade_preserves_ai_scope(self):
        names=[('gh:' if i%2 else 'bb:')+'example/service-'+str(i) for i in range(500)]
        settings=dict(import_inventory=True,watch=names[:10],brief=names[10:25],ai_repositories=names[5:8],
                      features={'Search experience':['UI-91','Search update']})
        write_private(self.old/'inventory.json',{name:'2026-12-01T00:00:00Z' for name in names})
        write_private(self.old/'config.json',settings)
        cards=[dict(id=i+1,title=f'Review change {i+1}',note='प्रगति · 試験 · '+str(i),type='Review',
                    lane='In progress',sourceRepo=names[i%25],priority='High',due='2026-12-28') for i in range(2500)]
        write_private(self.data/'board.json',dict(version=9020,tasks=cards))
        self.cli('--migrate-from',str(self.old))
        copy,=(self.data/'backups').glob('*.zip')
        restored=self.home/'separate'
        self.assertEqual(backups.restore_backup(copy,restored),3)
        for filename in ('config.json','inventory.json','board.json'):
            self.assertEqual((restored/filename).read_bytes(),(self.data/filename).read_bytes())
        self.data=restored
        summary=self.cli('--doctor')
        self.assertIn('Saved cards: 2500 | Board revision: 9020',summary)
        self.assertIn('Repositories: 500 | Detailed by default: 25',summary)
        self.assertEqual(json.loads((restored/'config.json').read_text())['ai_repositories'],names[5:8])

    def test_cli_migrate_preserve_reverify_isolated_restore(self):
        write_private(self.old/'config.json',{'repositories':['gh:example/web'],'watch':['gh:example/web']})
        write_private(self.old/'local-repos.json',['bb:example/api'])
        write_private(self.old/'inventory.json',{'gh:example/ui':'2026-12-26T09:12:01Z'})
        (self.old/'.env').write_text('private local values')
        self.assertIn(upgrades.VERSION,self.cli('--version'))
        self.assertIn('Copied settings',self.cli('--migrate-from',str(self.old)))
        self.assertIn('ready',self.cli('--migrate-from',str(self.old)))
        self.assertEqual(len(list((self.data/'backups').iterdir())),1)
        self.assertIn('Repositories: 2',self.cli('--doctor'))
        self.assertFalse((self.data/'.env').exists())
        self.assertTrue((self.old/'config.json').exists())
        archive=self.home/'copy.zip'
        self.assertIn('Verified backup',self.cli('--backup',str(archive)))
        self.assertIn('Verified 4',self.cli('--verify-backup',str(archive)))
        self.cli('--backup',str(archive),success=False)
        self.cli('--restore-backup',str(archive),success=False)
        self.cli('--restore-backup',str(archive),'--restore-to',str(self.data),success=False)
        other=self.home/'restored'
        self.cli('--restore-backup',str(archive),'--restore-to',str(other))
        for f in backups.FILES:
            self.assertEqual((other/f).read_bytes(),(self.data/f).read_bytes())
        self.assertEqual(json.loads((other/'board.json').read_text()),self.saved)

    def test_backup_button_does_not_publish_files_or_allow_phone_backups(self):
        write_private(self.home/'board.json',self.saved)
        self.assertIsNone(self.http('/updates')['latest'])
        status=self.http('/backup',{})
        self.assertEqual(status['created'],status['latest']['name'])
        self.assertNotIn('Inspect changes',str(status))
        self.assertEqual(backups.verify_backup(self.home/'backups'/status['created']),1)
        self.http('/backups/'+status['created'],status=404)
        self.http('/backup',{'filename':'test'},status=400)
        self.server.authority='192.168.1.22:8766'
        self.server.token='test-session'
        headers={'Cookie':'__Host-bv=test-session'}
        self.http('/updates',status=403,headers=headers)
        self.http('/backup',{},status=403,headers=headers)
        self.assertEqual(len(list((self.home/'backups').iterdir())),1)
