"""Generic passwords in the user's default macOS keychain. No shell or argv."""
import ctypes as c
import hashlib
import json
from pathlib import Path


class KeychainError(Exception):
    pass


class Keychain:
    def __init__(self, home, provider='bitbucket'):
        if provider not in ('bitbucket', 'github', 'oauth-gh', 'oauth-bb', 'chatgpt', 'claude'):
            raise ValueError('Unknown Keychain service')
        self.service = ('com.akhirai560.branchview.' + provider).encode()
        self.account = hashlib.sha256(str(Path(home).resolve()).encode()).hexdigest().encode()
        self.sec = c.CDLL('/System/Library/Frameworks/Security.framework/Security')
        self.cf = c.CDLL('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation')
        self.cf.CFRelease.argtypes = [c.c_void_p]
        self.cf.CFRelease.restype = None

    def _args(self):
        return (None, len(self.service), self.service, len(self.account), self.account)

    def _find(self):
        length, data, item = c.c_uint32(), c.c_void_p(), c.c_void_p()
        status = self.sec.SecKeychainFindGenericPassword(
            *self._args(), c.byref(length), c.byref(data), c.byref(item))
        if status == -25300:  # errSecItemNotFound
            return None, None
        if status:
            raise KeychainError()
        try:
            return item, c.string_at(data, length.value)
        finally:
            self.sec.SecKeychainItemFreeContent(None, data)

    def read(self):
        item, data = self._find()
        if not item:
            return {}
        try:
            return json.loads(data)
        finally:
            self.cf.CFRelease(item)

    def write(self, records):
        raw = json.dumps(records, separators=(',', ':')).encode()
        item, _ = self._find()
        if item:
            try:
                if records:
                    status = self.sec.SecKeychainItemModifyAttributesAndData(item, None, len(raw), raw)
                else:
                    status = self.sec.SecKeychainItemDelete(item)
            finally:
                self.cf.CFRelease(item)
        elif records:
            status = self.sec.SecKeychainAddGenericPassword(*self._args(), len(raw), raw, None)
        else:
            return
        if status:
            raise KeychainError()
