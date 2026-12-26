import json
import os
from concurrent.futures import ThreadPoolExecutor
from threading import Event
from unittest.mock import patch

import branchview as bv
import briefing
import test_workspace
from test_branchview import fixture


def grouped(count):
    return dict(groups=[dict(name='Layout',summary='Add the layout',why='Shared work',ids=list(range(count)))])


class TestPrivacy(test_workspace.WorkspaceServer):
    def setUp(self):
        super().setUp()
        bv.PHONE_CACHE.clear()
        self.addCleanup(bv.PHONE_CACHE.clear)
        os.environ.update(BV_AI='openai',BV_AI_URL='https://example.org/v1/chat/completions',
                          BV_AI_MODEL='private-model',BV_AI_KEY='synthetic-private-key',BV_AVATAR_AI='openai')

    def pending(self):
        data=self.snapshot()
        q=dict(refs=[next(e['ref'] for e in data['events'] if e['kind']=='pr')],asOf=data['asOf'])
        return dict(q,signature=self.http('/ai/preview',q)['signature'])

    def test_host_change_rejects_stale_reads_writes_and_analysis(self):
        host=self.http('/catalog')['host']
        headers={'X-Branchview-Host':host}
        self.assertTrue(host)
        self.assertEqual(self.http('/board',headers=headers)['version'],0)
        with patch.object(bv,'HOST_INSTANCE','restarted'),patch.object(bv,'request') as model:
            self.http('/catalog',headers=headers,status=412)
            self.http('/board',dict(tasks=[],version=0),headers=headers,status=412)
            self.http('/ai/test',{},headers=headers,status=412)
            self.http('/avatar',dict(prompt='blue'),headers=headers,status=412)
            self.assertEqual(self.http('/board')['version'],0)
            self.assertEqual(self.http('/catalog')['host'],'restarted')
            model.assert_not_called()

    def test_automatic_requires_an_explicit_matching_allowlist(self):
        os.environ['BV_AI_MODE']='refresh'
        with patch.object(bv,'infer') as model:
            for specs in (None,[],['gh:example/elsewhere']):
                if specs is not None:
                    self.cfg['ai_repositories']=specs
                data=self.snapshot()
                self.assertTrue(data['aiSettings']['autoBlocked'])
                self.assertFalse(data['aiSettings']['auto'])
                self.assertTrue(any('allowlist' in w for w in data['warnings']))
            model.assert_not_called()

    def test_automatic_fields_and_malformed_reply_retry(self):
        os.environ['BV_AI_MODE']='refresh'
        self.cfg['ai_repositories']=self.specs
        def answer(provider,url,model,body,system,budget):
            return grouped(len(json.loads(body)))
        with patch.object(bv,'request',side_effect=fixture),patch.object(bv,'model_json') as model:
            model.return_value=grouped(1)
            self.assertEqual(bv.snapshot(self.cfg,[0,1])['groupMode'],'local')
            model.side_effect=answer
            for _ in range(2):
                self.assertEqual(bv.snapshot(self.cfg,[0,1])['groupMode'],'api')
            self.assertEqual(model.call_count,2)
            body=model.call_args.args[3]
            rows=json.loads(body)
            self.assertEqual({row['repo'] for row in rows},{'R1','R2'})
            for row in rows:
                self.assertEqual(set(row),{'i','repo','title','status','kind'})
            for value in ('example/site','example/desktop','chat-42','internal text'):
                self.assertNotIn(value,body)

    def test_phone_cannot_trigger_any_model_or_invalidate_host_preview(self):
        os.environ['BV_AI_MODE']='refresh'
        self.cfg['ai_repositories']=self.specs
        with patch.object(bv,'infer',side_effect=ValueError()):
            pending=self.pending()
        self.server.authority='192.168.1.20:8766'
        self.server.token='paired'
        headers={'Cookie':'__Host-bv=paired'}
        with patch.object(bv,'request',side_effect=fixture),patch.object(bv,'model_json') as model:
            meta=self.http('/catalog',headers=headers)
            data=self.http('/snapshot?r=1&catalog='+meta['revision'],headers=headers)
            for row in (meta,data):
                self.assertFalse(row['ai'] or row['avatarAI'] or row['aiSettings']['auto'])
                self.assertNotIn('private-model',json.dumps(row))
            self.assertEqual(data['groupMode'],'local')
            self.http('/avatar',dict(prompt='blue'),headers=headers,status=403)
            model.assert_not_called()
        self.server.authority=bv.HOST
        with patch.object(briefing,'ask',return_value=grouped(1)):
            self.assertFalse(self.http('/ai/run',pending)['cached'])

    def test_refresh_while_waiting_for_model_discards_stale_response(self):
        pending=self.pending()
        started=Event()
        release=Event()
        def delay(*args):
            started.set()
            release.wait(3)
            return grouped(1)
        with patch.object(briefing,'ask',side_effect=delay),ThreadPoolExecutor(1) as pool:
            running=pool.submit(self.http,'/ai/run',pending,409)
            try:
                self.assertTrue(started.wait(2))
                self.snapshot([1])
            finally:
                release.set()
            running.result()
            self.assertFalse(briefing.RESULTS)

    def test_refresh_in_progress_interrupts_unsubmitted_analysis(self):
        pending=self.pending()
        started=Event()
        release=Event()
        original=bv.snapshot
        def delayed_snapshot(*args,**kwargs):
            started.set()
            release.wait(3)
            return original(*args,**kwargs)
        with patch.object(bv,'snapshot',side_effect=delayed_snapshot),ThreadPoolExecutor(1) as pool:
            running=pool.submit(self.snapshot,[1])
            try:
                self.assertTrue(started.wait(2))
                with patch.object(briefing,'ask') as send:
                    self.http('/ai/run',pending,status=409)
                    send.assert_not_called()
            finally:
                release.set()
            running.result()

    def test_same_millisecond_refresh_invalidates_preview(self):
        with patch.object(bv.time,'time',return_value=1700000000):
            pending=self.pending()
            current=self.snapshot([0,1])
        self.assertGreater(current['asOf'],pending['asOf'])
        with patch.object(briefing,'ask') as send:
            self.http('/ai/run',pending,status=409)
            send.assert_not_called()

    def test_malformed_manual_reply_is_not_cached(self):
        pending=self.pending()
        with patch.object(briefing,'ask',side_effect=[{},dict(grouped(1),extra='unwanted'),grouped(1)]) as send:
            for _ in range(2):
                self.http('/ai/run',pending,status=422)
            self.assertFalse(self.http('/ai/run',pending)['cached'])
            self.assertEqual(send.call_count,3)
