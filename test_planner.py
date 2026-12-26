import json
import os
import tempfile
import unittest
import shutil
import ssl
import subprocess
from pathlib import Path
from unittest.mock import patch
from threading import Thread
from http.client import HTTPSConnection
from urllib.parse import urlencode

import branchview as bv
import session_hook as hook
from test_branchview import NOW, fixture


class TestPlanner(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home=Path(tmp.name)
        for ctx in [patch.dict(os.environ,{},clear=True),patch.object(bv,'HOME',self.home),
                    patch.object(bv,'config',{'repositories':[]},create=True)]:
            ctx.start()
            self.addCleanup(ctx.stop)
        bv.CACHE.clear()

    def test_inventory_and_limit(self):
        config={'repositories':[]}
        bv.import_catalog(config,{f'gh:example/site{i}':f'2026-01-{i%28+1:02}' for i in range(500)})
        config['watch']=['gh:example/site10']
        self.assertEqual(len(bv.catalog(config)['recent']),25)
        with patch.object(bv,'request',side_effect=fixture) as req:
            self.assertEqual(len(bv.snapshot(config)['repos']),500)
            self.assertEqual(req.call_count,4)
            with self.assertRaises(ValueError):
                bv.snapshot(config,list(range(26)))

    def test_quiet_github_assignment(self):
        config={'repositories':['gh:example/a','gh:example/b'],'brief':[],'github_orgs':['example']}
        os.environ['BV_GITHUB_LOGIN']='myself'
        def search(url,headers):
            return {'items':[dict(number=3,id=41,title='Check',updated_at=NOW,state='open',user=dict(login='Dev'),
                         repository_url='https://api.github.com/repos/example/b',pull_request={'html_url':'https://github.com/example/b/pull/3'})]}
        with patch.object(bv,'request',side_effect=search) as req:
            data=bv.snapshot(config)
            self.assertEqual(req.call_count,2)
            self.assertEqual(len(data['events']),1)
            self.assertEqual(data['events'][0]['reason'],'Review requested')
            self.assertEqual(data['events'][0]['r'],1)

            self.assertEqual(len(bv.cached_snapshot(config,[])['events']),1)
            self.assertEqual(bv.cached_snapshot(config,[],[1])['events'],[])
            self.assertEqual(len(bv.cached_snapshot(config,[])['events']),1)

    def test_hidden_repository_filtered_before_fetch_and_grouping(self):
        config={'repositories':['gh:example/chat']}
        with patch.object(bv,'request',side_effect=fixture) as req:
            data=bv.snapshot(config,[0],[0])
            req.assert_not_called()
            self.assertFalse(data['people'] or data['briefs'] or data['events'])

    def test_review_assignment(self):
        os.environ.update(BV_GITHUB_LOGIN='test',BV_BITBUCKET_UUID='{user}')
        x=fixture('/pulls?',{})[0]
        x['assignees']=[{'login':'TEST'}]
        self.assertEqual(bv.normalized('gh','a/b','pr',x)['reason'],'Assigned to you')
        y=fixture('/pullrequests?',{})['values'][0]
        y.update(state='OPEN',reviewers=[{'uuid':'{user}'}])
        self.assertEqual(bv.normalized('bb','a/b','pr',y)['reason'],'Review requested')
        y['participants']=[{'user':{'uuid':'{user}'},'approved':True}]
        self.assertFalse(bv.normalized('bb','a/b','pr',y)['reason'])

    def test_cache(self):
        with patch.object(bv,'request',side_effect=fixture) as req:
            for _ in range(2):
                bv.cached_snapshot({'repositories':['gh:example/chat']},[0])
            self.assertEqual(req.call_count,4)

    def test_signals_are_minimal(self):
        uid='aaaaffff-1111-2222-3333-000000000000'
        for event,state in [('UserPromptSubmit','Running'),('PermissionRequest','Needs approval'),('Stop','Turn finished')]:
            hook.record('codex',dict(session_id=uid,hook_event_name=event,prompt='private prompt'),self.home)
            self.assertFalse(hook.discover({},self.home))
            self.assertEqual(hook.discover({'signals':True},self.home)[0]['status'],state)
        self.assertNotIn('private prompt',next(self.home.rglob('*.json')).read_text())
        path=self.home/'projects'/'sample'
        path.mkdir(parents=True)
        (path/(uid+'.jsonl')).write_text('not valid json')
        os.environ['CLAUDE_CONFIG_DIR']=str(self.home)
        self.assertEqual(hook.discover({'discover_files':True},self.home)[0]['status'],'Recent')

    def test_board_conflict(self):
        data=dict(version=0,tasks=[dict(id=4,title='First')])
        self.assertEqual(bv.save_cards(data),1)
        self.assertIsNone(bv.save_cards(dict(version=0,tasks=[])))
        self.assertEqual(bv.board()['tasks'],data['tasks'])

    @unittest.skipUnless(shutil.which('openssl'),'TLS fixture requires openssl')
    def test_pairing_and_browser_data(self):
        cert,key=self.home/'test.pem',self.home/'test.key'
        subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-days','1',
                        '-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1',
                        '-keyout',str(key),'-out',str(cert)],capture_output=True,check=True)
        context=ssl.create_default_context(cafile=str(cert))
        make_server=bv.ThreadingHTTPServer
        with patch.object(bv,'ThreadingHTTPServer',side_effect=lambda addr,handler:make_server(('127.0.0.1',0),handler)), bv.phone('192.168.1.5',str(cert),str(key)) as server:
            server.pin='12345678'
            server.tries=5
            server.expiry=bv.time.monotonic()+60
            server.token='only-a-test'
            Thread(target=server.serve_forever,daemon=True).start()
            try:
                headers={'Host':server.authority,'X-Branchview':'1'}
                def req(method,path,body=None):
                    client=HTTPSConnection(*server.server_address,context=context,timeout=2)
                    client.request(method,path,body,headers=headers)
                    r=client.getresponse()
                    data=r.read()
                    client.close()
                    return r.status,r.getheader('Set-Cookie'),data
                self.assertEqual(req('GET','/board')[0],403)
                self.assertEqual(req('POST','/pair','pin=0')[0],403)
                code,cookie,_=req('POST','/pair',urlencode(dict(pin=server.pin)))
                self.assertEqual(code,303)
                self.assertIn('Secure',cookie)
                self.assertEqual(req('POST','/pair','pin=12345678')[0],403)
                headers['Cookie']=cookie.split(';')[0]
                self.assertIn(b'local.js',req('GET','/')[2])
                headers['X-Branchview-Host']=json.loads(req('GET','/catalog')[2])['host']
                for path in ['/local.js','/planner.js','/sessions','/catalog','/snapshot','/board']:
                    self.assertEqual(req('GET',path)[0],200)
                self.assertEqual(req('POST','/avatar','{}')[0],403)
                self.assertEqual(req('GET','/config.json')[0],404)
                self.assertEqual(req('POST','/board','{"tasks":[],"version":0}')[0],200)
                self.assertEqual(req('POST','/board','{"tasks":[],"version":0}')[0],409)
            finally:
                server.shutdown()
