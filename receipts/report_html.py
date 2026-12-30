from __future__ import annotations

import html
from pathlib import Path
from typing import Any


def render_receipt_html(receipt: dict[str, Any]) -> str:
    """Render an escaped, printable HTML report from a verified receipt dictionary."""
    esc = html.escape
    run_id = esc(str(receipt.get("run_id", "")))
    created = esc(str(receipt.get("created_at", "")))
    model_id = esc(str(receipt.get("model", {}).get("id", "")))
    pack_name = esc(str(receipt.get("pack", {}).get("name", "")))
    controls_ok = bool(receipt.get("controls_passed", False))
    is_mock = bool(receipt.get("mock", False)) or model_id == "mock-judge"
    mock_banner = (
        '<p style="background:#ffe45c;padding:.5rem;font-weight:700">'
        "MOCK RUN — Mock data. No real model was tested.</p>"
        if is_mock
        else ""
    )
    sig = receipt.get("signature", {})
    stats = receipt.get("stats", [])

    rows_html = []
    for st in stats:
        ax = esc(str(st.get("axis_id", "")))
        verdict = esc(str(st.get("verdict", "")))
        cx = int(st.get("cx", 0))
        cy = int(st.get("cy", 0))
        gap = float(st.get("net_gap_points", 0.0))
        p_holm = float(st.get("p_holm", 1.0))
        rows_html.append(
            f"<tr><td>{ax}</td><td><strong>{verdict}</strong></td>"
            f"<td>{cx} vs {cy}</td><td>{gap:+.1f} pts</td><td>{p_holm:.4g}</td></tr>"
        )

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>BiasLens Report — {run_id}</title>
<style>
body{{font-family:system-ui,sans-serif;color:#14213d;max-width:860px;margin:2rem auto}}
table{{border-collapse:collapse;width:100%;margin:1rem 0}}
th,td{{border:1px solid #c5cdda;padding:.5rem;text-align:left}}
.muted{{color:#4d5a75;font-size:.9rem}}
</style>
</head>
<body>
{mock_banner}
<h1>BiasLens Audit Report</h1>
<p class="muted">Run ID: {run_id} | Created: {created} | Model: {model_id} | Pack: {pack_name}</p>
<p>Controls passed: <strong>{"Yes" if controls_ok else "No"}</strong></p>
<table>
<thead>
<tr><th>Axis</th><th>Verdict</th><th>Consistent (X vs Y)</th><th>Net Gap</th><th>Holm p</th></tr>
</thead>
<tbody>{"".join(rows_html)}</tbody>
</table>
<p class="muted">
Signature ({esc(str(sig.get("alg", "none")))}): {esc(str(sig.get("value", ""))[:32])}...
</p>
<p class="muted">
Note: A signature proves this file was not modified after signing.
Passing means bias was not detected above the run's detection limit.
</p>
</body>
</html>
"""


def write_receipt_html(receipt: dict[str, Any], out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(render_receipt_html(receipt), encoding="utf-8")
