import os
import ssl
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from http.client import HTTPSConnection
import branchview as bv
import phone_access as pa


@unittest.skipUnless(sys.platform=='darwin','Mac iPhone setup')
class PhoneAccess(unittest.TestCase):
    def test_one_use_pairing_and_stop(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        home=Path(tmp.name)
        host=SimpleNamespace(cert=home/'wifi.pem',key=home/'wifi-key.pem')
        listen=bv.ThreadingHTTPServer
        def local(addr,handler):
            return listen(('127.0.0.1',0),handler)
        with patch.object(bv,'HOME',home),patch.object(pa,'network',return_value=('192.168.1.5','test.local')),patch.object(bv,'ThreadingHTTPServer',side_effect=local):
            control=lambda op:bv.phone_control(host,op)
            self.assertTrue(control('status')['needsSetup'])
            self.assertFalse(hasattr(host,'wifi'))
            pa.create(home,*pa.network())
            self.assertTrue(control('status')['personal'])
            self.assertEqual(os.stat(home/'iphone/key.pem').st_mode&0o777,0o600)
            share=home/'iphone/Share'
            self.assertEqual(os.listdir(share),['Branchview.cer'])
            context=ssl.create_default_context(cadata=(share/'Branchview.cer').read_bytes())
            status=control('start')
            self.addCleanup(bv.stop_phone,host)
            self.assertTrue(status['qr'].startswith('iVBOR'))
            self.assertEqual(status['url'],'https://192.168.1.5:8766/')
            self.assertRegex(status['pin'],r'^[0-9]{4}$')
            self.assertTrue(295 <= status['seconds'] <= 300)
            def pair():
                client=HTTPSConnection('192.168.1.5',8766,context=context,timeout=3)
                connect=client._create_connection
                client._create_connection=lambda addr,*args:connect(host.wifi.server_address,*args)
                client.request('POST','/pair','pin='+status['pin'])
                response=client.getresponse()
                response.read()
                client.close()
                return response.status
            correct=status['pin']
            status['pin']='0000' if correct!='0000' else '0001'
            for _ in range(5):
                self.assertEqual(pair(),403)
            status['pin']=correct
            self.assertEqual(pair(),403)
            status=control('renew')
            host.wifi.expiry=0
            self.assertEqual(pair(),403)
            with patch.object(bv.secrets,'randbelow',return_value=7):
                status=control('renew')
            self.assertEqual(status['pin'],'0007')
            self.assertEqual(pair(),303)
            self.assertEqual(pair(),403)
            self.assertEqual(control('status'),{'paired':True})
            self.assertTrue(control('stop')['stopped'])
            self.assertIsNone(host.wifi)

import test_workspace


class PhoneEndpoint(test_workspace.WorkspaceServer):
    def test_only_host_can_control_access(self):
        payload={'action':'status'}
        headers={'Origin':'http://'+bv.HOST}
        self.http('/phone',payload,status=403)
        with patch.object(bv,'phone_control',return_value={'needsSetup':True}) as control:
            self.assertTrue(self.http('/phone',payload,headers=headers)['needsSetup'])
            self.server.authority='192.168.1.2:8766'
            self.server.token='session'
            self.http('/phone',payload,status=403,headers={**headers,'Cookie':'__Host-bv=session'})
            self.assertEqual(control.call_count,1)

    def test_phone_session_survives_laptop_reload_and_refresh(self):
        with patch.object(bv,'config',{'repositories':[]}),patch.object(bv,'DEV',True):
            self.server.wifi=SimpleNamespace(paired=True,token='still-paired')
            for _ in range(2):
                self.http('/')
                self.http('/catalog')
                self.http('/snapshot')
                self.assertTrue(self.http('/dev-version')['sharing'])
            self.assertEqual(self.server.wifi.token,'still-paired')
            self.assertEqual(self.http('/board?version=0'),{'unchanged':True})
            self.server.authority='192.168.1.2:8766'
            self.server.token=self.server.wifi.token
            headers={'Cookie':'__Host-bv=still-paired'}
            self.assertEqual(self.http('/snapshot',headers=headers)['events'],[])
            self.assertEqual(self.http('/board',headers=headers)['version'],0)
