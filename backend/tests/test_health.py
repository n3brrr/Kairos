from fastapi.testclient import TestClient

import kairos
from kairos.main import create_app


def test_health_returns_ok(client: TestClient) -> None:
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "version": kairos.__version__}


def test_health_has_a_stable_operation_id() -> None:
    # The schema is private over HTTP (it needs a session), so read it in process, as the type
    # generator does.
    schema = create_app().openapi()
    assert schema["paths"]["/api/health"]["get"]["operationId"] == "get_health"
