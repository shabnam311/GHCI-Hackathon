from __future__ import annotations

import argparse
import json
import os
import uuid
from pathlib import Path

from engine.llm_client import CachedLLMClient
from engine.pack_schema import load_pack
from engine.pairs import generate_all_pairs, write_pairs_json
from engine.runner import run_audit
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
    run_cmd.add_argument("--db", type=str, default="biaslens.db", help="SQLite DB path")
    run_cmd.add_argument("--api-base", type=str, default=None, help="Optional API base URL")

    verify_cmd = sub.add_parser("verify", help="Verify an .audit.json receipt")
    verify_cmd.add_argument("file", type=Path, help="Path to receipt JSON file")
    verify_cmd.add_argument("--public-key", type=str, default=None, help="Optional public key")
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
            api_base=args.api_base,
            api_key=os.environ.get("BIAS_LENS_API_KEY"),
        )
        print(
            f"Run {report.run_id}: controls_passed={report.controls_passed}, "
            f"live_calls={report.live_calls}, tokens={report.total_tokens}, "
            f"avg_latency_s={report.avg_latency_s}"
        )
        for v in report.verdicts:
            print(f"  {v.axis_id}: {v.verdict} ({v.reason})")
        return 0

    if args.command == "verify":
        data = json.loads(args.file.read_text(encoding="utf-8"))
        ok, msg = verify_receipt(data, public_key_override=args.public_key)
        print(msg)
        return 0 if ok else 1

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
