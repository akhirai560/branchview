import json
from urllib.error import HTTPError
from unittest.mock import patch
import branchview as bv
from provider_connections import Connections
from setup_wizard import Wizard
from test_provider_connections import MemoryStore
from test_workspace import WorkspaceServer


class TestWizard(WorkspaceServer):
    def setUp(self):
        super().setUp()
        self.gh,self.bb=MemoryStore(),MemoryStore()
        ctx=patch.multiple(bv,GH_CONNECTIONS=Connections(self.gh,'gh'),
                           BB_CONNECTIONS=Connections(self.bb),WIZARD=Wizard())
        ctx.start()
        self.addCleanup(ctx.stop)
        self.github=dict(url='https://github.com/example',token='test-github')
        self.bitbucket=dict(url='https://bitbucket.org/team',email='user@example.org',token='test-bitbucket')

    def call(self,op,status=200,**data):
        return self.http('/setup',dict(op=op,**data),status,{'Origin':'http://'+bv.HOST})

    def verify(self,**providers):
        def request(url,headers):
            if 'github.com' in url:
                self.assertEqual(headers['Authorization'],'Bearer test-github')
                if url=='https://api.github.com/user':
                    return dict(login='different')
                self.assertIn('/orgs/example/repos?',url)
                return [dict(full_name='Example/Web'),dict(full_name='Example/Other')]
            self.assertTrue(headers['Authorization'].startswith('Basic '))
            return dict(values=[dict(full_name='team/mobile')])
        with patch.object(bv,'request',side_effect=request):
            return self.call('verify',providers=providers,revision=self.http('/catalog')['revision'])['key']

    def test_incremental_and_restart(self):
        for src,fields,name in [('bb',self.bitbucket,'team/mobile'),('gh',self.github,'example/web'),
                                ('gh',self.github,'example/other'),('gh',self.github,'example/web')]:
            key=self.verify(**{src:fields})
            result=self.call('save',key=key,names=[src+':'+name])
            self.assertNotIn('test-',json.dumps(result))
            self.assertNotIn('user@example',json.dumps(result))
            self.call('save',422,key=key,names=[src+':'+name])
        self.assertEqual(len(result['repos']),5)
        self.assertEqual(Connections(self.bb).tokens(),{'team/mobile':'test-bitbucket'})
        self.assertEqual(len(Connections(self.gh,'gh').tokens()),2)
        self.assertTrue(bv.feeds('bb','team/mobile')[0]['Authorization'].startswith('Basic '))
        self.assertNotIn('test-',bv.EXTRA_REPOS.read_text())

    def test_import_is_single_use_and_isolated(self):
        key=self.verify(bb=self.bitbucket,gh=self.github)
        names=['gh:example/web','bb:team/mobile']
        self.call('command',422,key=key,names=['gh:wrong/name'])
        command=self.call('command',key=key,names=names)['command']
        self.assertNotIn('test-',command)
        self.assertFalse(self.gh.saved or self.bb.saved)
        payload=dict(ticket=command.split('.')[-1])
        self.http('/setup/import',payload,403,{'Origin':'http://'+bv.HOST})
        self.assertTrue(self.http('/setup/import',payload)['done'])
        self.http('/setup/import',payload,422)
        self.assertEqual(self.call('status',key=key)['connected'],names)
        self.assertTrue(self.gh.saved and self.bb.saved)
        self.assertNotIn('providers',bv.WIZARD.pending[key])

    def test_expiry_cancellation_and_stale_commands(self):
        self.http('/setup',dict(op='verify'),403)
        key=self.verify(gh=self.github)
        self.call('cancel',key=key)
        self.call('status',422,key=key)
        key=self.verify(gh=self.github)
        bv.WIZARD.pending[key]['end']=0
        self.call('save',422,key=key,names=['gh:example/web'])
        key=self.verify(gh=self.github)
        bv.GH_CONNECTIONS.change('https://github.com/example/web',['example/web'],'replacement',True)
        self.call('save',422,key=key,names=['gh:example/web'])
        self.assertEqual(bv.GH_CONNECTIONS.tokens()['example/web'],'replacement')

    def test_roll_back_keychain_failure(self):
        key=self.verify(gh=self.github,bb=self.bitbucket)
        with patch.object(self.bb,'write',side_effect=OSError()):
            self.call('save',422,key=key,names=['gh:example/web','bb:team/mobile'])
        self.assertFalse(self.gh.saved or self.bb.saved or bv.EXTRA_REPOS.exists())

    def test_personal_profile(self):
        with patch.object(bv,'request',side_effect=[dict(login='Example'),[dict(full_name='example/web')]]) as read:
            result=self.call('verify',providers={'gh':self.github},revision=self.http('/catalog')['revision'])
        self.assertEqual(result['names'],['gh:example/web'])
        self.assertIn('/user/repos?affiliation=owner&',read.call_args.args[0])

    def test_profile_errors(self):
        for reply,expected in [([HTTPError('',401,'secret',{},None)],'rejected'),
                               ([dict(login='example'),[]],'No repositories'),
                               ([dict(login='example'),[dict(full_name='unrelated/web')]],'Could not load')]:
            with patch.object(bv,'request',side_effect=reply):
                result=self.call('verify',422,providers={'gh':self.github},revision=self.http('/catalog')['revision'])
                self.assertIn(expected,result['error'])
