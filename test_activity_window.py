import datetime as dt
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs,urlsplit
import branchview as bv
from test_branchview import fixture,NOW,CONFIG


class ActivityWindow(unittest.TestCase):
    def setUp(self):
        self.now=int(dt.datetime.fromisoformat(NOW).timestamp()*1000)
        self.window=(self.now-3600000,0)
        for cache in [bv.CACHE,bv.PHONE_CACHE,bv.PAUSED]:
            cache.clear()
            self.addCleanup(cache.clear)

    def test_shared_feed_reads_keep_phone_metadata_separate(self):
        with patch.object(bv,'request',side_effect=fixture) as request:
            laptop=bv.cached_snapshot(CONFIG,[0,1],window=self.window)
            self.assertEqual(request.call_count,7)
            phone=bv.cached_snapshot(CONFIG,[0,1],local=False,window=self.window)
            self.assertEqual(request.call_count,7)
            self.assertTrue(phone['cached'])
            self.assertEqual(phone['events'],laptop['events'])
            self.assertNotIn('oauth',phone['connections'])
            self.assertEqual(phone['eligible'],[])
            bv.cached_snapshot(CONFIG,[1],window=self.window)
            self.assertEqual(request.call_count,7)
            bv.cached_snapshot(CONFIG,[1],window=(self.now-7200000,0))
            self.assertEqual(request.call_count,10)
            urls=[c.args[0] for c in request.call_args_list]
            self.assertTrue(any('/commits?' in url and 'since=' in url for url in urls))
            self.assertTrue(any('updated_on' in parse_qs(urlsplit(url).query).get('q',[''])[0] for url in urls))

    def test_github_stops_at_older_pr_and_excludes_upper_bound(self):
        recent=fixture('/pulls?',{})[0]
        old=dict(recent,number=2,updated_at='2020-01-01T00:00:00Z')
        batch=[recent]+[old]*49
        with patch.object(bv,'request',return_value=batch) as calls:
            rows,issues,_=bv.read_repo((0,'gh:team/app',True,self.window))
            self.assertEqual((len(rows),issues,calls.call_count),(1,[],1))
            rows,_,_=bv.read_repo((0,'gh:team/app',True,(self.window[0],self.now)))
            self.assertEqual(len(rows),0)

    def test_rejects_invalid_range(self):
        for query in [{'since':['1']},{'since':[str(self.now)],'until':[str(self.now-1)]}]:
            with self.assertRaises(ValueError):
                bv.activity_window(query)
