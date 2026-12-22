import time
from collections import defaultdict, deque

from fastapi import Request

from app.core.exceptions import AppError


class RateLimitedError(AppError):
    status_code, code = 429, "rate_limited"


class SlidingWindow:
    """In-process limiter; correct for the single-instance deployment this app targets."""

    def __init__(self, limit: int, window_seconds: int) -> None:
        self.limit, self.window = limit, window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str) -> None:
        now = time.monotonic()
        q = self._hits[key]
        while q and now - q[0] > self.window:
            q.popleft()
        if len(q) >= self.limit:
            raise RateLimitedError("Too many requests. Please wait a moment and try again.")
        q.append(now)


def client_ip(request: Request) -> str:
    # Nginx sets X-Real-IP from the socket address; only trust it from the proxy network.
    return request.headers.get("X-Real-IP") or (request.client.host if request.client else "unknown")
