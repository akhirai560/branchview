import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import tempfile
from urllib.parse import unquote
import zipfile
import zlib

from workspace import REPO, validate_cards


# Retain validation for files in older workspace archives.
TOOLS={'codex','claude'}
UUID=r'[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}'
SIGNAL=re.compile(rf'(claude|codex)-({UUID})\.json')
STATES={'UserPromptSubmit':'Running','PermissionRequest':'Needs approval','PostToolUse':'Running',
        'Stop':'Turn finished','StopFailure':'Turn failed','Interrupt':'Interrupted','SessionEnd':'Ended'}
VERSION=1
MANIFEST='manifest.json'
FILES=('board.json','config.json','inventory.json','local-repos.json')
CONFIG={'repositories','watch','brief','github_orgs','pr_only','import_inventory','ai_repositories','features','sessions'}
MAX_FILES=16384
MAX_BYTES=32*1024*1024
MAX_ARCHIVE=48*1024*1024
CREDENTIAL=re.compile(
    r'(?i)-----BEGIN (?:[A-Z0-9 ]*PRIVATE KEY|CERTIFICATE)-----|'
    r'\b(?:gh[pousr]_|github_pat_|sk-(?:proj|ant)-|xox[baprs]-|ATATT)[\w.-]{8,}|\bsk-[\w.-]{16,}|'
    r'\b(?:authorization\s*:\s*basic|bearer)\s+[a-z0-9+/_.=-]{12,}|'
    r'\b(?:access[_-]?token|token|password|api[_-]?key|secret|x-amz-signature)\s*[:=]\s*\S'
)


def _require(condition,message='Unexpected data structure.'):
    if not condition:
        raise ValueError(message)


def _unique(pairs):
    values=dict(pairs)
    _require(len(values)==len(pairs))
    return values


def _parse(name,raw):
    try:
        value=json.loads(raw.decode('utf-8'),object_pairs_hook=_unique)
        text=json.dumps(value,ensure_ascii=False,allow_nan=False)
        text.encode('utf-8')
    except (ValueError,RecursionError):
        raise ValueError(f'Invalid or ambiguous JSON in {name}. Check the file before retrying.') from None
    if name!=MANIFEST:
        decoded=unquote(text)
        for key in ('BV_AI_KEY','BV_GITHUB_TOKEN','BV_BITBUCKET_TOKEN'):
            secret=os.environ.get(key,'')
            if len(secret)>=8 and secret in decoded:
                raise ValueError(f'Remove credentials from {name} before retrying.')
        if CREDENTIAL.search(decoded):
            raise ValueError(f'Remove possible credentials or certificate data from {name} before retrying.')
    return value


def _repo_list(values):
    _require(isinstance(values,list) and all(isinstance(s,str) and REPO.fullmatch(s) for s in values))
    _require(len({s.lower() for s in values})==len(values))
    return values


def _config(cfg,inventory,local):
    _require(isinstance(cfg,dict))
    _require(set(cfg)<=CONFIG,'Unsupported fields in config.json. Move extra fields to a separate private file or use a compatible Branchview release.')
    _require(all(type(cfg.get(k,False)) is bool for k in ('pr_only','import_inventory')))
    repos=_repo_list(cfg.get('repositories',[]))
    names={s.lower():s for s in repos}
    if cfg.get('import_inventory'):
        _require(inventory is not None,'Import is enabled in config.json. Supply inventory.json or disable import_inventory.')
        for name in inventory:
            names.setdefault(name.lower(),name)
    for name in local:
        names.setdefault(name.lower(),name)
    default=[] if cfg.get('import_inventory') else repos[:3]
    tracked=set(_repo_list(cfg.get('watch',[])))|set(_repo_list(cfg.get('brief',default)))
    _require(len(tracked)<=100 and tracked<=set(names.values()),'Check watch and brief in config.json against the catalog and the 100-repository limit.')
    _repo_list(cfg.get('ai_repositories',[]))
    orgs=cfg.get('github_orgs',[])
    _require(isinstance(orgs,list) and all(isinstance(s,str) and re.fullmatch('[a-zA-Z0-9-]+',s) for s in orgs))
    sessions=cfg.get('sessions',{})
    _require(isinstance(sessions,dict) and set(sessions)<={'signals','discover_files','providers'})
    _require(all(type(sessions.get(k,False)) is bool for k in ('signals','discover_files')))
    providers=sessions.get('providers',[])
    _require(isinstance(providers,list) and all(isinstance(s,str) and s in TOOLS for s in providers))
    features=cfg.get('features',{})
    _require(isinstance(features,dict))
    for name,words in features.items():
        _require(name.strip() and isinstance(words,list) and all(isinstance(s,str) for s in words))


