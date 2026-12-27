import json
import os
import tempfile
import unittest
from http.client import HTTPConnection
from pathlib import Path
from threading import Thread
from unittest.mock import patch
from urllib.parse import urlencode

import branchview as bv
import briefing
from workspace import validate_cards, with_local_names, local_names
from test_branchview import fixture


class WorkspaceServer(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home=Path(tmp.name)
        self.specs=['gh:example/site','bb:example/desktop']
        self.cfg={'repositories':self.specs,'brief':[self.specs[0]]}
        for ctx in (patch.dict(os.environ,{},clear=True),patch.object(bv,'HOME',self.home),
                    patch.object(bv,'EXTRA_REPOS',self.home/'repos.json'),
                    patch.object(bv,'config',self.cfg,create=True)):
            ctx.start()
            self.addCleanup(ctx.stop)
        bv.CACHE.clear()
        briefing.RESULTS.clear()
        bv.PAUSED.clear()
        bv.infer.cache_clear()
        self.server=bv.ThreadingHTTPServer(('127.0.0.1',0),bv.Handler)
        self.server.authority=bv.HOST
        self.thread=Thread(target=self.server.serve_forever,args=(0.02,),daemon=True)
        self.thread.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def http(self,path,data=None,status=200,headers=None):
        client=HTTPConnection(*self.server.server_address,timeout=5)
        base={'Host':self.server.authority,'X-Branchview':'1','Sec-Fetch-Site':'same-origin'}
        if path!='/catalog':
            base['X-Branchview-Host']=bv.HOST_INSTANCE
        client.request('GET' if data is None else 'POST',path,None if data is None else json.dumps(data),
                       headers={k:v for k,v in {**base,**(headers or {})}.items() if v is not None})
        response=client.getresponse()
        raw=response.read()
        client.close()
        self.assertEqual(response.status,status,(path,raw[:300]))
        if response.getheader('Content-Type')=='application/json':
            self.assertEqual(response.getheader('Cache-Control'),'no-store')
            return json.loads(raw)
        return raw

    def snapshot(self,tracked=(0,),hidden=(),revision=None,status=200):
        query=urlencode(dict(r=tracked,hide=hidden,catalog=revision or self.http('/catalog')['revision']),doseq=True)
        with patch.object(bv,'request',side_effect=fixture):
            return self.http('/snapshot?'+query,status=status)


class TestWorkspace(WorkspaceServer):
    def test_first_run_serves_assets_and_board_without_provider(self):
        with patch.object(bv,'request') as provider,patch.object(bv,'config',dict(repositories=[])):
            self.assertEqual(self.http('/board'),dict(tasks=[],version=0))
            self.assertEqual(self.http('/catalog')['repos'],[])
            self.assertEqual(self.snapshot([])['events'],[])
            self.assertIn(b'local.js',self.http('/'))
            for asset in bv.ASSETS:
                self.assertTrue(self.http('/'+asset))
            provider.assert_not_called()

    def test_catalog_revision_requires_reselect_after_reorder(self):
        old=self.http('/catalog')
        self.specs.reverse()
        with patch.object(bv,'request') as contact:
            self.http('/snapshot?r=0&catalog='+old['revision'],status=409)
            self.http('/snapshot?r=0',status=409)
            contact.assert_not_called()
        current=self.http('/catalog')
        self.assertNotEqual(current['revision'],old['revision'])
        self.assertEqual(self.snapshot([0])['repos'][0][1],'bb')

    def test_add_quiet_names_and_reject_bad_names(self):
        meta=self.http('/catalog')
        request=dict(revision=meta['revision'],repositories=['gh:example/.github','gh:EXAMPLE/SITE','bb:demo/view'])
        result=self.http('/repositories',request)
        self.assertEqual(result['scopes'],['brief','quiet','quiet','quiet'])
        self.assertEqual(local_names(bv.EXTRA_REPOS),['gh:example/.github','bb:demo/view'])
        self.assertEqual(self.http('/catalog'),result)
        self.http('/repositories',request,status=409)
        for name in ('gh:name/..','x:a/b','gh:a/b?t=a','gh:ab','gh:demo/a/b','gh:demo/site/'):
            self.http('/repositories',dict(revision=result['revision'],repositories=[name]),status=400)
        self.http('/repositories',dict(revision=result['revision'],repositories=['gh:x/y'],token='no'),status=400)
        self.assertEqual(self.http('/catalog'),result)
        self.assertEqual(self.cfg['repositories'],self.specs)

    def test_inventory_and_config_case_consistency(self):
        bv.import_catalog(self.cfg,{'gh:Example/Site':'2020','bb:EXAMPLE/DESKTOP':'2019'})
        self.assertEqual(len(self.specs),2)
        self.assertEqual(self.cfg['_recent'],[0,1])
        loaded=with_local_names({'repositories':[]},['gh:owner/ui'])
        self.assertEqual(bv.catalog(loaded)['scopes'],['quiet'])
        with self.assertRaises(ValueError):
            bv.catalog({'repositories':['gh:Owner/UI','gh:owner/ui']})

    def test_track_and_hide_and_pr_mode(self):
        self.cfg['pr_only']=True
        result=self.snapshot([0,1],[1])
        self.assertEqual(result['coverage'],{'gh':{'succeeded':1,'attempted':1}})
        self.assertTrue(all(e['kind']=='pr' and e['r']==0 for e in result['events']))
        self.assertTrue(result['prOnly'])

    def test_board_validation_and_conflicts(self):
        card=dict(id=3,title='Review',lane='To do',done=False,priority='High',due='2026-12-26',url='https://example.org/')
        self.assertEqual(self.http('/board',dict(version=0,tasks=[card])),dict(version=1))
        self.http('/board',dict(version=0,tasks=[]),status=409)
        self.http('/board',dict(version=1,tasks=[card,card]),status=400)
        for patch_data in (dict(done=1),dict(id=-1),dict(due='2026-02-30'),dict(lane='Done'),dict(token='no'),
                           dict(title='  '),dict(sourceUrl='https://example.org/'),dict(url='https://me:key@example.org'),
                           dict(sessionUrl='http://untrusted.invalid'),dict(priority='extreme')):
            self.http('/board',dict(version=1,tasks=[dict(card,**patch_data)]),status=400)
        self.assertEqual(self.http('/board')['tasks'],[card])
        self.assertEqual(validate_cards(dict(version=0,tasks=[{'id':1,'title':'old'}]))[0]['title'],'old')

    def test_checklists_roundtrip_and_limits(self):
        item=dict(text='Check mobile layout',done=False)
        group=dict(title='QA',items=[item,dict(text='Desktop',done=True)])
        card=dict(id=1,title='Launch',topic='Release',position=-3.5,archived=False,
                  listId='Prêt pour QA',labels=['Mobile','Urgent'],checklists=[group,dict(title='Rollout',items=[])])
        tasks=[card,dict(id=2,title='Legacy'),dict(id=3,title='Extra',parentId=1,labels=[],checklists=[])]
        self.assertEqual(self.http('/board',dict(version=0,tasks=tasks)),dict(version=1))
        for change in [dict(listId=' '),dict(listId='x'*65),dict(topic='x'*121),dict(topic=None),
                       dict(archived=1),dict(position=True),dict(position=float('nan')),dict(position=1e12+1),
                       dict(position=-float('inf')),dict(labels='mobile'),dict(labels=['x']*13),
                       dict(labels=['x'*41]),dict(labels=[1]),dict(checklists=None),
                       dict(checklists=[group]*21),dict(checklists=[dict(group,title='x'*121)]),
                       dict(checklists=[dict(group,unknown=True)]),dict(checklists=[dict(group,items=[item]*201)]),
                       dict(checklists=[dict(group,items=[item]*167)]*3)]:
            with self.subTest(field=next(iter(change))):
                self.http('/board',dict(version=1,tasks=[dict(card,**change)]),status=400)
        for bad in [None,'x',{},dict(item,done=1),dict(item,extra=True),dict(item,text='  '),dict(item,text='x'*501)]:
            broken=dict(card,checklists=[dict(group,items=[bad])])
            self.http('/board',dict(version=1,tasks=[broken]),status=400)
        self.assertEqual(self.http('/board')['tasks'],tasks)
        boundary=dict(card,topic='x'*120,position=1e12,archived=True,labels=['x'*40]*12,
                      checklists=[dict(group,items=[item]*200)]*2+[dict(group,items=[item]*100)])
        self.assertEqual(validate_cards(dict(version=0,tasks=[boundary])),[boundary])

    def test_subcards_roundtrip_and_invalid_hierarchies(self):
        top = dict(id=1,title='Feature')
        sub = dict(id=2,title='QA',parentId=1)
        self.http('/board',dict(version=0,tasks=[sub,top]))
        for parent in (True,1.0,'1',None,2,99):
            self.http('/board',dict(version=1,tasks=[top,dict(sub,parentId=parent)]),status=400)
        self.http('/board',dict(version=1,tasks=[dict(top,parentId=2),sub]),status=400)
        self.http('/board',dict(version=1,tasks=[top,sub,dict(id=3,title='Nested',parentId=2)]),status=400)
        self.assertEqual(self.http('/board')['tasks'],[sub,top])

    def test_phone_cannot_add_or_call_host_ai(self):
        self.server.authority='192.168.1.20:8766'
        self.server.token='paired'
        headers={'Cookie':'__Host-bv=paired'}
        self.assertFalse(self.http('/catalog',headers=headers)['canAdd'])
        with patch.object(bv,'request') as request:
            for path in ['/repositories','/ai/test','/ai/run','/ai/preview']:
                self.http(path,{},status=403,headers=headers)
            request.assert_not_called()
