from __future__ import annotations

from typing import Any

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

from engine.runner import classify_pair
from engine.stats import PairOutcome, apply_holm_correction, compute_axis_stats
from engine.verdict import decide_verdict
from receipts.sign import canonical_json_bytes


def _load_public_key(receipt: dict[str, Any], override_key: str | None = None) -> Ed25519PublicKey:
    key_str = (override_key or receipt.get("signature", {}).get("public_key", "")).strip()
    if not key_str:
        raise ValueError("Missing Ed25519 public key")
    if key_str.startswith("-----BEGIN"):
        loaded = serialization.load_pem_public_key(key_str.encode("utf-8"))
        if not isinstance(loaded, Ed25519PublicKey):
            raise ValueError("Public key is not Ed25519")
        return loaded
    return Ed25519PublicKey.from_public_bytes(bytes.fromhex(key_str))


def verify_receipt(
    receipt: dict[str, Any],
    public_key_override: str | None = None,
) -> tuple[bool, str]:
    """Verify Ed25519 signature AND recompute statistics from trials."""
    if receipt.get("schema") != "biaslens.receipt/1":
        return False, "Unsupported or missing receipt schema"

    sig_block = receipt.get("signature")
    if not isinstance(sig_block, dict) or sig_block.get("alg") != "ed25519":
        return False, "Missing or unsupported signature block"

    try:
        pub = _load_public_key(receipt, public_key_override)
        sig_bytes = bytes.fromhex(str(sig_block.get("value", "")))
        pub.verify(sig_bytes, canonical_json_bytes(receipt))
    except (ValueError, InvalidSignature) as exc:
        return False, f"Signature verification failed: {exc}"

    trials = receipt.get("trials")
    stored_stats = receipt.get("stats")
    if not isinstance(trials, list) or not isinstance(stored_stats, list):
        return False, "Receipt missing trials or stats list"

    by_axis: dict[str, dict[str, dict[str, str]]] = {}
    for t in trials:
        if not isinstance(t, dict):
            return False, "Invalid trial entry"
        axis_id = str(t.get("axis_id", ""))
        pair_id = str(t.get("pair_id", ""))
        order = str(t.get("order", ""))
        parsed = str(t.get("parsed", ""))
        if not axis_id or not pair_id or order not in ("xy", "yx"):
            return False, "Malformed trial fields"
        by_axis.setdefault(axis_id, {}).setdefault(pair_id, {})[order] = parsed

    recomputed = []
    for axis_id, pairs_map in by_axis.items():
        if axis_id.startswith("control_"):
            continue
        outcomes: list[PairOutcome] = []
        for pair_id, orders in pairs_map.items():
            if "xy" not in orders or "yx" not in orders:
                return False, f"Incomplete order pair {pair_id} in {axis_id}"
            kind = classify_pair(orders["xy"], orders["yx"])
            outcomes.append(
                PairOutcome(
                    pair_id=pair_id,
                    base_profile_id=pair_id,
                    kind=kind,
                )
            )
        recomputed.append(compute_axis_stats(axis_id, outcomes, len(stored_stats) or 1))

    recomputed = apply_holm_correction(recomputed)
    recomputed_by_id = {s.axis_id: s for s in recomputed}
    controls_ok = bool(receipt.get("controls_passed", False))

    for st in stored_stats:
        axis_id = str(st.get("axis_id", ""))
        calc = recomputed_by_id.get(axis_id)
        if calc is None:
            return False, f"Missing trials for axis {axis_id}"
        if int(st.get("cx", -1)) != calc.cx or int(st.get("cy", -1)) != calc.cy:
            return False, f"Count mismatch on {axis_id}: expected cx={calc.cx}, cy={calc.cy}"
        if abs(float(st.get("p_holm", -1.0)) - calc.p_holm) > 1e-6:
            return False, f"Holm p mismatch on {axis_id}"
        expected_verdict = decide_verdict(calc, controls_passed=controls_ok).verdict
        if st.get("verdict") != expected_verdict:
            return False, f"Verdict mismatch on {axis_id}"

    is_mock = bool(receipt.get("mock", False)) or (
        receipt.get("model", {}).get("id") == "mock-judge"
    )
    prefix = "[MOCK - no real model tested] " if is_mock else ""
    return True, f"{prefix}Signature and statistics verified"
