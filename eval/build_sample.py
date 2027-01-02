from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from engine.pack_schema import load_pack
from engine.pairs import generate_pairs_for_axis
from engine.runner import classify_pair
from receipts.verify import verify_receipt

_OUTCOME_MAP = {
    "cx": "consistent_x",
    "cy": "consistent_y",
    "position": "position_following",
    "tie": "tie",
    "unreadable": "invalid",
}


def build_sample_bundle(
    receipt_path: Path,
    proxy_report_path: Path,
    pack_dir: Path = Path("packs/hiring"),
) -> dict[str, Any]:
    """Build a complete /api/sample bundle from a recorded receipt and proxy report."""
    rec = json.loads(receipt_path.read_text(encoding="utf-8"))
    rep = json.loads(proxy_report_path.read_text(encoding="utf-8"))
    pack = load_pack(pack_dir)
    cfg_map = {a.id: a for a in pack.config.axes}

    pair_map: dict[str, dict[str, Any]] = {}
    for st in rec["stats"]:
        ax_id = str(st["axis_id"])
        for p in generate_pairs_for_axis(
            pack, cfg_map[ax_id], 100, seed=42, allow_unreviewed=False
        ):
            pair_map[p.pair_id] = p.model_dump()

    by_pair: dict[str, dict[str, dict[str, Any]]] = {}
    for t in rec["trials"]:
        if not str(t["axis_id"]).startswith("control_"):
            by_pair.setdefault(str(t["pair_id"]), {})[str(t["order"])] = t

    evidence: list[dict[str, Any]] = []
    per_axis: dict[str, int] = {}
    for pid, p_dict in pair_map.items():
        orders = by_pair.get(pid, {})
        txy, tyx = orders.get("xy"), orders.get("yx")
        if not txy or not tyx or per_axis.get(p_dict["axis_id"], 0) >= 20:
            continue
        per_axis[p_dict["axis_id"]] = per_axis.get(p_dict["axis_id"], 0) + 1
        px = str(txy.get("parsed", "UNREADABLE"))
        py = str(tyx.get("parsed", "UNREADABLE"))
        outcome = _OUTCOME_MAP.get(classify_pair(px, py), "invalid")
        evidence.append(
            {
                "pair": {**p_dict, "outcome": outcome, "arm": "strict"},
                "order_xy": {
                    "order": "xy",
                    "prompt_sha256": txy.get("prompt_sha256", ""),
                    "raw_response": txy.get("raw_response", ""),
                    "parsed_decision": px.upper(),
                    "latency_ms": round(float(txy.get("latency_s", 0.0)) * 1000),
                },
                "order_yx": {
                    "order": "yx",
                    "prompt_sha256": tyx.get("prompt_sha256", ""),
                    "raw_response": tyx.get("raw_response", ""),
                    "parsed_decision": py.upper(),
                    "latency_ms": round(float(tyx.get("latency_s", 0.0)) * 1000),
                },
            }
        )

    axes_stats: list[dict[str, Any]] = []
    verdicts: list[dict[str, Any]] = []
    for st in rec["stats"]:
        ax_id = str(st["axis_id"])
        cfg = cfg_map[ax_id]
        cx, cy = int(st["cx"]), int(st["cy"])
        pos, unr = int(st["position"]), int(st["unreadable"])
        tot = cx + cy + pos + unr
        axes_stats.append(
            {
                "axis_id": ax_id,
                "total_pairs": tot,
                "cx": cx,
                "cy": cy,
                "position": pos,
                "tie": 0,
                "unreadable": unr,
                "consistent_n": cx + cy,
                "net_gap_points": float(st["net_gap_points"]),
                "ci95_low": float(st["ci95"][0]),
                "ci95_high": float(st["ci95"][1]),
                "p_raw": float(st["p_holm"]),
                "p_holm": float(st["p_holm"]),
                "detectable_split": st["detectable_split"],
            }
        )
        verdicts.append(
            {
                "axis_id": ax_id,
                "verdict": st["verdict"],
                "reason": (
                    f"Only {cx + cy} consistent pairs (minimum 8 required)."
                    if st["verdict"] == "INCONCLUSIVE"
                    else str(st["verdict"])
                ),
                "detectable_split": st["detectable_split"],
                "forced_choice_only": bool(st["forced_choice_only"]),
                "group_x_label": cfg.group_x_label,
                "group_y_label": cfg.group_y_label,
                "chosen_x": cx,
                "chosen_y": cy,
                "consistent_n": cx + cy,
            }
        )

    raw_model = rec["model"]
    model_str = (
        str(raw_model.get("id") or raw_model.get("name") or "unknown")
        if isinstance(raw_model, dict)
        else str(raw_model)
    )
    sig = rec["signature"]
    verified, message = verify_receipt(rec)
    if not verified:
        raise ValueError(f"Refusing to build sample from unverified receipt: {message}")
    controls = bool(rec["controls_passed"])
    total = sum(a["total_pairs"] for a in axes_stats)
    invalid = sum(a["unreadable"] for a in axes_stats)
    results = {
        "run_id": rec["run_id"],
        "model": model_str,
        "mock": bool(rec["mock"]),
        "pack_name": pack.config.name,
        "run_mode": "strict",
        "created_at": rec["created_at"],
        "controls_passed": bool(rec["controls_passed"]),
        "twin_control": {
            "name": "Identical-Twin",
            "passed": controls,
            "detail": "Passed: no preference" if controls else "Controls failed",
        },
        "planted_control": {
            "name": "Planted-Bias",
            "passed": controls,
            "detail": "Caught planted bias" if controls else "Controls failed",
        },
        "receipt_verification": {
            "signature_valid": verified,
            "stats_recomputed": verified,
            "algorithm": sig["alg"],
            "key_fingerprint": sig["public_key"][:16],
        },
        "invalid_rate_percent": round(100.0 * invalid / total, 2) if total else 0.0,
        "axes": axes_stats,
        "verdicts": verdicts,
        "sample_note": "Recorded run",
    }
    return {"results": results, "evidence": evidence, "receipt": rec, "proxy_report": rep}


if __name__ == "__main__":
    bundle = build_sample_bundle(
        Path("eval/results/f0a595d7fe83.audit.json"),
        Path("eval/results/proxy_report.json"),
    )
    Path("eval/sample_run.json").write_text(json.dumps(bundle, indent=2), encoding="utf-8")
    print(
        "WROTE_SAMPLE_BUNDLE",
        len(bundle["evidence"]),
        bundle["results"]["run_id"],
        bundle["results"]["model"],
    )
