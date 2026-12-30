from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
    Ed25519PublicKey,
)


def _normalize_for_json(val: Any) -> Any:
    if isinstance(val, dict):
        return {k: _normalize_for_json(v) for k, v in val.items() if k != "signature"}
    if isinstance(val, list):
        return [_normalize_for_json(v) for v in val]
    if isinstance(val, float) and val.is_integer():
        return int(val)
    return val


def canonical_json_bytes(payload: dict[str, Any]) -> bytes:
    """Serialize payload deterministically for signing/verifying (without signature)."""
    body = _normalize_for_json(payload)
    return json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode(
        "utf-8"
    )


def load_or_ephemeral_private_key() -> Ed25519PrivateKey:
    """Load Ed25519 private key from BIAS_LENS_SIGNING_KEY_PATH or generate ephemeral."""
    key_path = os.environ.get("BIAS_LENS_SIGNING_KEY_PATH", "").strip()
    if key_path:
        pem_bytes = Path(key_path).read_bytes()
        loaded = serialization.load_pem_private_key(pem_bytes, password=None)
        if not isinstance(loaded, Ed25519PrivateKey):
            raise ValueError("Signing key must be an Ed25519 private key")
        return loaded
    return Ed25519PrivateKey.generate()


def public_key_hex(pub: Ed25519PublicKey) -> str:
    raw = pub.public_bytes(
        encoding=serialization.Encoding.Raw,
        format=serialization.PublicFormat.Raw,
    )
    return raw.hex()


def sign_receipt(
    receipt_body: dict[str, Any],
    private_key: Ed25519PrivateKey | None = None,
) -> dict[str, Any]:
    """Sign a receipt dictionary with Ed25519 and attach the signature block."""
    priv = private_key or load_or_ephemeral_private_key()
    pub = priv.public_key()
    msg = canonical_json_bytes(receipt_body)
    sig = priv.sign(msg)

    signed = dict(receipt_body)
    signed["signature"] = {
        "alg": "ed25519",
        "public_key": public_key_hex(pub),
        "value": sig.hex(),
    }
    return signed
