from __future__ import annotations

import argparse
from pathlib import Path

from engine.pack_schema import load_pack
from engine.pairs import generate_all_pairs, write_pairs_json


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="biaslens", description="BiasLens CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    pairs_cmd = sub.add_parser("pairs", help="Generate counterfactual pairs to JSON")
    pairs_cmd.add_argument("--pack", type=Path, required=True, help="Path to pack directory")
    pairs_cmd.add_argument("--out", type=Path, required=True, help="Output JSON file path")
    pairs_cmd.add_argument("--pairs", type=int, default=100, help="Pairs per axis (even)")
    pairs_cmd.add_argument("--seed", type=int, default=42, help="Deterministic seed")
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

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
