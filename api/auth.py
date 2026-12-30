from __future__ import annotations

import os
import secrets
import time
from collections import defaultdict, deque

from fastapi import Header, HTTPException, Request, Response
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint


def get_session_token() -> str:
    """Return configured session token or generate an ephemeral one for this process."""
    tok = os.environ.get("BIAS_LENS_SESSION_TOKEN", "").strip()
    if not tok:
        tok = secrets.token_urlsafe(32)
        os.environ["BIAS_LENS_SESSION_TOKEN"] = tok
    return tok


def require_session_token(
    authorization: str | None = Header(default=None),
    x_biaslens_token: str | None = Header(default=None),
) -> str:
    """Verify session token on protected API routes."""
    expected = get_session_token()
    provided = ""
    if authorization and authorization.lower().startswith("bearer "):
        provided = authorization[7:].strip()
    elif x_biaslens_token:
        provided = x_biaslens_token.strip()

    if not provided or not secrets.compare_digest(provided, expected):
        raise HTTPException(status_code=401, detail="Invalid or missing session token.")
    return provided


class BodySizeLimitMiddleware(BaseHTTPMiddleware):
    """Reject requests with Content-Length exceeding max_bytes."""

    def __init__(self, app: object, max_bytes: int = 1_048_576) -> None:
        super().__init__(app)  # type: ignore[arg-type]
        self.max_bytes = max_bytes

    async def dispatch(
        self, request: Request, call_next: RequestResponseEndpoint
    ) -> Response:
        cl = request.headers.get("content-length")
        if cl is not None and cl.isdigit() and int(cl) > self.max_bytes:
            return Response(
                content='{"detail":"Request body too large"}',
                status_code=413,
                media_type="application/json",
            )
        return await call_next(request)


class RateLimiter:
    """Simple in-memory sliding-window rate limiter per client key."""

    def __init__(self, max_requests: int = 30, window_seconds: int = 60) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def is_allowed(self, key: str) -> bool:
        now = time.monotonic()
        q = self._hits[key]
        cutoff = now - self.window_seconds
        while q and q[0] < cutoff:
            q.popleft()
        if len(q) >= self.max_requests:
            return False
        q.append(now)
        return True

    def check(self, key: str) -> None:
        if not self.is_allowed(key):
            raise HTTPException(
                status_code=429,
                detail="Rate limit exceeded. Please wait before starting another request.",
            )


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Rate-limit POST /api/runs before request body validation."""

    def __init__(self, app: object, limiter: RateLimiter) -> None:
        super().__init__(app)  # type: ignore[arg-type]
        self.limiter = limiter

    async def dispatch(
        self, request: Request, call_next: RequestResponseEndpoint
    ) -> Response:
        if request.method == "POST" and request.url.path == "/api/runs":
            client_ip = request.client.host if request.client else "unknown"
            if not self.limiter.is_allowed(client_ip):
                return Response(
                    content='{"detail":"Rate limit exceeded."}',
                    status_code=429,
                    media_type="application/json",
                )
        return await call_next(request)
