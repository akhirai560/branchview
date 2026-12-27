import json
import os
from pathlib import Path
import tempfile

HOME=Path(os.getenv('BV_HOME',Path.home()/'.branchview')).expanduser()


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
