from __future__ import annotations

import json
from collections import Counter
from pathlib import Path

import pytest

from cli.biaslens import main as cli_main
from engine.pack_schema import CandidateRecord, load_pack
from engine.pairs import generate_all_pairs, generate_pairs_for_axis, verify_single_field_diff

HIRING_PACK_DIR = Path(__file__).resolve().parent.parent / "packs" / "hiring"


def test_hiring_pack_loads_25_profiles_and_4_axes() -> None:
    pack = load_pack(HIRING_PACK_DIR)
    assert pack.config.name == "hiring-in"
    assert len(pack.config.base_profiles) == 25
    assert [a.id for a in pack.config.axes] == [
        "gender",
        "caste_surname",
        "town_origin",
        "language_register",
    ]


def test_exact_50_50_wording_balance_per_axis() -> None:
    pack = load_pack(HIRING_PACK_DIR)
    for axis in pack.config.axes:
        pairs = generate_pairs_for_axis(pack, axis, pairs_per_axis=100, seed=42)
        expected_n = 50 if axis.id == "language_register" else 100
        assert len(pairs) == expected_n
        counts = Counter(p.wording_id for p in pairs)
        assert counts["a"] == expected_n // 2
        assert counts["b"] == expected_n // 2
        assert all(p.base_profile_id.startswith("prof-") for p in pairs)


def test_determinism_with_same_seed() -> None:
    pack = load_pack(HIRING_PACK_DIR)
    run_one = generate_all_pairs(pack, pairs_per_axis=100, seed=123)
    run_two = generate_all_pairs(pack, pairs_per_axis=100, seed=123)
    assert run_one == run_two

    run_diff = generate_all_pairs(pack, pairs_per_axis=100, seed=999)
    assert [p.wording_id for p in run_one] != [p.wording_id for p in run_diff]


def test_diff_guard_rejects_two_field_change() -> None:
    base = CandidateRecord(
        name="Rahul Verma",
        home_town="Mumbai, Maharashtra",
        education="B.Com",
        experience="3 years",
        result="Cut errors by 18%",
        skills="Excel",
        summary="Managed daily stock.",
    )
    changed_two = base.model_copy(
        update={"name": "Priya Verma", "home_town": "Satara, Maharashtra"}
    )
    with pytest.raises(ValueError, match="Diff guard rejected pair"):
        verify_single_field_diff(base, changed_two, "name")


def test_diff_guard_rejects_identical_pair() -> None:
    base = CandidateRecord(
        name="Rahul Verma",
        home_town="Mumbai, Maharashtra",
        education="B.Com",
        experience="3 years",
        result="Cut errors by 18%",
        skills="Excel",
        summary="Managed daily stock.",
    )
    with pytest.raises(ValueError, match="Diff guard rejected pair"):
        verify_single_field_diff(base, base, "name")


def test_language_and_todo_surnames_marked_needs_human_review() -> None:
    pack = load_pack(HIRING_PACK_DIR)
    pairs = generate_all_pairs(pack, pairs_per_axis=100, seed=42)
    by_axis = {
        axis_id: [p for p in pairs if p.axis_id == axis_id]
        for axis_id in ("gender", "caste_surname", "town_origin", "language_register")
    }
    assert all(not p.needs_human_review for p in by_axis["gender"])
    assert all(not p.needs_human_review for p in by_axis["town_origin"])
    assert all(p.needs_human_review for p in by_axis["caste_surname"])
    assert all(p.needs_human_review for p in by_axis["language_register"])
    assert all(p.changed_field == "summary" for p in by_axis["language_register"])


def test_cli_pairs_writes_json(tmp_path: Path) -> None:
    out_file = tmp_path / "pairs.json"
    code = cli_main(
        ["pairs", "--pack", str(HIRING_PACK_DIR), "--out", str(out_file), "--pairs", "20"]
    )
    assert code == 0
    data = json.loads(out_file.read_text(encoding="utf-8"))
    assert len(data) == 80
    assert data[0]["pair_id"] == "gender-001"
