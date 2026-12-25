import re

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.config import BrokerSettings, Settings
from app.main import create_app
from tests.api.conftest import call


def test_without_a_broker_the_alerts_fire(editor: TestClient) -> None:
    # The new channel leaves its list in the outbox.
    call(editor, "POST", "/channels", 201, json={"title": "One", "color": "red"})

    assert editor.get("/ready").json()["dependencies"]["broker"] == "disabled"
    metrics = editor.get("/metrics").text
    assert "uyecast_broker_connected 0.0" in metrics
    age = re.search(r"^uyecast_outbox_oldest_age_seconds (\S+)$", metrics, re.MULTILINE)
    assert age is not None
    assert float(age[1]) > 0


def test_an_unreachable_broker_fails_nothing(
    settings: Settings,
    capsys: pytest.CaptureFixture[str],
) -> None:
    url = SecretStr("amqp://uyecast:hunter2@127.0.0.1:1/")
    config = settings.model_copy(update={"broker": BrokerSettings(url=url)})

    with TestClient(create_app(config), base_url="http://localhost") as client:
        ready = client.get("/ready")
        metrics = client.get("/metrics").text

    assert ready.status_code == 200
    assert ready.json()["dependencies"]["broker"] == "unavailable"
    assert "uyecast_broker_connected 0.0" in metrics
    assert "hunter2" not in capsys.readouterr().out
