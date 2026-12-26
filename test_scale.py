import os
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

import branchview as bv
from test_branchview import NOW
from test_workspace import WorkspaceServer


class TestScale(WorkspaceServer):
    def test_large_catalog_is_bounded_paged_and_groups_cross_repository_work(self):
        specs=['gh:team/service-'+str(n) for n in range(500)]
        self.cfg.update(repositories=specs,brief=specs[:25],ai_repositories=specs[:25])
        os.environ.update(BV_AI_MODE='refresh',BV_AI='openai',BV_AI_URL='https://model.example/v1/chat/completions',
                          BV_AI_MODEL='example-model',BV_AI_KEY='local-dummy-key')
        def fixtures(url,headers,body=None):
            parsed=urlsplit(url)
            self.assertEqual(parsed.hostname,'api.github.com')
            self.assertIsNone(body)
            self.assertTrue(parsed.path.endswith('/pulls'))
            repo=int(parsed.path.split('/')[-2].split('-')[-1])
            self.assertLess(repo,25)
            page=int(parse_qs(parsed.query).get('page',[1])[0])
            self.assertIn(page,(1,2,3))
            return [dict(number=i,title=f'PRJ-{i} service {repo}',user=dict(login=f'Contributor-{repo}'),
                         state='open',updated_at=NOW,head=dict(ref=f'change-{i}',sha=f'{repo}-{i}'))
                    for i in range(1+(page-1)*50,1+page*50)]
        with patch.object(bv,'request',side_effect=fixtures) as fetch:
            meta=self.http('/catalog')
            query='/snapshot?prs=1&catalog='+meta['revision']+''.join('&r='+str(i) for i in range(25))
            data=self.http(query)
            self.assertEqual(len(data['repos']),500)
            self.assertEqual(len(data['events']),3750)
            self.assertEqual(len({e['ref'] for e in data['events']}),3750)
            self.assertEqual(len(data['topics']),150)
            self.assertEqual(data['groupMode'],'local')
            self.assertTrue(any('120' in x for x in data['warnings']))
            self.assertEqual(data['coverage']['gh'],dict(attempted=25,succeeded=25))
            self.assertEqual(self.http(query)['asOf'],data['asOf'])
            self.assertEqual(fetch.call_count,75)
            selected=[e['ref'] for e in data['events'] if e['t']==0]
            self.assertEqual(len(selected),25)
            preview=self.http('/ai/preview',{'refs':selected,'asOf':data['asOf']})
            self.assertEqual(len({r['repo'] for r in preview['records']}),25)
            self.assertNotIn('team/service',preview['body'])
            self.assertEqual(fetch.call_count,75)
