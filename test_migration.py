import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from migration import migrate_settings,settings_directory,PENDING,SETTINGS


class TestMigration(unittest.TestCase):
    def setUp(self):
        folder=tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root=Path(folder.name)
        self.source=self.root/'older installation'
        self.source.mkdir()
        self.home=self.root/'new profile'
        self.config=dict(repositories=['gh:demo/web'],import_inventory=True,watch=['bb:demo/api'],
                         brief=['gh:demo/layout'],features={'Layout':['layout']},ai_repositories=['gh:demo/web'],
                         sessions={'providers':['claude','codex'],'signals':False},github_orgs=['demo'])
        self.values=dict(zip(SETTINGS,(self.config,['gh:demo/layout'],{'bb:demo/api':'2026-11-15T12:00:00Z'})))

    def write(self):
        for name,data in self.values.items():
            (self.source/name).write_text(json.dumps(data,indent=2)+'\n',encoding='utf8')

    def migrate(self,explicit=False):
        return migrate_settings(self.source,self.home,explicit)

    def test_read_only_location_does_not_migrate_or_mix_settings(self):
        self.assertEqual(settings_directory(self.source,self.home),self.home)
        self.write()
        self.assertEqual(settings_directory(self.source,self.home),self.source)
        self.assertFalse(self.home.exists())
        self.home.mkdir()
        (self.home/'board.json').write_bytes(b'local')
        self.assertEqual(settings_directory(self.source,self.home),self.source)
        (self.home/'local-repos.json').write_bytes(b'[]')
        self.assertEqual(settings_directory(self.source,self.home),self.home)
        self.assertEqual({p.name for p in self.home.iterdir()},{'board.json','local-repos.json'})

    def test_preserves_board_originals_and_private_permissions(self):
        self.write()
        self.home.mkdir(mode=0o700)
        for name in ('board.json','wifi-key.pem','signals.json','.env','config.example.json','tokens.json'):
            (self.source/name).write_text('ignored',encoding='utf8')
        board=self.home/'board.json'
        board.write_bytes(b'local data')
        before={p.name:p.read_bytes() for p in self.source.iterdir()}
        self.assertEqual(self.migrate(),list(SETTINGS))
        self.assertEqual({p.name for p in self.home.iterdir()},{*SETTINGS,'board.json'})
        self.assertEqual(board.read_bytes(),b'local data')
        self.assertEqual(before,{p.name:p.read_bytes() for p in self.source.iterdir()})
        for name in SETTINGS:
            dest=self.home/name
            self.assertEqual(before[name],dest.read_bytes())
            self.assertFalse(dest.samefile(self.source/name))
            if os.name=='posix':
                self.assertEqual(dest.stat().st_mode&0o777,0o600)
        self.assertEqual(self.migrate(),[])
        self.assertEqual(self.migrate(True),[])

    def test_empty_sources(self):
        self.assertEqual(self.migrate(),[])
        self.assertFalse(self.home.exists())
        with self.assertRaisesRegex(ValueError,'older Branchview'):
            self.migrate(True)
        with self.assertRaisesRegex(ValueError,'older Branchview'):
            migrate_settings(self.root/'missing',self.home,True)

    def test_local_repository_only_installation(self):
        self.values={'local-repos.json':['gh:demo/small']}
        self.write()
        self.assertEqual(self.migrate(True),['local-repos.json'])
        if os.name=='posix':
            self.assertEqual(self.home.stat().st_mode&0o777,0o700)

    def test_home_settings_win_and_explicit_conflicts_are_non_destructive(self):
        self.write()
        self.migrate(True)
        current=self.home/'config.json'
        current.write_bytes(b'{"repositories":[]}')
        saved={p.name:p.read_bytes() for p in self.home.iterdir()}
        self.assertEqual(self.migrate(),[])
        with self.assertRaisesRegex(ValueError,'merge'):
            self.migrate(True)
        (self.source/'config.json').write_bytes(b'broken')
        self.assertEqual(self.migrate(),[])
        self.assertEqual(saved,{p.name:p.read_bytes() for p in self.home.iterdir()})

    def test_does_not_merge_partial_home(self):
        self.write()
        self.home.mkdir()
        (self.home/'local-repos.json').write_text('[]',encoding='utf8')
        self.assertEqual(self.migrate(),[])
        with self.assertRaisesRegex(ValueError,'merge'):
            self.migrate(True)
        self.assertEqual(list(self.home.iterdir()),[self.home/'local-repos.json'])

    def test_rejects_invalid_or_incomplete_import_before_writing(self):
        for name,bad in [('config.json','[]'),('config.json','{"repositories":[],"repositories":[]}'),
                         ('config.json','{"BV_AI_KEY":"private-test-key"}'),('config.json','{"features":{"x":"a"}}'),
                         ('config.json','{"features":{"UI":["token=private-test-key"]}}'),
                         ('config.json','{"sessions":{"signals":"yes"}}'),('config.json','{"watch":["gh:unknown/item"]}'),
                         ('config.json','{"repositories":["gh:ab/c","gh:AB/C"]}'),
                         ('inventory.json','{"gh:demo/a":"broken"}'),('inventory.json','['),
                         ('local-repos.json','["https://example.org"]')]:
            with self.subTest(name=name,bad=bad):
                self.write()
                (self.source/name).write_text(bad,encoding='utf8')
                with self.assertRaises(ValueError) as raised:
                    self.migrate()
                self.assertNotIn('private-test-key',str(raised.exception))
                self.assertFalse(self.home.exists())
        self.write()
        (self.source/'inventory.json').unlink()
        with self.assertRaisesRegex(ValueError,'inventory.json'):
            self.migrate(True)
        self.assertFalse(self.home.exists())

    @unittest.skipUnless(hasattr(os,'symlink'),'Symlinks unsupported')
    def test_rejects_directory_and_file_symlinks(self):
        self.write()
        alias=self.root/'alias'
        try:
            alias.symlink_to(self.source,target_is_directory=True)
        except OSError:
            self.skipTest('Cannot create symlinks here')
        with self.assertRaisesRegex(ValueError,'links'):
            migrate_settings(alias,self.home)
        with self.assertRaisesRegex(ValueError,'links'):
            migrate_settings(self.source,alias)
        self.home.mkdir()
        path=self.home/'config.json'
        path.symlink_to(self.root/'absent')
        with self.assertRaisesRegex(ValueError,'links'):
            settings_directory(self.source,self.home)
        with self.assertRaisesRegex(ValueError,'links'):
            self.migrate()
        path.unlink()
        other=self.source/'inventory.json'
        other.unlink()
        other.symlink_to(self.source/'config.json')
        with self.assertRaisesRegex(ValueError,'links'):
            self.migrate()
        self.assertFalse(any(self.home.iterdir()))

    def test_rolls_back_failed_publication_and_allows_retry(self):
        self.write()
        original=os.link
        def fail_second(source,target):
            if target.name=='local-repos.json':
                raise OSError('no space')
            original(source,target)
        with patch('migration.os.link',side_effect=fail_second):
            with self.assertRaisesRegex(ValueError,'originals'):
                self.migrate()
        self.assertFalse(any(self.home.iterdir()))
        self.assertEqual(self.migrate(),list(SETTINGS))

    def test_concurrent_file_cannot_be_overwritten(self):
        self.write()
        original=os.link
        def other_writer(source,target):
            if target.name=='local-repos.json':
                target.write_bytes(b'["gh:other/site"]')
            original(source,target)
        with patch('migration.os.link',side_effect=other_writer):
            with self.assertRaisesRegex(ValueError,'merge'):
                self.migrate()
        self.assertEqual([p.name for p in self.home.iterdir()],['local-repos.json'])
        self.assertEqual((self.home/'local-repos.json').read_bytes(),b'["gh:other/site"]')

    def test_interrupted_import_never_silently_uses_a_partial_set(self):
        self.write()
        (self.home/PENDING).mkdir(parents=True)
        partial=self.home/'local-repos.json'
        partial.write_bytes(b'[]')
        with self.assertRaisesRegex(ValueError,'interrupted'):
            self.migrate()
        self.assertEqual(partial.read_bytes(),b'[]')