def _validate(files):
    values={}
    for name,raw in files.items():
        _require(name!=MANIFEST and len(raw)<=_limit(name),'Unsupported file or size.')
        value=_parse(name,raw)
        try:
            if name=='board.json':
                validate_cards(value)
                _require(value['version']>=0)
            elif name=='inventory.json':
                _require(isinstance(value,dict))
                for repo,stamp in value.items():
                    _require(REPO.fullmatch(repo) and isinstance(stamp,str))
                    if stamp:
                        dt.datetime.fromisoformat(stamp.removesuffix('Z'))
                values[name]=value
            elif name=='local-repos.json':
                values[name]=_repo_list(value)
            elif name=='config.json':
                values[name]=value
            else:
                _require(isinstance(value,dict) and set(value)=={'time','status'})
                _require(type(value['time']) is int and value['time']>=0 and value['status'] in STATES.values())
        except (TypeError,ValueError,OverflowError):
            raise ValueError(f'Invalid data in {name}. Check the file against the Branchview schema.') from None
    try:
        _config(values.get('config.json',{}),values.get('inventory.json'),values.get('local-repos.json',[]))
    except ValueError as exc:
        raise ValueError(f'Invalid config.json. {exc}') from None
    return values


def _manifest(files):
    return dict(format='branchview',version=VERSION,files={k:hashlib.sha256(v).hexdigest() for k,v in files.items()})


def _limit(name):
    if name==MANIFEST:
        return 4*1024*1024
    if name in FILES:
        return 16*1024*1024
    _require(name.startswith('signals/') and SIGNAL.fullmatch(name[8:]),'Unexpected file in the backup.')
    return 1024


def _open_regular(path,limit):
    _require(stat.S_ISREG(path.lstat().st_mode),'Expected regular files only. Remove links and retry.')
    fd=os.open(path,os.O_RDONLY|getattr(os,'O_NOFOLLOW',0)|getattr(os,'O_NONBLOCK',0)|getattr(os,'O_BINARY',0))
    stream=os.fdopen(fd,'rb')
    try:
        info=os.fstat(fd)
        _require(stat.S_ISREG(info.st_mode) and info.st_size<=limit,'A file exceeds the backup limit or is not a regular file.')
    except BaseException:
        stream.close()
        raise
    return stream


def _sources(home):
    _require(not home.is_symlink() and (not home.exists() or home.is_dir()),'Choose a real Branchview home directory.')
    for name in FILES:
        path=home/name
        if path.is_symlink() or path.exists():
            yield name
    folder=home/'signals'
    _require(not folder.is_symlink(),'Remove the signals directory link before backing up.')
    if folder.exists():
        for path in folder.iterdir():
            if SIGNAL.fullmatch(path.name):
                yield 'signals/'+path.name


def _read_files(directory,names):
    try:
        files={}
        seen=set()
        size=0
        for name in names:
            _require(len(files)<MAX_FILES and name.lower() not in seen,'Too many files or duplicate signal names.')
            seen.add(name.lower())
            limit=min(_limit(name),MAX_BYTES-size)
            with _open_regular(Path(directory)/name,limit) as source:
                raw=source.read(limit+1)
            _require(len(raw)<=limit,'Backup data exceeds the size limit.')
            size+=len(raw)
            files[name]=raw
        return files
    except OSError:
        raise ValueError('Could not read Branchview data. Check the files and access permissions.') from None


def read_settings(directory,names):
    names=tuple(names)
    _require(set(names)<=set(FILES[1:]),'Choose only Branchview settings files.')
    files=_read_files(directory,names)
    return files,_validate(files)


