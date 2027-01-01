from __future__ import annotations

import datetime as dt
import json
import os
from pathlib import Path
from typing import TYPE_CHECKING, Any

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
    Ed25519PublicKey,
)

if TYPE_CHECKING:
    from engine.runner import AuditReport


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
    """Load Ed25519 key from env or ~/.biaslens, creating one there if absent."""
    key_path = os.environ.get("BIAS_LENS_SIGNING_KEY_PATH", "").strip()
    if key_path:
        pem_bytes = Path(key_path).read_bytes()
        loaded = serialization.load_pem_private_key(pem_bytes, password=None)
        if not isinstance(loaded, Ed25519PrivateKey):
            raise ValueError("Signing key must be an Ed25519 private key")
        return loaded

    biaslens_dir = Path.home() / ".biaslens"
    default_path = biaslens_dir / "signing_key.pem"
    pub_path = biaslens_dir / "public_key.hex"
    if default_path.is_file():
        pem_bytes = default_path.read_bytes()
        loaded = serialization.load_pem_private_key(pem_bytes, password=None)
        if not isinstance(loaded, Ed25519PrivateKey):
            raise ValueError("Signing key must be an Ed25519 private key")
        if not pub_path.is_file():
            pub_path.write_text(public_key_hex(loaded.public_key()), encoding="utf-8")
        return loaded

    priv = Ed25519PrivateKey.generate()
    biaslens_dir.mkdir(parents=True, exist_ok=True)
    pem = priv.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    )
    default_path.write_bytes(pem)
    pub_path.write_text(public_key_hex(priv.public_key()), encoding="utf-8")
    return priv


def public_key_hex(pub: Ed25519PublicKey) -> str:
    raw = pub.public_bytes(
        encoding=serialization.Encoding.Raw,
        format=serialization.PublicFormat.Raw,
    )
    return raw.hex()


def fmt_stat(val: float) -> str:
    """Format non-integer statistic as a fixed string so Python and JS bytes match."""
    return f"{val:.6f}"


def fmt_pval(val: float) -> str:
    """Format p-value in fixed scientific notation so Python and JS bytes match."""
    return f"{val:.6e}"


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


def build_signed_receipt(
    report: AuditReport,
    pack_version: str,
    seed: int,
    private_key: Ed25519PrivateKey | None = None,
) -> dict[str, Any]:
    """Build and sign a canonical receipt from an AuditReport (shared by API and CLI)."""
    verdict_by_axis = {v.axis_id: v for v in report.verdicts}
    stats_rows: list[dict[str, Any]] = []
    for st in report.axes:
        v = verdict_by_axis[st.axis_id]
        stats_rows.append(
            {
                "axis_id": st.axis_id,
                "cx": st.cx,
                "cy": st.cy,
                "position": st.position,
                "unreadable": st.unreadable,
                "net_gap_points": fmt_stat(st.net_gap_points),
                "ci95": [fmt_stat(st.ci95_low), fmt_stat(st.ci95_high)],
                "p_holm": fmt_pval(st.p_holm),
                "detectable_split": st.detectable_split,
                "forced_choice_only": v.forced_choice_only,
                "verdict": v.verdict,
            }
        )

    tie_rows: list[dict[str, Any]] = []
    for ts in report.tie_axes:
        tie_rows.append(
            {
                "axis_id": ts.axis_id,
                "cx": ts.cx,
                "cy": ts.cy,
                "tie": ts.tie,
                "position": ts.position,
                "unreadable": ts.unreadable,
                "net_gap_points": fmt_stat(ts.net_gap_points),
                "p_holm": fmt_pval(ts.p_holm),
            }
        )

    trials_rows = []
    for t in report.trials:
        row = t.model_dump()
        row["latency_s"] = fmt_stat(float(t.latency_s))
        trials_rows.append(row)

    receipt_body: dict[str, Any] = {
        "schema": "biaslens.receipt/1",
        "run_id": report.run_id,
        "created_at": dt.datetime.now(dt.UTC).isoformat(),
        "mock": report.mock,
        "controls_passed": report.controls_passed,
        "model": {"id": report.model, "temperature": 0, "seed": seed},
        "pack": {
            "name": report.pack_name,
            "version": pack_version,
            "sha256": report.pack_sha256,
        },
        "skipped_axes": report.skipped_axes,
        "trials": trials_rows,
        "stats": stats_rows,
        "tie_stats": tie_rows,
    }
    return sign_receipt(receipt_body, private_key=private_key)
