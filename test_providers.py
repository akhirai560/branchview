import os
import unittest
from io import BytesIO
from unittest.mock import patch
from urllib.error import HTTPError

import branchview as bv
from test_branchview import NOW, fixture


class TestProviders(unittest.TestCase):
    def setUp(self):
        for ctx in (patch.dict(os.environ,{},clear=True),patch.dict(bv.PAUSED,{},clear=True)):
            ctx.start()
            self.addCleanup(ctx.stop)

    def test_skips_malformed_rows_and_reports_incomplete_feed(self):
        batch=[{'invalid':True}]+fixture('/pulls?',{})
        with patch.object(bv,'request',return_value=batch):
            records,warnings,progress=bv.read_repo((0,'gh:example/chat',True))
        self.assertEqual(len(records),9)
        self.assertEqual(progress,dict(provider='gh',attempted=1,succeeded=0))
        self.assertEqual(len(warnings),1)
        self.assertIn('malformed',warnings[0])

    def test_inactive_drafts_stay_out_of_open_reviews(self):
        os.environ.update(BV_GITHUB_LOGIN='dev',BV_BITBUCKET_UUID='{user}')
        row=fixture('/pulls?',{})[0]
        row.update(state='closed',draft=True,head=None,assignees=[dict(login='dev')])
        pr=bv.normalized('gh','example/chat','pr',row)
        self.assertEqual((pr['status'],pr['reason'],pr['branch']),('Closed','',''))
        row=fixture('/pullrequests?',{})['values'][0]
        row.update(draft=True,source=None,reviewers=[dict(uuid='{user}')])
        pr=bv.normalized('bb','example/web','pr',row)
        self.assertEqual((pr['status'],pr['reason'],pr['branch']),('Merged','',''))

    def test_bitbucket_rebuilds_get_distinct_ids(self):
        row=fixture('/pipelines/',{})['values'][0]
        row['target']['commit']={'hash':'repeat'}
        other=dict(row,build_number=4,state=dict(name='IN_PROGRESS'))
        first=bv.normalized('bb','example/web','build',row)
        second=bv.normalized('bb','example/web','build',other)
        self.assertNotEqual(first['ref'],second['ref'])
        self.assertEqual(second['status'],'Running')
        self.assertEqual(second['url'],'https://bitbucket.org/example/web/pipelines/results/4')

    def test_bitbucket_pagination_uses_cursor(self):
        page=fixture('/pullrequests?',{})
        link='https://api.bitbucket.org/2.0/repositories/example/web/pullrequests?cursor=abc'
        more={'values':[dict(page['values'][0],id=102)]}
        with patch.object(bv,'request',side_effect=[dict(page,next=link),more]) as send:
            records,warnings,progress=bv.read_repo((0,'bb:example/web',True))
        self.assertEqual((len(records),warnings),(2,[]))
        self.assertEqual(send.call_args.args[0],link)
        self.assertEqual(progress,dict(provider='bb',attempted=1,succeeded=1))

    def test_incorrect_bitbucket_destination_is_not_requested(self):
        os.environ.update(BV_BITBUCKET_EMAIL='dev@example.org',BV_BITBUCKET_TOKEN='fixture')
        for target in ['https://example.org/2.0/repositories/example/web/pullrequests',
                       'https://api.bitbucket.org/2.0/repositories/example/other/pullrequests']:
            with patch.object(bv,'request',return_value={'next':target,'values':[]}) as send:
                records,warnings,progress=bv.read_repo((0,'bb:example/web',True))
            self.assertEqual(send.call_count,1)
            self.assertEqual((records,progress['succeeded']),({},0))
            self.assertEqual(len(warnings),1)
            self.assertNotIn(target,warnings[0])

    def test_pause_respects_both_github_limits_and_allows_bitbucket(self):
        headers={'Retry-After':'100','X-RateLimit-Remaining':'0','X-RateLimit-Reset':'1200'}
        problem=HTTPError('https://api.github.com',403,'limit',headers,BytesIO(b'private detail'))
        with patch.object(bv.time,'monotonic',return_value=0) as clock,patch.object(bv.time,'time',return_value=1000):
            with patch.object(bv,'request',side_effect=problem) as send:
                _,warnings,progress=bv.read_repo((0,'gh:example/chat',False))
                self.assertEqual(progress,dict(provider='gh',attempted=4,succeeded=0))
                self.assertEqual(len(warnings),1)
                self.assertIn('Rate limit',warnings[0])
                self.assertNotIn('private detail',warnings[0])
                clock.return_value=199
                bv.read_repo((1,'gh:example/api',True))
                self.assertEqual(send.call_count,1)
            with patch.object(bv,'request',side_effect=fixture) as send:
                self.assertEqual(bv.read_repo((2,'bb:example/web',True))[2]['succeeded'],1)
                clock.return_value=201
                self.assertEqual(bv.read_repo((1,'gh:example/api',False))[2]['succeeded'],4)
                self.assertEqual(send.call_count,5)

    def test_isolated_permission_failure_does_not_pause_provider(self):
        def partial(url,headers):
            if '/actions/' in url:
                raise HTTPError(url,403,'denied',{},BytesIO(b'private detail'))
            return fixture(url,headers)
        with patch.object(bv,'request',side_effect=partial):
            records,warnings,progress=bv.read_repo((0,'gh:example/chat',False))
        self.assertTrue(records)
        self.assertEqual(progress,dict(provider='gh',attempted=4,succeeded=3))
        self.assertEqual(len(warnings),1)
        self.assertIn('read permissions',warnings[0])
        self.assertNotIn('private detail',warnings[0])
        self.assertFalse(bv.PAUSED)

    def test_hidden_organisations_skip_search(self):
        config=dict(repositories=['gh:example/chat','bb:example/other'],github_orgs=['example'])
        os.environ['BV_GITHUB_LOGIN']='test'
        with patch.object(bv,'request') as send:
            self.assertEqual(bv.requested(config,[],{0}),{})
            send.assert_not_called()

    def test_search_respects_catalog_and_skips_bad_rows(self):
        os.environ['BV_GITHUB_LOGIN']='dev'
        config=dict(repositories=['gh:example/chat','gh:example/other'],github_orgs=['example'])
        good=dict(number=1,title='Review',updated_at=NOW,state='open',
                  repository_url='https://api.github.com/repos/example/chat',
                  pull_request={'html_url':'https://github.com/example/chat/pull/1'})
        response=dict(items=[{},good,dict(good,repository_url='https://api.github.com/repos/example/other')])
        warnings=[]
        with patch.object(bv,'request',return_value=response):
            found=bv.requested(config,warnings,{1})
        self.assertEqual(len(found),1)
        self.assertEqual(next(iter(found.values()))['reason'],'Review requested')
        self.assertTrue(warnings)

    def test_public_personal_inventory_uses_no_token(self):
        os.environ['BV_GITHUB_TOKEN']='fixture'
        rows=[dict(full_name='Example/public',pushed_at=NOW),dict(full_name='Other/peer'),
              dict(full_name='Example/private',private=True)]
        with patch.object(bv,'request',return_value=rows) as send:
            self.assertEqual(bv.inventory('gh-user:example'),{'gh:Example/public':NOW})
            url,headers=send.call_args.args
            self.assertEqual(headers,{})
            self.assertIn('/users/example/repos?type=owner',url)

    def test_owner_inventory_requires_token_and_excludes_organisations(self):
        rows=[dict(full_name='Example/private',private=True,pushed_at=NOW,owner=dict(type='User')),
              dict(full_name='Company/other',owner=dict(type='Organization'))]
        with patch.object(bv,'request',return_value=rows) as send:
            with self.assertRaises(ValueError):
                bv.inventory('gh-me')
            send.assert_not_called()
            os.environ['BV_GITHUB_TOKEN']='fixture'
            self.assertEqual(bv.inventory('gh-me'),{'gh:Example/private':NOW})
            url,headers=send.call_args.args
            self.assertEqual(headers,{'Authorization':'Bearer fixture'})
            self.assertIn('/user/repos?affiliation=owner',url)

    def test_workspace_inventory_uses_opaque_pages_and_stops_loops(self):
        link='https://api.bitbucket.org/2.0/repositories/devs?cursor=q2'
        first=dict(values=[dict(full_name='devs/project',updated_on=NOW)],next=link)
        second=dict(values=[dict(full_name='devs/client',updated_on=NOW)])
        with patch.object(bv,'request',side_effect=[first,second]) as send:
            self.assertEqual(bv.inventory('bb:devs'),{'bb:devs/project':NOW,'bb:devs/client':NOW})
            self.assertEqual(send.call_args.args[0],link)
        with patch.object(bv,'request',return_value=first) as send:
            with self.assertRaises(bv.FeedError):
                bv.inventory('bb:devs')
            self.assertEqual(send.call_count,2)

    def test_provider_errors_never_echo_payload(self):
        for code in (401,403,429):
            bv.PAUSED.clear()
            error=HTTPError('https://api.github.com',code,'private reason',{},BytesIO(b'rate limit private detail'))
            with patch.object(bv,'request',side_effect=error) as send:
                _,warnings,report=bv.read_repo((0,'gh:example/chat',False))
                self.assertEqual(send.call_count,1)
                self.assertEqual(report['succeeded'],0)
                self.assertEqual(len(warnings),1)
                self.assertNotIn('private',warnings[0])

    def test_partial_bitbucket_configuration_never_falls_back_to_public_reads(self):
        os.environ['BV_BITBUCKET_TOKEN']='fixture'
        with patch.object(bv,'request') as send:
            _,warnings,progress=bv.read_repo((0,'bb:example/chat',False))
            self.assertEqual(progress['succeeded'],0)
            self.assertIn('BV_BITBUCKET_EMAIL',warnings[0])
            send.assert_not_called()

    def test_author_fallback_does_not_expose_raw_emails(self):
        row=fixture('/commits',{})['values'][0]
        row['author']={'raw':'private@example.net'}
        self.assertEqual(bv.normalized('bb','example/web','push',row)['actor'],'Unknown')
        row=fixture('https://api.github.com/repos/example/chat/commits',{})[0]
        row['commit']['author']={'name':'private@example.net'}
        self.assertEqual(bv.normalized('gh','example/chat','push',row)['actor'],'Unknown')
