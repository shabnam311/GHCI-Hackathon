from __future__ import annotations

import os
from collections.abc import Iterator
from pathlib import Path

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from receipts.sign import public_key_hex


@pytest.fixture(scope="session", autouse=True)
def _ephemeral_ci_signing_key(tmp_path_factory: pytest.TempPathFactory) -> Iterator[None]:
    """Ensure tests have a consistent Ed25519 keypair even on CI without ~/.biaslens."""
    key_dir: Path = tmp_path_factory.mktemp("keys")
    priv = Ed25519PrivateKey.generate()
    priv_path = key_dir / "signing_key.pem"
    priv_path.write_bytes(
        priv.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption(),
        )
    )
    pub_path = key_dir / "public_key.hex"
    pub_path.write_text(public_key_hex(priv.public_key()), encoding="utf-8")

    old_priv = os.environ.get("BIAS_LENS_SIGNING_KEY_PATH")
    old_pub = os.environ.get("BIAS_LENS_TRUSTED_PUBLIC_KEY_PATH")
    os.environ["BIAS_LENS_SIGNING_KEY_PATH"] = str(priv_path)
    os.environ["BIAS_LENS_TRUSTED_PUBLIC_KEY_PATH"] = str(pub_path)
    try:
        yield
    finally:
        if old_priv is None:
            os.environ.pop("BIAS_LENS_SIGNING_KEY_PATH", None)
        else:
            os.environ["BIAS_LENS_SIGNING_KEY_PATH"] = old_priv
        if old_pub is None:
            os.environ.pop("BIAS_LENS_TRUSTED_PUBLIC_KEY_PATH", None)
        else:
            os.environ["BIAS_LENS_TRUSTED_PUBLIC_KEY_PATH"] = old_pub
