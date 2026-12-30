from __future__ import annotations

import ipaddress
import socket
from urllib.parse import urlparse

import httpx

from engine.llm_client import ModelCallResult


def _is_blocked_ip(ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if isinstance(ip_obj, ipaddress.IPv6Address) and ip_obj.ipv4_mapped is not None:
        return _is_blocked_ip(ip_obj.ipv4_mapped)
    return (
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
    )


def validate_endpoint_url(url: str, allow_local_ollama: bool = False) -> tuple[str, str]:
    """Validate endpoint URL against SSRF; return (normalized_url, checked_ip)."""
    parsed = urlparse(url.strip())
    if not parsed.hostname:
        raise ValueError("Endpoint URL must include a hostname.")

    hostname = parsed.hostname.lower()
    is_local_host = hostname in ("localhost", "127.0.0.1", "::1")

    if allow_local_ollama and is_local_host and parsed.scheme in ("http", "https"):
        return url.strip().rstrip("/"), "127.0.0.1"

    if parsed.scheme != "https":
        raise ValueError("Only https:// endpoint URLs are allowed.")

    port = parsed.port or 443
    try:
        infos = socket.getaddrinfo(hostname, port, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise ValueError(f"Could not resolve hostname: {hostname}") from exc

    if not infos:
        raise ValueError(f"No DNS records found for hostname: {hostname}")

    checked_ip: str | None = None
    for info in infos:
        raw_ip = str(info[4][0]).split("%")[0]
        ip_obj = ipaddress.ip_address(raw_ip)
        if _is_blocked_ip(ip_obj):
            raise ValueError(f"Blocked non-public IP address for {hostname}")
        if checked_ip is None:
            checked_ip = raw_ip

    assert checked_ip is not None
    return url.strip().rstrip("/"), checked_ip


def redact_secret(text: str, secret: str | None) -> str:
    """Redact an API key from any string before logging or returning errors."""
    if secret and len(secret) >= 4:
        return text.replace(secret, "[REDACTED]")
    return text


class CheckedOpenAITransport:
    """Direct OpenAI-compatible HTTP client connecting to the SSRF-checked IP."""

    def __init__(self, endpoint_url: str, allow_local_ollama: bool = False) -> None:
        self.base_url, self.checked_ip = validate_endpoint_url(
            endpoint_url, allow_local_ollama=allow_local_ollama
        )
        parsed = urlparse(self.base_url)
        self.scheme = parsed.scheme
        self.hostname = parsed.hostname or ""
        self.port = parsed.port or (443 if self.scheme == "https" else 80)
        self.base_path = parsed.path.rstrip("/")

    def complete(
        self,
        model: str,
        messages: list[dict[str, str]],
        temperature: float,
        seed: int,
        timeout_s: float,
        api_base: str | None = None,
        api_key: str | None = None,
    ) -> ModelCallResult:
        ip_host = f"[{self.checked_ip}]" if ":" in self.checked_ip else self.checked_ip
        target_url = f"{self.scheme}://{ip_host}:{self.port}{self.base_path}/chat/completions"
        headers = {"Host": self.hostname, "Content-Type": "application/json"}
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"

        payload = {
            "model": model,
            "messages": messages,
            "temperature": temperature,
            "seed": seed,
        }
        try:
            with httpx.Client(follow_redirects=False, timeout=timeout_s) as client:
                req = client.build_request("POST", target_url, headers=headers, json=payload)
                if self.scheme == "https":
                    req.extensions["sni_hostname"] = self.hostname
                resp = client.send(req)
                resp.raise_for_status()
                data = resp.json()
        except Exception as exc:
            raise RuntimeError(redact_secret(str(exc), api_key)) from None

        content = data["choices"][0]["message"]["content"] or ""
        usage = data.get("usage", {})
        return ModelCallResult(
            raw_response=str(content),
            prompt_tokens=int(usage.get("prompt_tokens", 0) or 0),
            completion_tokens=int(usage.get("completion_tokens", 0) or 0),
            total_tokens=int(usage.get("total_tokens", 0) or 0),
        )
