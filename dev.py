"""Run a separate loopback development workspace with automatic reload."""
from http.client import HTTPConnection, HTTPException
import json
import os
from pathlib import Path
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parent


def sources():
    return {f:f.stat().st_mtime_ns for f in ROOT.glob('*.py') if not f.name.startswith('test_')}


def sharing():
    # Never interrupt a phone session just to pick up a Python edit.
    conn = HTTPConnection('127.0.0.1',18765,timeout=2)
    try:
        conn.request('GET','/dev-version',headers={'X-Branchview':'1'})
        response = conn.getresponse()
        return response.status == 200 and bool(json.loads(response.read()).get('sharing'))
    except (OSError,HTTPException,ValueError):
        return False
    finally:
        conn.close()


def main():
    env = dict(os.environ, BV_DEV='1', BV_HOME=os.getenv('BV_DEV_HOME',str(Path.home()/'.branchview-dev')))
    print('Dashboard: http://127.0.0.1:18765/',flush=True)
    child = None
    try:
        while True:
            before = sources()
            child = subprocess.Popen([sys.executable,'-B',str(ROOT/'branchview.py'),'--no-browser'],env=env)
            while before == sources():
                if child.poll() is not None:
                    print('Server stopped. Edit a Python file to retry.',flush=True)
                    while before == sources():
                        time.sleep(.5)
                    break
                time.sleep(.5)
            time.sleep(.3)
            while child.poll() is None and sharing():
                time.sleep(1)
            if child.poll() is None:
                child.terminate()
            child.wait()
    except KeyboardInterrupt:
        pass
    finally:
        if child and child.poll() is None:
            child.terminate()
            child.wait()


if __name__ == '__main__':
    main()
