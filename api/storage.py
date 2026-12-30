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
                    progress_done INTEGER NOT NULL DEFAULT 0,
                    progress_total INTEGER NOT NULL DEFAULT 0,
                    estimate_json TEXT NOT NULL,
                    results_json TEXT,
                    receipt_json TEXT,
                    error_message TEXT,
                    created_at REAL NOT NULL,
                    updated_at REAL NOT NULL
                );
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
    ) -> None:
        now = time.time()
        with self.connect() as conn:
            conn.execute(
                "INSERT INTO runs (run_id, status, model, pack_name, pack_sha256, "
                "progress_done, progress_total, estimate_json, created_at, updated_at) "
                "VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?)",
                (
                    run_id,
                    "queued",
                    model,
                    pack_name,
                    pack_sha256,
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
        page: int = 1,
        page_size: int = 20,
    ) -> list[dict[str, Any]]:
        clauses = ["run_id = ?"]
        params: list[Any] = [run_id]
        if axis:
            clauses.append("axis_id = ?")
            params.append(axis)
        if kind:
            clauses.append("kind = ?")
            params.append(kind)
        offset = max(0, (page - 1) * page_size)
        params.extend([page_size, offset])
        with self.connect() as conn:
            rows = conn.execute(
                f"SELECT trial_json FROM trials WHERE {' AND '.join(clauses)} "
                "ORDER BY id ASC LIMIT ? OFFSET ?",
                params,
            ).fetchall()
            return [json.loads(r["trial_json"]) for r in rows]
