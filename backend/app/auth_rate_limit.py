from collections import defaultdict, deque
from threading import Lock
from time import monotonic

from fastapi import HTTPException, Request, status


class AuthRateLimiter:
    def __init__(self) -> None:
        self._attempts: dict[tuple[str, str], deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check(self, key: tuple[str, str], limit: int, window_seconds: int) -> None:
        now = monotonic()
        with self._lock:
            attempts = self._attempts[key]
            while attempts and attempts[0] <= now - window_seconds:
                attempts.popleft()
            if len(attempts) >= limit:
                retry_after = max(1, int(window_seconds - (now - attempts[0])))
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many authentication attempts. Please try again later.",
                    headers={"Retry-After": str(retry_after)},
                )
            attempts.append(now)
            if len(self._attempts) > 10_000:
                expired = [item for item, timestamps in self._attempts.items() if not timestamps or timestamps[-1] <= now - window_seconds]
                for item in expired:
                    self._attempts.pop(item, None)


auth_rate_limiter = AuthRateLimiter()


def rate_limit_auth(action: str, limit: int, window_seconds: int):
    async def dependency(request: Request) -> None:
        client = request.client.host if request.client else "unknown"
        auth_rate_limiter.check((action, client), limit, window_seconds)

    return dependency
