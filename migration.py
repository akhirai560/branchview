import os
from pathlib import Path
import stat
import sys

from backups import read_settings


SETTINGS=('config.json','local-repos.json','inventory.json')
PENDING='.branchview-settings-import'
CONFLICT='BV_HOME already contains different settings. Keep both copies and merge them manually or choose an empty BV_HOME.'
INTERRUPTED='Settings import in progress or interrupted. Stop Branchview and back up BV_HOME. Check .branchview-settings-import and any partial copies before retrying.'


def _directory(value):
    directory=Path(value).expanduser().absolute()
    for part in (*reversed(directory.parents),directory):
        if part.is_symlink():
            if (sys.platform=='darwin' and part!=directory and str(part) in ('/tmp','/var','/etc')
                    and part.resolve()==Path('/private')/part.name):
                continue
            raise ValueError('Choose a real directory for settings. Symbolic links are not supported.')
    if directory.exists() and not directory.is_dir():
        raise ValueError('Choose a directory for the old installation and BV_HOME.')
    return directory


def _names(directory):
    result=[]
    for name in SETTINGS:
        try:
            info=(directory/name).lstat()
        except FileNotFoundError:
            continue
        if not stat.S_ISREG(info.st_mode):
            raise ValueError(f'Use a regular file for {name}. Directories and symbolic links cannot be migrated.')
        result.append(name)
    return result


def _profile(home):
    folder=_directory(home)
    if os.path.lexists(folder/PENDING):
        raise ValueError(INTERRUPTED)
    return folder,_names(folder)


def settings_directory(source,home):
    try:
        home,existing=_profile(home)
        if existing:
            return home
        source=_directory(source)
        return source if _names(source) else home
    except OSError:
        raise ValueError('Check read access to the installation directory and BV_HOME.') from None


def _publish(home,raw):
    home.mkdir(parents=True,exist_ok=True,mode=0o700)
    stage=home/PENDING
    try:
        stage.mkdir(mode=0o700)
    except FileExistsError:
        raise ValueError(INTERRUPTED) from None
    staged=[]
    published=[]
    try:
        if _names(home):
            raise ValueError(CONFLICT)
        for name,data in raw.items():
            path=stage/name
            fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL|getattr(os,'O_BINARY',0),0o600)
            staged.append(path)
            with os.fdopen(fd,'wb') as handle:
                handle.write(data)
                handle.flush()
                os.fsync(handle.fileno())
        for path in staged:
            target=home/path.name
            os.link(path,target)
            published.append(target)
    except BaseException:
        for target in published:
            try:
                if os.path.samestat(target.lstat(),(stage/target.name).lstat()):
                    target.unlink()
            except FileNotFoundError:
                pass
        raise
    finally:
        for path in staged:
            path.unlink(missing_ok=True)
        stage.rmdir()


def migrate_settings(source,home,explicit=False):
    try:
        home,existing=_profile(home)
        if existing and not explicit:
            return []
        source=_directory(source)
        names=_names(source)
        if not names:
            if explicit:
                raise ValueError('Select the older Branchview folder containing config.json, local-repos.json or inventory.json.')
            return []
        raw,values=read_settings(source,names)
        if existing:
            if existing==names and read_settings(home,existing)[1]==values:
                return []
            raise ValueError(CONFLICT)
        _publish(home,raw)
        return names
    except FileExistsError:
        raise ValueError(CONFLICT) from None
    except OSError:
        raise ValueError('Could not import settings. Check folder permissions, free space and hard-link support in BV_HOME. The originals were kept.') from None
