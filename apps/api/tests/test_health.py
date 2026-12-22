import os

os.environ.setdefault("SECRET_KEY", "x" * 32)

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_live() -> None:
    assert client.get("/health/live").json() == {"status": "ok"}


def test_unknown_route_uses_standard_error() -> None:
    body = client.get("/api/v1/nope").json()
    assert body["success"] is False and body["error"]["code"] == "http_error"
