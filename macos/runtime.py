"""Use macOS's CA file rather than the build machine's OpenSSL paths."""
import os

os.environ.setdefault("SSL_CERT_FILE", "/etc/ssl/cert.pem")
