"""Local iPhone pairing helpers. Never send pairing material to a QR service."""
import ipaddress
import os
from pathlib import Path
import re
import secrets
import subprocess
import tempfile


def run(*args, data=b''):
    return subprocess.run(args, input=data, capture_output=True, check=True, timeout=10).stdout


def network():
    # Only offer a private address on an active physical interface.
    route = run('/sbin/route', '-n', 'get', 'default').decode()
    interface = re.search(r'interface:\s+(en[0-9]+)\s', route)
    if not interface:
        raise ValueError('Connect your Mac to a private Wi-Fi network and try again.')
    address = run('/usr/sbin/ipconfig', 'getifaddr', interface[1]).decode().strip()
    ip = ipaddress.IPv4Address(address)
    if not any(ip in ipaddress.ip_network(n) for n in ('10.0.0.0/8','172.16.0.0/12','192.168.0.0/16')):
        raise ValueError('Use a private Wi-Fi network.')
    name = run('/usr/sbin/scutil', '--get', 'LocalHostName').decode().strip()
    if not re.fullmatch('[a-zA-Z0-9-]{1,63}', name):
        raise ValueError('Check the local hostname in Mac Sharing settings.')
    return str(ip), name + '.local'


def qr(url):
    script = """ObjC.import('CoreImage')
    ObjC.import('AppKit')
    function run(args) {
      const f=$.CIFilter.filterWithName('CIQRCodeGenerator')
      f.setValueForKey($(args[0]).dataUsingEncoding($.NSUTF8StringEncoding),'inputMessage')
      const rep=$.NSBitmapImageRep.alloc.initWithCIImage(f.outputImage)
      return ObjC.unwrap(rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG,$.NSDictionary.dictionary).base64EncodedStringWithOptions(0))
    }"""
    return run('/usr/bin/osascript','-l','JavaScript','-e',script,url).decode().strip()


def create(home, address, name):
    """Issue one server certificate. The issuer key stays in memory only."""
    home.mkdir(mode=0o700, parents=True, exist_ok=True)
    openssl = '/usr/bin/openssl'
    with tempfile.TemporaryDirectory(dir=home) as temp:
        folder = Path(temp)
        dest = folder/'iphone'
        dest.mkdir(mode=0o700)
        config = folder/'config'
        config.write_text(f"""[req]
distinguished_name=dn
[dn]
[root]
basicConstraints=critical,CA:TRUE,pathlen:0
keyUsage=critical,keyCertSign,cRLSign
subjectKeyIdentifier=hash
[server]
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=IP:{address},DNS:{name}
subjectKeyIdentifier=hash
authorityKeyIdentifier=keyid
""")
        issuer = run(openssl,'genrsa','2048')
        ca = folder/'issuer.pem'
        run(openssl,'req','-new','-x509','-key','/dev/stdin','-config',config,'-extensions','root',
            '-sha256','-days','366','-subj','/CN=Branchview '+secrets.token_hex(4),'-out',ca,data=issuer)
        run(openssl,'req','-new','-newkey','rsa:2048','-nodes','-config',config,
            '-subj','/CN='+name,'-keyout',dest/'key.pem','-out',folder/'req')
        os.chmod(dest/'key.pem',0o600)
        run(openssl,'x509','-req','-in',folder/'req','-CA',ca,'-CAkey','/dev/stdin',
            '-set_serial','0x'+secrets.token_hex(16),'-days','365','-sha256','-extfile',config,
            '-extensions','server','-out',dest/'cert.pem',data=issuer)
        (dest/'Share').mkdir()
        run(openssl,'x509','-in',ca,'-outform','DER','-out',dest/'Share'/'Branchview.cer')
        (dest/'network').write_text(address+' '+name)
        dest.rename(home/'iphone')


def prepare(home, cert, key, action):
    address, name = network()
    folder = home/'iphone'
    public = folder/'Share'/'Branchview.cer'
    if not (cert.exists() or key.exists()):
        if not folder.exists():
            if action != 'prepare':
                return {'needsSetup':True}
            create(home,address,name)
        old_ip, old_name = (folder/'network').read_text().split()
        if address != old_ip and name != old_name:
            raise ValueError('Your Mac name and address changed. Restore the Mac name or use a new approved certificate.')
        hostname = address if address == old_ip else name
        cert,key = folder/'cert.pem',folder/'key.pem'
        if action in ('prepare','reveal'):
            run('/usr/bin/open','-R',public)
        if action != 'start':
            return {'personal':True}
    else:
        hostname = address
        if action != 'start':
            return {'personal':False}
    run('/usr/bin/openssl','x509','-in',cert,'-checkend','0','-noout')
    return address,hostname,cert,key
