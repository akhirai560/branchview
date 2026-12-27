import datetime as dt
import json
from pathlib import Path
import re
import secrets

from backups import create_backup,verify_backup
from private_files import write_private

VERSION='0.5.6'
SCHEMA=1
MARKER='storage.json'
ARCHIVE=re.compile(r'Branchview-[0-9TZ]+-[a-f0-9]{10}\.zip')


def current_release(home):
    path=Path(home)/MARKER
    if path.is_symlink():
        raise ValueError('The data version file cannot be a symbolic link.')
    if not path.exists():
        return None
    try:
        saved=json.loads(path.read_text(encoding='utf8'))
        if not isinstance(saved,dict) or type(saved.get('schema')) is not int:
            raise ValueError()
        version=saved['app']
        if not isinstance(version,str) or not re.fullmatch(r'[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}',version):
            raise ValueError()
    except (OSError,ValueError,KeyError):
        raise ValueError('Cannot read storage.json. Check the workspace location or restore a verified backup into a new directory.') from None
    if saved['schema']!=SCHEMA:
        raise ValueError('This data format is not supported. Use a compatible release or restore to a separate directory.')
    if tuple(map(int,version.split('.')))>tuple(map(int,VERSION.split('.'))):
        raise ValueError('A newer Branchview release used this workspace. Start that version or restore to a new location.')
    return version


def backup_now(home,destination=None):
    home=Path(home)
    if destination is None:
        directory=home/'backups'
        if directory.is_symlink():
            raise ValueError('Use a real backups directory in the workspace.')
        directory.mkdir(parents=True,exist_ok=True,mode=0o700)
        stamp=dt.datetime.now(dt.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
        destination=directory/f'Branchview-{stamp}-{secrets.token_hex(5)}.zip'
    destination=Path(destination).expanduser().absolute()
    count=create_backup(home,destination)
    if not count:
        return None
    if verify_backup(destination)!=count:
        raise ValueError('The backup could not be verified. Keep the old installation and retry.')
    return destination


def initialize(home,force=False):
    home=Path(home)
    previous=current_release(home)
    if previous==VERSION and not force:
        return None
    data=any((home/name).exists() for name in ('board.json','config.json','inventory.json','local-repos.json','signals'))
    copy=backup_now(home) if data else None
    write_private(home/MARKER,dict(schema=SCHEMA,app=VERSION))
    return copy


def info(home):
    folder=Path(home)/'backups'
    latest=None
    if folder.is_dir() and not folder.is_symlink():
        for f in folder.iterdir():
            if ARCHIVE.fullmatch(f.name) and not f.is_symlink() and f.is_file():
                stamp=int(f.stat().st_mtime*1000)
                if latest is None or stamp>latest['time']:
                    latest=dict(name=f.name,time=stamp)
    return dict(version=VERSION,schema=SCHEMA,latest=latest,customHome=Path(home)!=Path.home()/'.branchview')
