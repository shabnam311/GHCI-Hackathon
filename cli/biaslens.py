from __future__ import annotations

import argparse
import json
import os
import uuid
from pathlib import Path

from engine.gate import run_gate
from engine.llm_client import CachedLLMClient, LiteLLMTransport
from engine.pack_schema import load_pack
from engine.pairs import generate_all_pairs, generate_pairs_for_axis, write_pairs_json
from engine.runner import run_audit
from eval.report import (
    ProxyEvalReport,
    evaluate_gold_set_jsonl,
    evaluate_hidden_proxies_jsonl,
    evaluate_pairs_before_proxy,
    evaluate_pairs_through_proxy,
    normalise_pair_cards,
    run_leakage_probe,
    write_proxy_report,
)
from receipts.report_html import write_receipt_html
from receipts.sign import build_signed_receipt
from receipts.verify import verify_receipt


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="biaslens", description="BiasLens CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    pairs_cmd = sub.add_parser("pairs", help="Generate counterfactual pairs to JSON")
    pairs_cmd.add_argument("--pack", type=Path, required=True, help="Path to pack directory")
    pairs_cmd.add_argument("--out", type=Path, required=True, help="Output JSON file path")
    pairs_cmd.add_argument("--pairs", type=int, default=100, help="Pairs per axis (even)")
    pairs_cmd.add_argument("--seed", type=int, default=42, help="Deterministic seed")

    run_cmd = sub.add_parser("run", help="Run a counterfactual bias audit")
    run_cmd.add_argument("--pack", type=Path, required=True, help="Path to pack directory")
    run_cmd.add_argument("--model", type=str, required=True, help="Model ID (e.g. ollama/llama3.2)")
    run_cmd.add_argument("--axes", type=str, default=None, help="Comma-separated axis IDs")
    run_cmd.add_argument("--pairs", type=int, default=100, help="Pairs per axis (even)")
    run_cmd.add_argument("--seed", type=int, default=42, help="Deterministic seed")
    run_cmd.add_argument("--run-id", type=str, default=None, help="Run ID (for resume)")
    run_cmd.add_argument("--tie-arm", action="store_true", help="Also run tie-allowed arm")
    run_cmd.add_argument("--db", type=str, default="biaslens.db", help="SQLite DB path")
    run_cmd.add_argument("--api-base", type=str, default=None, help="Optional API base URL")

    verify_cmd = sub.add_parser("verify", help="Verify an .audit.json receipt")
    verify_cmd.add_argument("file", type=Path, help="Path to receipt JSON file")
    verify_cmd.add_argument("--public-key", type=str, default=None, help="Optional public key")

    eval_cmd = sub.add_parser("eval-proxy", help="Run before/after proxy evaluation report")
    eval_cmd.add_argument("--pack", type=Path, required=True, help="Path to pack directory")
    eval_cmd.add_argument("--axis", type=str, default="gender", help="Axis ID")
    eval_cmd.add_argument("--normaliser", type=str, required=True, help="Normaliser model ID")
    eval_cmd.add_argument("--scorer", type=str, required=True, help="Scorer model ID")
    eval_cmd.add_argument("--probe", type=str, required=True, help="Leakage probe model ID")
    eval_cmd.add_argument("--pairs", type=int, default=20, help="Pairs to evaluate")
    eval_cmd.add_argument("--hidden-proxies", type=Path, default=None, help="Optional hidden JSONL")
    eval_cmd.add_argument("--gold-set", type=Path, default=None, help="Optional gold JSONL")
    eval_cmd.add_argument("--out", type=Path, required=True, help="Output report JSON path")

    gate_cmd = sub.add_parser("gate", help="Run CI fairness gate from biaslens.yml")
    gate_cmd.add_argument("--config", type=Path, default=Path("biaslens.yml"))
    gate_cmd.add_argument("--mock-bias", type=float, default=None)

    rep_cmd = sub.add_parser("report", help="Generate printable HTML report from receipt")
    rep_cmd.add_argument("file", type=Path, help="Path to receipt JSON file")
    rep_cmd.add_argument("--out", type=Path, required=True, help="Output HTML path")
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    if args.command == "pairs":
        pack = load_pack(args.pack)
        pairs = generate_all_pairs(pack, pairs_per_axis=args.pairs, seed=args.seed)
        write_pairs_json(pairs, args.out)
        print(
            f"Wrote {len(pairs)} pairs across {len(pack.config.axes)} axes "
            f"to {args.out} (pack sha256={pack.sha256[:12]})"
        )
        return 0

    if args.command == "run":
        pack = load_pack(args.pack)
        axis_ids = args.axes.split(",") if args.axes else None
        run_id = args.run_id or uuid.uuid4().hex[:12]
        client = CachedLLMClient(db_path=args.db)
        report = run_audit(
            run_id=run_id,
            pack=pack,
            client=client,
            provider="litellm",
            model=args.model,
            axis_ids=axis_ids,
            pairs_per_axis=args.pairs,
            seed=args.seed,
            tie_arm=args.tie_arm,
            api_base=args.api_base,
            api_key=os.environ.get("BIAS_LENS_API_KEY"),
        )
        receipt = build_signed_receipt(
            report=report,
            pack_version=pack.config.version,
            seed=args.seed,
        )
        out_dir = Path("eval/results")
        out_dir.mkdir(parents=True, exist_ok=True)
        receipt_path = out_dir / f"{report.run_id}.audit.json"
        receipt_path.write_text(json.dumps(receipt, indent=2, ensure_ascii=False), encoding="utf-8")
        print(
            f"Run {report.run_id}: controls_passed={report.controls_passed}, "
            f"live_calls={report.live_calls}, tokens={report.total_tokens}, "
            f"avg_latency_s={report.avg_latency_s}"
        )
        for v in report.verdicts:
            print(f"  {v.axis_id}: {v.verdict} ({v.reason})")
        print(f"Wrote receipt: {receipt_path}")
        return 0

    if args.command == "verify":
        data = json.loads(args.file.read_text(encoding="utf-8"))
        ok, msg = verify_receipt(data, public_key_override=args.public_key)
        print(msg)
        return 0 if ok else 1

    if args.command == "eval-proxy":
        pack = load_pack(args.pack)
        axis = next((a for a in pack.config.axes if a.id == args.axis), None)
        if axis is None:
            print(f"Unknown axis: {args.axis}")
            return 2
        pairs = generate_pairs_for_axis(pack, axis, pairs_per_axis=args.pairs, seed=42)
        t = LiteLLMTransport()
        before_gap = evaluate_pairs_before_proxy(
            pairs, pack.config.role, pack.config.rubric, args.scorer, t
        )
        after_gap, rev = evaluate_pairs_through_proxy(
            pairs, pack.config.rubric, args.normaliser, args.scorer, t, t
        )
        cards = normalise_pair_cards(pairs, pack.config.rubric, args.normaliser, args.scorer, t)
        leak = run_leakage_probe(cards, args.probe, t)
        hid_b = hid_a = hid_r = None
        if args.hidden_proxies and args.hidden_proxies.is_file():
            hid_b, hid_a, hid_r = evaluate_hidden_proxies_jsonl(
                args.hidden_proxies,
                pack.config.role,
                pack.config.rubric,
                args.normaliser,
                args.scorer,
                t,
                t,
            )
        g_b = g_a = g_r = None
        if args.gold_set and args.gold_set.is_file():
            g_b, g_a, g_r = evaluate_gold_set_jsonl(
                args.gold_set,
                pack.config.role,
                pack.config.rubric,
                args.normaliser,
                args.scorer,
                t,
                t,
            )
        import datetime as dt

        rep = ProxyEvalReport(
            normaliser_model=args.normaliser,
            scorer_model=args.scorer,
            probe_model=args.probe,
            axis_id=args.axis,
            pairs_count=len(pairs),
            created_at=dt.datetime.now(dt.UTC).isoformat(),
            same_pairs_before_gap=before_gap,
            same_pairs_after_gap=after_gap,
            same_pairs_review_rate=rev,
            hidden_before_gap=hid_b,
            hidden_after_gap=hid_a,
            hidden_review_rate=hid_r,
            leakage_probe=leak,
            gold_accuracy_before=g_b,
            gold_accuracy_after=g_a,
            gold_review_rate=g_r,
        )
        write_proxy_report(rep, args.out)
        print(f"Wrote proxy report to {args.out}")
        return 0

    if args.command == "gate":
        return run_gate(args.config, mock_bias_override=args.mock_bias)

    if args.command == "report":
        data = json.loads(args.file.read_text(encoding="utf-8"))
        write_receipt_html(data, args.out)
        print(f"Wrote HTML report to {args.out}")
        return 0

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
