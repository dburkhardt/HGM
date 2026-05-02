import json

import pytest
from fastapi.testclient import TestClient

from hgm_workbench.app import create_app
from test_indexer import write_minimal_archive


@pytest.fixture()
def client(tmp_path):
    archive = write_minimal_archive(tmp_path)
    app = create_app(archive_dir=archive, registry_path=tmp_path / "webui_data" / "runs.json")
    return TestClient(app)


def test_api_summary_and_stages(client):
    summary = client.get("/api/archive/summary")
    stages = client.get("/api/stages")

    assert summary.status_code == 200
    assert summary.json()["verified_artifacts"] == 2
    assert stages.status_code == 200
    assert stages.json()[0]["label"] == "trend_a"


def test_lineage_and_node_detail(client):
    lineage = client.get("/api/lineage/rollout_trend_a")
    node = client.get("/api/nodes/rollout_trend_a/commit_a")

    assert lineage.status_code == 200
    assert lineage.json()["nodes"][0]["commit_id"] == "commit_a"
    assert node.status_code == 200
    assert node.json()["commit_id"] == "commit_a"


def test_archive_file_endpoint_returns_text(client, tmp_path):
    response = client.get(
        "/api/archive/file",
        params={"path": "reports/performance_over_time.csv"},
    )

    assert response.status_code == 200
    assert "run_id" in response.text


def test_node_source_endpoint_materializes_patched_source(client):
    response = client.get("/api/nodes/rollout_trend_a/commit_a/source")

    assert response.status_code == 200
    payload = response.json()
    assert payload["run_id"] == "rollout_trend_a"
    assert payload["commit_id"] == "commit_a"
    assert payload["applied"] is True
    assert any(file["path"] == "coding_agent.py" for file in payload["files"])


def test_node_source_file_endpoint_returns_patched_content(client):
    response = client.get(
        "/api/nodes/rollout_trend_a/commit_a/source/file",
        params={"path": "coding_agent.py"},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["path"] == "coding_agent.py"
    assert "return 'patched'" in payload["content"]


def test_node_source_file_endpoint_rejects_path_traversal(client):
    response = client.get(
        "/api/nodes/rollout_trend_a/commit_a/source/file",
        params={"path": "../metadata.json"},
    )

    assert response.status_code == 400


def test_file_endpoint_rejects_path_traversal(client):
    response = client.get("/api/archive/file", params={"path": "../../etc/passwd"})

    assert response.status_code == 400


def test_static_fallback_preserves_api_404(client):
    response = client.get("/api/does-not-exist")

    assert response.status_code == 404


def test_runs_api_returns_independent_registry_runs(client):
    response = client.get("/api/runs")

    assert response.status_code == 200
    runs = response.json()
    assert runs[0]["run"]["group"] == "initial test with nemotron"
    assert runs[0]["run"]["display_name"] == "Trend Run A"
    assert runs[0]["metrics"]["actual_evals"] == 2


def test_run_groups_api_aggregates_registry_runs(client):
    response = client.get("/api/run-groups")

    assert response.status_code == 200
    groups = response.json()
    assert groups[0]["group"] == "initial test with nemotron"
    assert groups[0]["run_count"] == 1
    assert groups[0]["actual_evals"] == 2


def test_saved_view_aggregate_returns_points(client):
    response = client.get("/api/views/view_initial_test_with_nemotron/aggregate")

    assert response.status_code == 200
    aggregate = response.json()
    assert aggregate["view_id"] == "view_initial_test_with_nemotron"
    assert aggregate["group"] == "initial test with nemotron"
    assert aggregate["points"][0]["samples"] == 1
