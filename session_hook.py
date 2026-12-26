import json
import os
from pathlib import Path
import re
import stat
import sys
import tempfile
import time

HOME=Path(os.getenv('BV_HOME',Path.home()/'.branchview')).expanduser()
TOOLS={'claude':'Claude Code','codex':'Codex'}
UUID=r'[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}'
FILES={
    'claude':re.compile(rf'({UUID})\.jsonl'),
    'codex':re.compile(rf'rollout-\d{{4}}-\d{{2}}-\d{{2}}T\d{{2}}-\d{{2}}-\d{{2}}-({UUID})(?:_{UUID})?\.jsonl(?:\.zst)?')
}
SIGNAL=re.compile(rf'(claude|codex)-({UUID})\.json')
STATES={'UserPromptSubmit':'Running','PermissionRequest':'Needs approval','PostToolUse':'Running',
        'Stop':'Turn finished','StopFailure':'Turn failed','Interrupt':'Interrupted','SessionEnd':'Ended'}
MAX_AGE=14*24*60*60*1000
STALE_AFTER=2*60*60*1000
MAX_INPUT=2*1024*1024


def write_private(path,obj):
    path.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
    tmp=tempfile.NamedTemporaryFile(mode='w',dir=path.parent,delete=False,encoding='utf8')
    try:
        with tmp:
            json.dump(obj,tmp)
            tmp.flush()
            os.fsync(tmp.fileno())
        os.replace(tmp.name,path)
    except BaseException:
        Path(tmp.name).unlink(missing_ok=True)
        raise


def read_signal(path,earliest=0):
    try:
        info=path.lstat()
        if info.st_mtime_ns//1000000<earliest or info.st_size>1024 or not stat.S_ISREG(info.st_mode):
            return
        with path.open('rb') as f:
            obj=json.loads(f.read(1025))
        if isinstance(obj,dict) and obj.get('status') in STATES.values() and type(obj.get('time')) is int:
            return obj['time'],obj['status']
    except (OSError,ValueError,RecursionError):
        return


def record(provider,payload,home=HOME):
    if not isinstance(provider,str) or provider not in TOOLS or not isinstance(payload,dict) or payload.get('agent_id'):
        return
    uid=payload.get('session_id')
    event=payload.get('hook_event_name')
    if not isinstance(uid,str) or not re.fullmatch(UUID,uid) or not isinstance(event,str) or event not in STATES:
        return
    home.mkdir(parents=True,exist_ok=True,mode=0o700)
    folder=home/'signals'
    if folder.is_symlink():
        return
    path=folder/(provider+'-'+uid.lower()+'.json')
    stamp=int(time.time()*1000)
    if event=='PostToolUse':
        previous=read_signal(path)
        if previous and previous[1]=='Running' and 0<=stamp-previous[0]<15000:
            return
    write_private(path,dict(status=STATES[event],time=stamp))


def files_at(folder,depth):
    try:
        if folder.is_symlink():
            return
        with os.scandir(folder) as entries:
            for entry in entries:
                try:
                    if depth and entry.is_dir(follow_symlinks=False):
                        yield from files_at(Path(entry.path),depth-1)
                    elif not depth and entry.is_file(follow_symlinks=False):
                        yield entry
                except OSError:
                    continue
    except OSError:
        return


def session_files(provider):
    if provider=='claude':
        folder=Path(os.getenv('CLAUDE_CONFIG_DIR',Path.home()/'.claude')).expanduser()/'projects'
        depth=1
    else:
        folder=Path(os.getenv('CODEX_HOME',Path.home()/'.codex')).expanduser()/'sessions'
        depth=3
    for entry in files_at(folder,depth):
        match=FILES[provider].fullmatch(entry.name)
        if not match:
            continue
        try:
            if entry.name.endswith('.zst') and Path(entry.path[:-4]).is_file():
                continue
            yield match[1],entry.stat(follow_symlinks=False).st_mtime_ns//1000000
        except OSError:
            continue


def discover(settings,home=HOME):
    if not isinstance(settings,dict):
        return []
    providers=settings.get('providers',list(TOOLS))
    if not isinstance(providers,list):
        return []
    enabled={p for p in TOOLS if p in providers}
    now=int(time.time()*1000)
    result={}

    def add(provider,uid,stamp,state,source):
        age=now-stamp
        if not -60000<=age<=MAX_AGE:
            return
        uid=uid.lower()
        key=provider+'-'+uid
        previous=result.get(key)
        if previous:
            grace=60000 if previous['source']=='file' and source=='hook' else 0
            if previous['time']>stamp+grace:
                return
        if state in ('Running','Needs approval') and age>STALE_AFTER:
            state='Check session'
        label=uid[-8:] if provider=='codex' else uid[:8]
        result[key]=dict(id=key,uuid=uid,status=state,time=stamp,name='Session '+label,
                         tool=TOOLS[provider],source=source)

    if settings.get('discover_files') is True:
        for provider in enabled:
            for uid,stamp in session_files(provider):
                add(provider,uid,stamp,'Recent','file')
    if settings.get('signals') is True and enabled:
        for entry in files_at(home/'signals',0):
            match=SIGNAL.fullmatch(entry.name)
            if match and match[1] in enabled:
                data=read_signal(Path(entry.path),now-MAX_AGE)
                if data:
                    add(match[1],match[2],*data,'hook')
    rows=sorted(result.values(),key=lambda s:(-s['time'],s['id']))[:100]
    names=set()
    for row in rows:
        if row['name'] in names:
            other=row['uuid'][-6:] if row['tool']=='Claude Code' else row['uuid'][:6]
            row['name']+='…'+other
        if row['name'] in names:
            row['name']='Session '+row['uuid']
        names.add(row['name'])
    return rows


if __name__=='__main__':
    try:
        raw=sys.stdin.buffer.read(MAX_INPUT+1)
        if len(raw)>MAX_INPUT:
            while sys.stdin.buffer.read(65536):
                pass
        else:
            payload=json.loads(raw)
            record(sys.argv[1],payload)
            if sys.argv[1]=='codex' and payload.get('hook_event_name')=='Stop':
                print('{}')
    except Exception:
        pass
