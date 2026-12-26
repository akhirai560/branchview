import json
from pathlib import Path
import shlex
import sys


def config(provider):
    path=Path(__file__).resolve().with_name('session_hook.py')
    cmd=shlex.join([sys.executable,'-I','-S',str(path),provider])
    events=['UserPromptSubmit','PermissionRequest','PostToolUse','Stop','Interrupt','SessionEnd']
    if provider=='claude':
        events.append('StopFailure')
    return {'hooks':{e:[{'hooks':[{'type':'command','command':cmd,'timeout':2}]}] for e in events}}


if __name__=='__main__':
    if len(sys.argv)!=2 or sys.argv[1] not in ('claude','codex'):
        raise SystemExit('Usage: python3 hook_config.py claude   OR   python3 hook_config.py codex')
    print(json.dumps(config(sys.argv[1]),indent=2))
