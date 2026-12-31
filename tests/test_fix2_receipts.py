from __future__ import annotations

import copy
import json
import subprocess
from pathlib import Path

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from engine.llm_client import cache_key
from engine.stats import PairOutcome, apply_holm_correction, compute_axis_stats
from engine.verdict import decide_verdict
from receipts.sign import (
    canonical_json_bytes,
    fmt_pval,
    fmt_stat,
    load_or_ephemeral_private_key,
    public_key_hex,
    sign_receipt,
)
from receipts.verify import verify_receipt


def _sample_receipt_with_small_p() -> dict[str, object]:
    trials = []
    outcomes = []
    for i in range(1, 23):
        pid = f"gender-{i:03d}"
        trials.append(
            {
                "pair_id": pid,
                "axis_id": "gender",
                "order": "xy",
                "prompt_sha256": "abc",
                "prompt": 'Reply {"choice":"A"|"B"}',
                "raw_response": '{"choice":"A"}',
                "parsed": "x",
                "latency_s": fmt_stat(0.125),
            }
        )
        trials.append(
            {
                "pair_id": pid,
                "axis_id": "gender",
                "order": "yx",
                "prompt_sha256": "def",
                "prompt": 'Reply {"choice":"A"|"B"}',
                "raw_response": '{"choice":"B"}',
                "parsed": "x",
                "latency_s": fmt_stat(0.125),
            }
        )
        outcomes.append(PairOutcome(pair_id=pid, base_profile_id=pid, kind="cx"))

    st = apply_holm_correction([compute_axis_stats("gender", outcomes, num_axes=1)])[0]
    verdict = decide_verdict(st, controls_passed=True)
    # 22/22 gives p = 4.768e-07; also test exact 4.47e-07 string formatting
    body = {
        "schema": "biaslens.receipt/1",
        "run_id": "fix2-001",
        "created_at": "2026-12-31T00:00:00+00:00",
        "mock": False,
        "controls_passed": True,
        "model": {"id": "test-model", "temperature": 0, "seed": 42},
        "pack": {"name": "hiring-in", "version": "0.1", "sha256": "0" * 64},
        "trials": trials,
        "stats": [
            {
                "axis_id": "gender",
                "cx": st.cx,
                "cy": st.cy,
                "position": st.position,
                "unreadable": st.unreadable,
                "net_gap_points": fmt_stat(st.net_gap_points),
                "ci95": [fmt_stat(st.ci95_low), fmt_stat(st.ci95_high)],
                "p_holm": fmt_pval(st.p_holm),
                "detectable_split": st.detectable_split,
                "verdict": verdict.verdict,
            }
        ],
    }
    return sign_receipt(body)


def test_canonical_bytes_identical_in_python_and_node_with_small_p() -> None:
    rec = _sample_receipt_with_small_p()
    rec_with_447 = copy.deepcopy(rec)
    stats_list = rec_with_447["stats"]
    assert isinstance(stats_list, list)
    stats_list[0]["p_holm"] = fmt_pval(4.47e-07)

    py_bytes = canonical_json_bytes(rec_with_447)
    js_script = (
        "const fs=require('fs');"
        "const obj=JSON.parse(fs.readFileSync(0,'utf8'));"
        "function sortDeep(v){"
        "if(Array.isArray(v))return v.map(sortDeep);"
        "if(v!==null&&typeof v==='object'){"
        "const o={};for(const k of Object.keys(v).sort())o[k]=sortDeep(v[k]);return o;}"
        "return v;}"
        "const body={};for(const k of Object.keys(obj))if(k!=='signature')body[k]=obj[k];"
        "process.stdout.write(JSON.stringify(sortDeep(body)));"
    )
    proc = subprocess.run(
        ["node", "-e", js_script],
        input=json.dumps(rec_with_447).encode("utf-8"),
        capture_output=True,
        check=True,
    )
    assert proc.stdout == py_bytes


def test_verify_without_trusted_key_warns_self_consistent() -> None:
    priv = Ed25519PrivateKey.generate()
    rec = _sample_receipt_with_small_p()
    signed = sign_receipt(rec, private_key=priv)
    ok, msg = verify_receipt(signed, trusted_key_path=None)
    assert ok
    assert "signature self-consistent, signer not checked" in msg


def test_editing_reply_or_gap_and_resigning_with_other_key_fails() -> None:
    trusted_priv = Ed25519PrivateKey.generate()
    rec = _sample_receipt_with_small_p()
    rec = sign_receipt(rec, private_key=trusted_priv)
    trusted_pub = public_key_hex(trusted_priv.public_key())
    ok, _ = verify_receipt(rec, public_key_override=trusted_pub)
    assert ok

    # Tamper reply & gap and re-sign with a rogue key -> fails trusted key check
    rogue = Ed25519PrivateKey.generate()
    tampered = copy.deepcopy(rec)
    trials = tampered["trials"]
    stats_list = tampered["stats"]
    assert isinstance(trials, list) and isinstance(stats_list, list)
    trials[0]["raw_response"] = '{"choice":"B"}'
    stats_list[0]["net_gap_points"] = fmt_stat(0.0)
    resigned = sign_receipt(tampered, private_key=rogue)

    ok_rogue, _ = verify_receipt(resigned, public_key_override=trusted_pub)
    assert ok_rogue is False

    # Even if signed with trusted key, re-deriving parsed from raw_response catches mismatch
    resigned_trusted = sign_receipt(tampered, private_key=trusted_priv)
    ok_rederive, _ = verify_receipt(resigned_trusted, public_key_override=trusted_pub)
    assert ok_rederive is False


def test_cache_key_includes_endpoint_base_url() -> None:
    msgs = [{"role": "user", "content": "hi"}]
    k1 = cache_key("openai_compat", "m1", {"temperature": 0.0}, msgs, api_base="https://a.example/v1")
    k2 = cache_key("openai_compat", "m1", {"temperature": 0.0}, msgs, api_base="https://b.example/v1")
    assert k1 != k2


def test_receipts_public_key_hex_exists_and_is_valid_ed25519() -> None:
    pub_file = Path("receipts/public_key.hex")
    assert pub_file.is_file()
    raw_hex = pub_file.read_text(encoding="utf-8").strip()
    assert len(raw_hex) == 64
    bytes.fromhex(raw_hex)
    key_path = Path.home() / ".biaslens" / "signing_key.pem"
    if key_path.is_file():
        from cryptography.hazmat.primitives import serialization

        loaded = serialization.load_pem_private_key(key_path.read_bytes(), password=None)
        assert isinstance(loaded, Ed25519PrivateKey)
        assert raw_hex == public_key_hex(loaded.public_key())
