import datetime as dt
import json
import os
import unittest
from unittest.mock import patch
import branchview as bv

NOW=dt.datetime.now(dt.timezone.utc).isoformat()
CONFIG={'repositories':['gh:example/chat','bb:example/web']}


def fixture(url,headers,body=None):
    if '/events?' in url:
        return [dict(type='PushEvent',actor=dict(login='Lee'),id='500',created_at=NOW,
                     payload=dict(head='abcd1234',ref='refs/heads/chat-42'))]
    if '/pulls?' in url:
        return [dict(number=n,title=f'CHAT-42 render part {n}',updated_at=NOW,state='open',
                     user=dict(login='Dev'),body='internal text',head=dict(ref=f'chat-42-{n}',sha=str(n))) for n in range(1,10)]
    if '/pullrequests?' in url:
        return {'values':[dict(id=101,title='CHAT-42 web cards',updated_on=NOW,state='MERGED',
                               author=dict(display_name='Sam'),source=dict(branch=dict(name='chat-42')))]}
    if '/actions/' in url:
        return {'workflow_runs':[dict(id=1,run_number=2,updated_at=NOW,conclusion='success',
                                  head_branch='chat-42',actor=dict(login='Dev'))]}
    if '/pipelines/' in url:
        return {'values':[dict(build_number=3,created_on=NOW,creator=dict(display_name='Sam'),
                  target=dict(ref_name='chat-42'),state=dict(result=dict(name='FAILED')))]}
    if 'api.github.com' in url:
        return [dict(sha='abcd1234',commit=dict(committer=dict(date=NOW),message='Widget update'))]
    return {'values':[dict(hash='aabbccdd',date=NOW,message='Another change',author=dict(raw='Sam <private@example.org>'))]}


class TestSnapshot(unittest.TestCase):
    def setUp(self):
        ctx=patch.dict(os.environ,{},clear=True)
        ctx.start()
        self.addCleanup(ctx.stop)
        bv.infer.cache_clear()

    def snapshot(self):
        with patch.object(bv,'request',side_effect=fixture) as mocked:
            out=bv.snapshot(CONFIG)
            self.assertEqual(mocked.call_count,7)
            self.assertFalse(out['warnings'])
            return out

    def test_cross_repository_group(self):
        d=self.snapshot()
        prs=[e for e in d['events'] if e['kind']=='pr']
        self.assertEqual(len(prs),10)
        self.assertEqual(len(set(e['t'] for e in prs)),1)
        self.assertEqual(d['topics'][prs[0]['t']],'CHAT-42')
        self.assertEqual({e['status'] for e in d['events'] if e['kind']=='build'},{'Failed','Passed'})
        self.assertEqual([e['title'] for e in d['events'] if e['pushed']],['Widget update'])
        self.assertNotIn('private@example.org',json.dumps(d))

    def test_two_provider_formats(self):
        items=self.snapshot()['events']
        result=json.dumps({'groups':[dict(name='Test',why='Example',summary='Summary',ids=list(range(len(items))))]})
        for provider in ['openai','anthropic']:
            os.environ.update(BV_AI=provider,BV_AI_URL='https://gateway.example/api',BV_AI_KEY='test-key',BV_AI_MODEL='test-model')
            response={'choices':[{'message':{'content':result}}]} if provider=='openai' else {'content':[dict(type='text',text=result)]}
            with patch.object(bv,'request',return_value=response) as send:
                warnings=[]
                self.assertEqual(bv.group(items,{},warnings)[0]['name'],'Test')
                self.assertFalse(warnings)
                bv.group(items,{},warnings)
                self.assertEqual(send.call_count,1)
                body=json.dumps(send.call_args.args[2])
                for forbidden in ['internal text','test-key','Sam','Lee']:
                    self.assertNotIn(forbidden,body)

    def test_reject_partial_grouping(self):
        items=self.snapshot()['events']
        os.environ['BV_AI']='openai'
        with patch.object(bv,'infer',return_value=[dict(name='x',why='x',summary='x',ids=[0,0])]):
            warnings=[]
            groups=bv.group(items,{},warnings)
            self.assertTrue(warnings)
            self.assertEqual(sum(len(g['ids']) for g in groups),len(items))

    def test_pr_mode_cost(self):
        bv.CACHE.clear()
        config={'repositories':['gh:example/site'+str(i) for i in range(500)],'brief':[]}
        with patch.object(bv,'request',side_effect=fixture) as req:
            self.assertFalse(bv.snapshot(config)['events'])
            req.assert_not_called()
            selected=list(range(25))
            for _ in range(2):
                data=bv.cached_snapshot(config,selected,[],True)
            self.assertEqual(req.call_count,25)
            self.assertEqual({e['kind'] for e in data['events']},{'pr'})
            self.assertTrue(all('/pulls?' in c.args[0] for c in req.call_args_list))
            data=bv.cached_snapshot(config,selected)
            self.assertEqual(req.call_count,125)
            self.assertEqual({e['kind'] for e in data['events']},{'pr','push','build'})

    def test_avatar_private_by_default(self):
        os.environ.update(BV_AI='openai',BV_AI_URL='https://gateway.example/api',BV_AI_KEY='test-key',BV_AI_MODEL='test-model')
        with patch.object(bv,'request') as send:
            with self.assertRaises(PermissionError):
                bv.make_avatar({'prompt':'Blue shirt'})
            os.environ['BV_AVATAR_AI']='openai'
            for payload in ({'prompt':'more','name':'teammate'},{'prompt':'x'*241},{'prompt':'  '}):
                with self.assertRaises(ValueError):
                    bv.make_avatar(payload)
            send.assert_not_called()
            send.return_value={'choices':[{'message':{'content':json.dumps(dict(style=1,glasses=False,skin='url(bad)'))}}]}
            with self.assertRaises(ValueError):
                bv.make_avatar({'prompt':'blue shirt'})

    def test_avatar_no_repo_access(self):
        spec=dict(style=2,glasses=False,skin='#caa779',hair='#291005',shirt='#4580af',background='#eeeeee')
        for provider in ['openai','anthropic']:
            os.environ.update(BV_AVATAR_AI=provider,BV_AI_URL='https://gateway.example/api',BV_AI_KEY='test-key',BV_AI_MODEL='test-model')
            self.assertFalse(bv.catalog(CONFIG)['ai'])
            self.assertTrue(bv.catalog(CONFIG)['avatarAI'])
            result=json.dumps(dict(spec,extra='ignored'))
            response={'choices':[{'message':{'content':result}}]} if provider=='openai' else {'content':[dict(type='text',text=result)]}
            with patch.object(bv,'request',return_value=response) as send:
                self.assertEqual(bv.make_avatar(dict(prompt='blue shirt')),spec)
                self.assertEqual(send.call_count,1)
                url,headers,body=send.call_args.args
                self.assertEqual(url,os.environ['BV_AI_URL'])
                self.assertEqual(body['messages'][-1],{'role':'user','content':'blue shirt'})
                self.assertNotIn('example/chat',json.dumps(body))
                self.assertNotIn('test-key',json.dumps(body))

    def test_no_cleartext(self):
        with self.assertRaises(ValueError):
            bv.request('http://example.invalid',{})

    def test_local_keywords(self):
        items=[dict(kind='pr',r=0,title='Chat widget'),dict(kind='pr',r=1,title='Stream cards')]
        out=bv.local_groups(items,{'Interactive chat':['widget','stream cards']})
        self.assertEqual(len(out),1)


if __name__=='__main__':
    unittest.main()
