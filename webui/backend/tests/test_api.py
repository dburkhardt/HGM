import json

import pytest
from fastapi.testclient import TestClient

from hgm_workbench.app import create_app
from test_indexer import write_minimal_archive


@pytest.fixture()
def client(tmp_path):
    archive = write_minimal_archive(tmp_path)
    app = create_app(archive_dir=archive)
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


def test_file_endpoint_rejects_path_traversal(client):
    response = client.get("/api/archive/file", params={"path": "../../etc/passwd"})

    assert response.status_code == 400


def test_static_fallback_preserves_api_404(client):
    response = client.get("/api/does-not-exist")

    assert response.status_code == 404
