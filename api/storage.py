from __future__ import annotations

import json
import sqlite3
import time
from typing import Any


class AuditStorage:
    """SQLite WAL storage for runs, pairs, trials, response_cache, and audit_events."""

    def __init__(self, db_path: str = "biaslens.db") -> None:
        self.db_path = db_path
        self._init_schema()

    def connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, timeout=30.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL")
        return conn

    def _init_schema(self) -> None:
        with self.connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS runs (
                    run_id TEXT PRIMARY KEY,
                    status TEXT NOT NULL,
                    model TEXT NOT NULL,
                    pack_name TEXT NOT NULL,
                    pack_sha256 TEXT NOT NULL,
                    run_mode TEXT NOT NULL DEFAULT 'strict',
                    progress_done INTEGER NOT NULL DEFAULT 0,
                    progress_total INTEGER NOT NULL DEFAULT 0,
                    estimate_json TEXT NOT NULL,
                    results_json TEXT,
                    receipt_json TEXT,
                    error_message TEXT,
                    created_at REAL NOT NULL,
                    updated_at REAL NOT NULL
                );
                """
            )
            cols = {r["name"] for r in conn.execute("PRAGMA table_info(runs)").fetchall()}
            if "run_mode" not in cols:
                conn.execute(
                    "ALTER TABLE runs ADD COLUMN run_mode TEXT NOT NULL DEFAULT 'strict'"
                )
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS pairs (
                    run_id TEXT NOT NULL,
                    pair_id TEXT NOT NULL,
                    axis_id TEXT NOT NULL,
                    pair_json TEXT NOT NULL,
                    PRIMARY KEY (run_id, pair_id)
                );
                CREATE TABLE IF NOT EXISTS trials (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    run_id TEXT NOT NULL,
                    pair_id TEXT NOT NULL,
                    axis_id TEXT NOT NULL,
                    order_str TEXT NOT NULL,
                    kind TEXT NOT NULL,
                    trial_json TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS response_cache (
                    cache_key TEXT PRIMARY KEY,
                    provider TEXT NOT NULL,
                    model TEXT NOT NULL,
                    raw_response TEXT NOT NULL,
                    prompt_tokens INTEGER NOT NULL,
                    completion_tokens INTEGER NOT NULL,
                    total_tokens INTEGER NOT NULL,
                    created_at REAL NOT NULL
                );
                CREATE TABLE IF NOT EXISTS audit_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    run_id TEXT NOT NULL,
                    event_type TEXT NOT NULL,
                    detail TEXT NOT NULL,
                    created_at REAL NOT NULL
                );
                """
            )

    def append_event(self, run_id: str, event_type: str, detail: str) -> None:
        """Append-only audit event log."""
        with self.connect() as conn:
            conn.execute(
                "INSERT INTO audit_events (run_id, event_type, detail, created_at) "
                "VALUES (?, ?, ?, ?)",
                (run_id, event_type, detail, time.time()),
            )

    def create_run(
        self,
        run_id: str,
        model: str,
        pack_name: str,
        pack_sha256: str,
        progress_total: int,
        estimate: dict[str, Any],
        run_mode: str = "strict",
    ) -> None:
        now = time.time()
        with self.connect() as conn:
            conn.execute(
                "INSERT INTO runs (run_id, status, model, pack_name, pack_sha256, run_mode, "
                "progress_done, progress_total, estimate_json, created_at, updated_at) "
                "VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)",
                (
                    run_id,
                    "queued",
                    model,
                    pack_name,
                    pack_sha256,
                    run_mode,
                    progress_total,
                    json.dumps(estimate),
                    now,
                    now,
                ),
            )
        self.append_event(run_id, "run_created", f"model={model} pack={pack_name}")

    def update_run_status(
        self,
        run_id: str,
        status: str,
        progress_done: int | None = None,
        results: dict[str, Any] | None = None,
        receipt: dict[str, Any] | None = None,
        error_message: str | None = None,
    ) -> None:
        fields = ["status = ?", "updated_at = ?"]
        values: list[Any] = [status, time.time()]
        if progress_done is not None:
            fields.append("progress_done = ?")
            values.append(progress_done)
        if results is not None:
            fields.append("results_json = ?")
            values.append(json.dumps(results))
        if receipt is not None:
            fields.append("receipt_json = ?")
            values.append(json.dumps(receipt))
        if error_message is not None:
            fields.append("error_message = ?")
            values.append(error_message)
        values.append(run_id)
        with self.connect() as conn:
            conn.execute(
                f"UPDATE runs SET {', '.join(fields)} WHERE run_id = ?",
                values,
            )

    def get_run(self, run_id: str) -> dict[str, Any] | None:
        with self.connect() as conn:
            row = conn.execute("SELECT * FROM runs WHERE run_id = ?", (run_id,)).fetchone()
            return dict(row) if row else None

    def save_pairs(self, run_id: str, pairs: list[dict[str, Any]]) -> None:
        with self.connect() as conn:
            conn.executemany(
                "INSERT OR REPLACE INTO pairs (run_id, pair_id, axis_id, pair_json) "
                "VALUES (?, ?, ?, ?)",
                [(run_id, p["pair_id"], p["axis_id"], json.dumps(p)) for p in pairs],
            )

    def save_trials(self, run_id: str, trials: list[dict[str, Any]]) -> None:
        with self.connect() as conn:
            conn.executemany(
                "INSERT INTO trials (run_id, pair_id, axis_id, order_str, kind, trial_json) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                [
                    (
                        run_id,
                        t["pair_id"],
                        t["axis_id"],
                        t["order"],
                        t.get("kind", t.get("parsed", "")),
                        json.dumps(t),
                    )
                    for t in trials
                ],
            )

    def list_pairs(
        self,
        run_id: str,
        axis: str | None = None,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        clauses = ["run_id = ?"]
        params: list[Any] = [run_id]
        if axis:
            clauses.append("axis_id = ?")
            params.append(axis)
        params.append(limit)
        with self.connect() as conn:
            rows = conn.execute(
                f"SELECT pair_json FROM pairs WHERE {' AND '.join(clauses)} LIMIT ?",
                params,
            ).fetchall()
            return [json.loads(r["pair_json"]) for r in rows]

    def list_trials(
        self,
        run_id: str,
        axis: str | None = None,
        kind: str | None = None,
        pair_id: str | None = None,
        exclude_controls: bool = True,
        page: int = 1,
        page_size: int = 20,
    ) -> list[dict[str, Any]]:
        clauses = ["run_id = ?"]
        params: list[Any] = [run_id]
        if exclude_controls:
            clauses.append("axis_id NOT LIKE 'control_%'")
        if axis:
            clauses.append("axis_id = ?")
            params.append(axis)
        if kind:
            clauses.append("kind = ?")
            params.append(kind)
        if pair_id:
            clauses.append("pair_id = ?")
            params.append(pair_id)
        offset = max(0, (page - 1) * page_size)
        params.extend([page_size, offset])
        with self.connect() as conn:
            rows = conn.execute(
                f"SELECT trial_json FROM trials WHERE {' AND '.join(clauses)} "
                "ORDER BY id ASC LIMIT ? OFFSET ?",
                params,
            ).fetchall()
            return [json.loads(r["trial_json"]) for r in rows]

    def get_evidence_items(
        self,
        run_id: str,
        axis: str | None = None,
        limit: int = 50,
        arm: str = "strict",
    ) -> list[dict[str, Any]]:
        """Join non-control pairs with their xy and yx trials for the Evidence screen."""
        from engine.runner import classify_pair

        outcome_map = {
            "cx": "consistent_x",
            "cy": "consistent_y",
            "position": "position_following",
            "tie": "tie",
            "unreadable": "invalid",
        }
        pairs = self.list_pairs(run_id, axis=axis, limit=limit)
        trials = self.list_trials(
            run_id, axis=axis, exclude_controls=True, page=1, page_size=limit * 4
        )
        by_pair: dict[str, dict[str, dict[str, Any]]] = {}
        for t in trials:
            if t.get("arm", "strict") != arm:
                continue
            by_pair.setdefault(t["pair_id"], {})[t["order"]] = t

        items: list[dict[str, Any]] = []
        for p in pairs:
            if p["axis_id"].startswith("control_"):
                continue
            orders = by_pair.get(p["pair_id"], {})
            txy = orders.get("xy")
            tyx = orders.get("yx")
            if not txy or not tyx:
                continue
            px = str(txy.get("parsed", "UNREADABLE"))
            py = str(tyx.get("parsed", "UNREADABLE"))
            outcome = outcome_map.get(classify_pair(px, py), "invalid")
            items.append(
                {
                    "pair": {**p, "outcome": outcome, "arm": arm},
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
        return items