def create_backup(home,destination):
    home,destination=Path(home),Path(destination)
    try:
        _require(not destination.is_symlink() and not destination.exists(),'Backup path already exists. Choose a new file name.')
        if destination.name.lower() in (*FILES,'storage.json','signals') and destination.parent.resolve()==home.resolve():
            raise ValueError('Choose a backup filename separate from the workspace data files.')
        if SIGNAL.fullmatch(destination.name) and destination.parent.resolve()==(home/'signals').resolve():
            raise ValueError('Choose a backup filename outside the signals directory.')
        files=_read_files(home,_sources(home))
        if not files:
            return 0
        _validate(files)
        with tempfile.TemporaryDirectory(dir=destination.parent,prefix='.branchview-') as tmp:
            staged=Path(tmp)/'backup.zip'
            with staged.open('xb') as stream:
                staged.chmod(0o600)
                with zipfile.ZipFile(stream,'w',compression=zipfile.ZIP_DEFLATED) as archive:
                    archive.writestr(MANIFEST,json.dumps(_manifest(files)))
                    for name,raw in files.items():
                        archive.writestr(name,raw)
                stream.flush()
                os.fsync(stream.fileno())
            os.link(staged,destination)
        return len(files)
    except FileExistsError:
        raise ValueError('Backup path already exists. Choose a new file name.') from None
    except OSError:
        raise ValueError('Could not create a private backup. Check source access and choose a writable local folder with hard-link support.') from None


def _load(path):
    try:
        with _open_regular(Path(path),MAX_ARCHIVE) as stream,zipfile.ZipFile(stream) as archive:
            entries=archive.infolist()
            _require(len(entries)<=MAX_FILES+1,'The backup is empty or exceeds the file limit.')
            seen=set()
            files={}
            total=0
            for entry in entries:
                name=entry.filename
                _require(name==entry.orig_filename and name.lower() not in seen,'Invalid or duplicate backup path.')
                seen.add(name.lower())
                _require(stat.S_IFMT(entry.external_attr>>16) in (0,stat.S_IFREG),'Backup contains a link or special file.')
                _require(entry.compress_type in (zipfile.ZIP_STORED,zipfile.ZIP_DEFLATED) and not entry.flag_bits&1,'Unsupported ZIP format.')
                _require(entry.file_size<=_limit(name),'A backup entry exceeds its size limit.')
                if name!=MANIFEST:
                    total+=entry.file_size
                    _require(total<=MAX_BYTES,'Backup data exceeds the size limit.')
                raw=archive.read(entry)
                _require(len(raw)==entry.file_size,'Incomplete backup data.')
                files[name]=raw
    except (OSError,zipfile.BadZipFile,NotImplementedError,RuntimeError,EOFError,zlib.error,UnicodeError):
        raise ValueError('Could not read this Branchview backup. Check the file and its integrity.') from None
    _require(MANIFEST in files,'Missing Branchview backup manifest.')
    manifest=_parse(MANIFEST,files.pop(MANIFEST))
    _require(files,'The backup contains no data files.')
    _require(isinstance(manifest,dict) and type(manifest.get('version')) is int and manifest['version']==VERSION,
             'Unsupported backup version. Use a compatible Branchview release.')
    _require(manifest==_manifest(files),'Backup contents do not match the manifest. Choose an intact backup.')
    _validate(files)
    return files


def verify_backup(archive):
    return len(_load(archive))


def _empty(path):
    _require(not path.is_symlink() and (not path.exists() or path.is_dir() and not any(path.iterdir())),
             'Choose a new or empty restore directory. Existing data will not be overwritten.')


def restore_backup(archive,new_home):
    target=Path(new_home)
    try:
        _empty(target)
        files=_load(archive)
        with tempfile.TemporaryDirectory(dir=target.parent,prefix='.branchview-') as tmp:
            staged=Path(tmp)/'home'
            staged.mkdir(mode=0o700)
            for name,raw in files.items():
                path=staged/name
                path.parent.mkdir(mode=0o700,exist_ok=True)
                with path.open('xb') as stream:
                    path.chmod(0o600)
                    stream.write(raw)
                    stream.flush()
                    os.fsync(stream.fileno())
            _empty(target)
            if os.name=='nt' and target.exists():
                target.rmdir()
                try:
                    staged.rename(target)
                except OSError:
                    target.mkdir(mode=0o700,exist_ok=True)
                    raise
            else:
                staged.rename(target)
        return len(files)
    except OSError:
        raise ValueError('Could not restore the backup. Choose a new folder under a writable local directory.') from None
