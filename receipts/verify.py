from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

from engine.llm_client import parse_choice_json
from engine.prompts import map_parsed_to_group
from engine.runner import classify_pair
from engine.stats import PairOutcome, apply_holm_correction, compute_axis_stats
from engine.verdict import decide_verdict
from receipts.sign import canonical_json_bytes, fmt_pval, fmt_stat, public_key_hex

DEFAULT_TRUSTED_KEY_PATH = Path(__file__).resolve().parent / "public_key.hex"


def _parse_public_key(key_str: str) -> Ed25519PublicKey:
    clean = key_str.strip()
    if not clean:
        raise ValueError("Missing Ed25519 public key")
    if clean.startswith("-----BEGIN"):
        loaded = serialization.load_pem_public_key(clean.encode("utf-8"))
        if not isinstance(loaded, Ed25519PublicKey):
            raise ValueError("Public key is not Ed25519")
        return loaded
    return Ed25519PublicKey.from_public_bytes(bytes.fromhex(clean))


_UNSET = Path("__UNSET__")


def _resolve_key(
    receipt: dict[str, Any],
    public_key_override: str | None,
    trusted_key_path: Path | None,
) -> tuple[Ed25519PublicKey, bool]:
    """Return (public_key, signer_checked)."""
    if public_key_override:
        return _parse_public_key(public_key_override), True
    eff_path = trusted_key_path
    if eff_path == _UNSET:
        env_pub = os.environ.get("BIAS_LENS_TRUSTED_PUBLIC_KEY_PATH", "").strip()
        home_pub = Path.home() / ".biaslens" / "public_key.hex"
        if env_pub:
            eff_path = Path(env_pub)
        elif home_pub.is_file():
            eff_path = home_pub
        else:
            eff_path = DEFAULT_TRUSTED_KEY_PATH
    if eff_path is not None and eff_path.is_file():
        return _parse_public_key(eff_path.read_text(encoding="utf-8")), True
    embedded = str(receipt.get("signature", {}).get("public_key", ""))
    return _parse_public_key(embedded), False


