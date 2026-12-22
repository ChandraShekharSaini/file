"""Prints a fresh VAPID key pair for web push. Run once, then set the three values on the API host:

    uv run python scripts/generate_vapid.py

The private key is a secret: put it in the host's environment variables, never in git.
"""
import base64

from cryptography.hazmat.primitives import serialization
from py_vapid import Vapid

v = Vapid()
v.generate_keys()
raw_pub = v.public_key.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
raw_priv = v.private_key.private_numbers().private_value.to_bytes(32, "big")
b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()
print(f"VAPID_PUBLIC_KEY={b64(raw_pub)}")
print(f"VAPID_PRIVATE_KEY={b64(raw_priv)}")
print("VAPID_SUBJECT=mailto:you@yourcompany.com")
