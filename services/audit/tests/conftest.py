from pathlib import Path

import pytest

from audit.catalog import load_catalog

TESTS = Path(__file__).resolve().parent
SAMPLE_PATH = TESTS / "fixtures" / "sample.yaml"
BSCSC_PATH = TESTS.parents[2] / "data" / "catalog" / "bscsc.yaml"


@pytest.fixture(scope="session")
def catalog():
    """Small fixed catalog for engine behaviour tests."""
    return load_catalog(SAMPLE_PATH)


@pytest.fixture(scope="session")
def bscsc():
    """The real AUI BSCSC catalog in data/catalog."""
    return load_catalog(BSCSC_PATH)
