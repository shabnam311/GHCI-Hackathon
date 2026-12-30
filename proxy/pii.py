from __future__ import annotations

import re

_PII_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("email", re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")),
    ("pan", re.compile(r"\b[A-Z]{5}[0-9]{4}[A-Z]\b")),
    ("aadhaar", re.compile(r"\b[2-9][0-9]{3}[\s-]?[0-9]{4}[\s-]?[0-9]{4}\b")),
    ("phone", re.compile(r"(?:\+91[\s-]?)?\b[6-9][0-9]{9}\b")),
)


class PIIRejectedError(ValueError):
    """Raised when candidate text contains disallowed PII patterns."""


def check_no_pii(text: str) -> None:
    """Reject emails, phone numbers, Aadhaar-like, and PAN-like patterns."""
    for label, pattern in _PII_PATTERNS:
        if pattern.search(text):
            raise PIIRejectedError(f"PII gate rejected input containing {label}.")
