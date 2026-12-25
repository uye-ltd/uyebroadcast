from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.services.identity import Identity
from tests.realm import SETTINGS


class Identities:
    """Accept the tokens named after what they grant."""

    async def verify(self, token: str) -> Identity | None:
        roles = {"editor": frozenset({"editor", "other"}), "listener": frozenset[str]()}
        return Identity("subject-1", token, roles[token]) if token in roles else None


@pytest.fixture
def api(settings: Settings, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    @asynccontextmanager
    async def verifier(_: object) -> AsyncIterator[Identities]:
        yield Identities()

    monkeypatch.setattr("app.container.open_keycloak", verifier)
    config = settings.model_copy(update={"keycloak": SETTINGS, "dev_user": "demo"})
    with TestClient(create_app(config), base_url="http://localhost") as client:
        yield client


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_an_editor_reads_their_name_and_roles(api: TestClient) -> None:
    response = api.get("/api/v1/me", headers=bearer("editor"))

    assert response.json() == {"username": "editor", "roles": ["editor", "other"]}


@pytest.mark.parametrize("headers", [{}, bearer("forged"), {"Authorization": "Basic editor"}])
def test_a_login_is_required(api: TestClient, headers: dict[str, str]) -> None:
    response = api.get("/api/v1/me", headers=headers)

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"
    assert response.headers["content-type"] == "application/problem+json"


def test_the_editor_role_is_required(api: TestClient) -> None:
    response = api.get("/api/v1/me", headers=bearer("listener"))

    assert response.status_code == 403
    assert response.json()["code"] == "editor_required"


def test_the_demo_login_signs_in_an_editor(api: TestClient) -> None:
    api.get("/auth/login", follow_redirects=False)

    assert api.get("/api/v1/me").json() == {"username": "demo", "roles": ["editor"]}
    assert api.post("/auth/logout").status_code == 204
    assert api.get("/api/v1/me").status_code == 401


def test_cross_site_changes_are_refused(api: TestClient) -> None:
    api.get("/auth/login", follow_redirects=False)
    headers = {"Sec-Fetch-Site": "cross-site"}

    assert api.post("/auth/logout", headers=headers).status_code == 403
    assert api.get("/api/v1/me", headers=headers).status_code == 200


@pytest.mark.parametrize(
    ("target", "location"),
    [
        ("/days?date=2026-01-01", "/days?date=2026-01-01"),
        ("/a%20b", "/a%20b"),
        (None, "/"),
        ("https://evil.example", "/"),
        ("//evil.example", "/"),
        ("/%2F%2Fevil.example", "/"),
        ("/\\evil.example", "/"),
        ("/auth/login", "/"),
        ("/%25252525252541", "/"),
    ],
)
def test_the_login_returns_only_within_the_site(
    api: TestClient, target: str | None, location: str
) -> None:
    params = {} if target is None else {"next": target}

    response = api.get("/auth/login", params=params, follow_redirects=False)

    assert response.status_code == 303
    assert response.headers["location"] == location