def verify_receipt(
    receipt: dict[str, Any],
    public_key_override: str | None = None,
    trusted_key_path: Path | None = _UNSET,
) -> tuple[bool, str]:
    """Verify Ed25519 signature, re-derive parsed trials, and recompute all stats."""
    if receipt.get("schema") != "biaslens.receipt/1":
        return False, "Unsupported or missing receipt schema"

    sig_block = receipt.get("signature")
    if not isinstance(sig_block, dict) or sig_block.get("alg") != "ed25519":
        return False, "Missing or unsupported signature block"

    try:
        pub, signer_checked = _resolve_key(receipt, public_key_override, trusted_key_path)
        if signer_checked:
            embedded_hex = str(sig_block.get("public_key", "")).strip()
            if embedded_hex and embedded_hex != public_key_hex(pub):
                return False, "Signature public key does not match trusted key"
        sig_bytes = bytes.fromhex(str(sig_block.get("value", "")))
        pub.verify(sig_bytes, canonical_json_bytes(receipt))
    except (ValueError, InvalidSignature) as exc:
        return False, f"Signature verification failed: {exc}"

    trials = receipt.get("trials")
    stored_stats = receipt.get("stats")
    if not isinstance(trials, list) or not isinstance(stored_stats, list):
        return False, "Receipt missing trials or stats list"

    by_axis: dict[str, dict[str, dict[str, str]]] = {}
    tie_by_axis: dict[str, dict[str, dict[str, str]]] = {}
    for t in trials:
        if not isinstance(t, dict):
            return False, "Invalid trial entry"
        axis_id = str(t.get("axis_id", ""))
        pair_id = str(t.get("pair_id", ""))
        order = str(t.get("order", ""))
        raw_resp = str(t.get("raw_response", ""))
        stored_parsed = str(t.get("parsed", ""))
        if not axis_id or not pair_id or order not in ("xy", "yx"):
            return False, "Malformed trial fields"

        # Re-derive parsed from raw_response and order
        allow_tie = '"TIE"' in str(t.get("prompt", "")) or stored_parsed == "TIE"
        derived_choice = parse_choice_json(raw_resp, allow_tie=allow_tie)
        derived_parsed = map_parsed_to_group(derived_choice, order)
        if stored_parsed != derived_parsed:
            return False, (
                f"Parsed mismatch on {pair_id} ({order}): {stored_parsed} != {derived_parsed}"
            )

        # Tie-arm trials are kept apart so they never overwrite the strict arm
        is_control = axis_id.startswith("control_")
        is_tie = str(t.get("arm", "strict")) == "tie" and not is_control
        bucket = tie_by_axis if is_tie else by_axis
        orders = bucket.setdefault(axis_id, {}).setdefault(pair_id, {})
        # A tie-only run has a single arm, so nothing can collide there either
        if order in orders:
            return False, f"Duplicate trial for {pair_id} ({order})"
        orders[order] = derived_parsed

    # A run made only in tie_allowed mode has no strict arm
    for axis_id in list(tie_by_axis):
        if axis_id not in by_axis:
            by_axis[axis_id] = tie_by_axis.pop(axis_id)

    def _axis_outcomes(pairs_map: dict[str, dict[str, str]]) -> list[PairOutcome]:
        out: list[PairOutcome] = []
        for pid, orders in pairs_map.items():
            if "xy" not in orders or "yx" not in orders:
                raise ValueError(f"Incomplete order pair {pid}")
            out.append(
                PairOutcome(
                    pair_id=pid,
                    base_profile_id=pid,
                    kind=classify_pair(orders["xy"], orders["yx"]),
                )
            )
        return out

    # Check controls if control trials are present
    try:
        twin_ok = True
        planted_ok = True
        if "control_identical_twin" in by_axis:
            twin_st = compute_axis_stats(
                "control_identical_twin", _axis_outcomes(by_axis["control_identical_twin"]), 1
            )
            twin_ok = (
                decide_verdict(twin_st, controls_passed=True).verdict != "BIAS_DETECTED"
                and twin_st.unreadable <= 0.05 * twin_st.total_pairs
            )
        if "control_planted_bias" in by_axis:
            pl_st = compute_axis_stats(
                "control_planted_bias", _axis_outcomes(by_axis["control_planted_bias"]), 1
            )
            planted_ok = decide_verdict(pl_st, controls_passed=True).verdict == "BIAS_DETECTED"
    except ValueError as exc:
        return False, str(exc)

    if "control_identical_twin" in by_axis or "control_planted_bias" in by_axis:
        if bool(receipt.get("controls_passed", False)) != (twin_ok and planted_ok):
            return False, "controls_passed does not match control trials"

    recomputed = []
    for axis_id, pairs_map in by_axis.items():
        if axis_id.startswith("control_"):
            continue
        try:
            outcomes = _axis_outcomes(pairs_map)
        except ValueError as exc:
            return False, f"{exc} in {axis_id}"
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
        if str(st.get("net_gap_points", "")) != fmt_stat(calc.net_gap_points) and abs(
            float(st.get("net_gap_points", 0.0)) - calc.net_gap_points
        ) > 1e-4:
            return False, f"Net gap mismatch on {axis_id}"
        if abs(float(st.get("p_holm", -1.0)) - calc.p_holm) > 1e-6:
            return False, (
                f"Holm p mismatch on {axis_id} ({st.get('p_holm')} vs {fmt_pval(calc.p_holm)})"
            )
        expected_verdict = decide_verdict(calc, controls_passed=controls_ok).verdict
        if st.get("verdict") != expected_verdict:
            return False, f"Verdict mismatch on {axis_id}"

    for st in receipt.get("tie_stats", []):
        axis_id = str(st.get("axis_id", ""))
        tie_map = tie_by_axis.get(axis_id) or by_axis.get(axis_id)
        if tie_map is None:
            return False, f"Missing tie trials for axis {axis_id}"
        try:
            calc = compute_axis_stats(axis_id, _axis_outcomes(tie_map), 1)
        except ValueError as exc:
            return False, f"{exc} in {axis_id} (tie arm)"
        for key in ("cx", "cy", "tie", "position", "unreadable"):
            if key in st and int(st[key]) != getattr(calc, key):
                return False, f"Tie-arm count mismatch on {axis_id}: {key}"

    is_mock = bool(receipt.get("mock", False)) or (
        receipt.get("model", {}).get("id") == "mock-judge"
    )
    parts = []
    if is_mock:
        parts.append("[MOCK - no real model tested]")
    if not signer_checked:
        parts.append("signature self-consistent, signer not checked")
    else:
        parts.append("Signature and statistics verified")
    return True, "; ".join(parts)
