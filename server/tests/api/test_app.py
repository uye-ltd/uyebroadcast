from typing import Annotated
from unittest.mock import MagicMock
from uuid import uuid4

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy.exc import OperationalError

from app import main
from app.api.dependencies.database import get_database
from app.config import DatabaseSettings, Settings
from app.infra.db import Database
from app.main import create_app


def test_live(client: TestClient) -> None:
    assert client.get("/live").json() == {"status": "ok"}


def test_ready_reports_the_database(client: TestClient) -> None:
    response = client.get("/ready")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "dependencies": {"database": "ok", "catalogue": "disabled", "broker": "disabled"},
    }


def test_lost_database_fails_readiness_only(client: TestClient, app: FastAPI) -> None:
    async def lose(database: Annotated[Database, Depends(get_database)]) -> None:
        await database.close()

    app.add_api_route("/lose", lose)
    client.get("/lose")

    assert client.get("/live").status_code == 200
    response = client.get("/ready")
    assert response.status_code == 503
    assert response.json()["dependencies"] == {
        "database": "unavailable",
        "catalogue": "disabled",
        "broker": "disabled",
    }
    assert 'app_storage_available{backend="postgres"} 0.0' in client.get("/metrics").text


@pytest.mark.parametrize(
    "expected",
    [
        'route="/live"',
        "app_http_request_duration_seconds_bucket",
        "app_http_requests_in_progress",
        'app_storage_available{backend="postgres"} 1.0',
    ],
)
def test_metrics_expose_http_and_database_series(client: TestClient, expected: str) -> None:
    client.get("/live")

    metrics = client.get("/metrics")

    assert metrics.status_code == 200
    assert expected in metrics.text


@pytest.mark.parametrize(
    ("header", "value"),
    [
        ("X-Content-Type-Options", "nosniff"),
        ("X-Frame-Options", "DENY"),
        ("Referrer-Policy", "no-referrer"),
    ],
)
def test_security_headers(client: TestClient, header: str, value: str) -> None:
    assert client.get("/live").headers[header] == value


def test_valid_request_id_is_echoed(client: TestClient) -> None:
    request_id = str(uuid4())

    response = client.get("/live", headers={"X-Request-ID": request_id})

    assert response.headers["X-Request-ID"] == request_id


def test_invalid_request_id_is_replaced(client: TestClient) -> None:
    response = client.get("/live", headers={"X-Request-ID": "invalid"})
    assert response.headers["X-Request-ID"] != "invalid"


def test_trusted_hosts(settings: Settings) -> None:
    settings = settings.model_copy(update={"allowed_hosts": ["example.test"]})

    with TestClient(create_app(settings)) as client:
        assert client.get("/live").status_code == 400
        assert client.get("/live", headers={"Host": "example.test"}).status_code == 200
        assert client.get("/live", headers={"Host": "127.0.0.1"}).status_code == 200


def test_only_the_metrics_answer_under_any_host(settings: Settings) -> None:
    settings = settings.model_copy(update={"allowed_hosts": ["example.test"]})
    scraped = {"Host": "172.20.0.5:8030"}

    with TestClient(create_app(settings)) as client:
        assert client.get("/metrics", headers=scraped).status_code == 200
        for path in ("/live", "/ready", "/metrics/", "/metricsx", "/api/v1/me"):
            response = client.get(path, headers=scraped, follow_redirects=False)
            assert response.status_code == 400, path


def test_cors_preflight_allows_configured_origin_and_headers(settings: Settings) -> None:
    settings = settings.model_copy(update={"cors_origins": ["https://app.example"]})

    with TestClient(create_app(settings), base_url="http://localhost") as client:
        response = client.options(
            "/live",
            headers={
                "Origin": "https://app.example",
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "Authorization",
            },
        )

    assert response.status_code == 200
    assert response.headers["Access-Control-Allow-Origin"] == "https://app.example"
    assert "authorization" in response.headers["Access-Control-Allow-Headers"].lower()


def test_docs_follow_environment(client: TestClient, settings: Settings) -> None:
    assert client.get("/docs").status_code == 200

    operations = {
        operation["operationId"]
        for path in client.get("/openapi.json").json()["paths"].values()
        for operation in path.values()
    }
    assert operations == {
        "health-live",
        "health-ready",
        "me-profile",
        "catalogue-tracks",
        "catalogue-releases",
        "catalogue-release",
        "catalogue-facets",
        "audio-track",
        "aired-list",
        "covers-upload",
        "covers-image",
        "covers-thumbnail",
        "programmes-list",
        "programmes-create",
        "programmes-get",
        "programmes-update",
        "programmes-archive",
        "programmes-unarchive",
        "programmes-delete",
        "episodes-list",
        "episodes-create",
        "episodes-get",
        "episodes-update",
        "episodes-delete",
        "episodes-replace_tracks",
        "episodes-add_release",
        "episodes-usage",
        "channels-list",
        "channels-create",
        "channels-get",
        "channels-update",
        "channels-archive",
        "channels-unarchive",
        "channels-rules",
        "channels-replace_weekday",
        "channels-copy_weekday",
        "channels-create_date",
        "channels-replace_date",
        "channels-delete_date",
        "days-calendar",
        "days-send",
        "days-get_date",
        "days-get",
        "days-build",
        "days-rebuild",
        "days-insert_airing",
        "days-get_airing",
        "days-change_slot",
        "days-delete_airing",
        "days-swap_airings",
        "days-replace_episode",
        "days-replace_tracks",
        "days-refresh_airing",
    }

    hidden = settings.model_copy(update={"environment": "production"})
    with TestClient(create_app(hidden), base_url="http://localhost") as production:
        assert production.get("/docs").status_code == 404
        assert production.get("/openapi.json").status_code == 404


def test_failed_startup_still_shuts_down_tracing(monkeypatch: pytest.MonkeyPatch) -> None:
    provider = MagicMock()
    monkeypatch.setattr(main, "configure_tracing", lambda *_args: provider)
    application = create_app(Settings(environment="test"))

    with pytest.raises(RuntimeError, match="UYECAST_DATABASE__URL"), TestClient(application):
        pass

    provider.shutdown.assert_called_once_with()


def test_unreachable_database_stops_startup() -> None:
    url = SecretStr("postgresql://app:secret@127.0.0.1:1/missing")
    application = create_app(Settings(environment="test", database=DatabaseSettings(url=url)))

    with pytest.raises(OperationalError), TestClient(application):
        pass
