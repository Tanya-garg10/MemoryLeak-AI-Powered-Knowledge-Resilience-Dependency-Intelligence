import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.database import seed  # noqa: E402
from app.database.relate_client import RelateClient  # noqa: E402


@pytest.fixture()
def db(tmp_path):
    client = RelateClient(tmp_path / "graph")
    client.open()
    seed.seed(client)
    yield client
    client.close()
