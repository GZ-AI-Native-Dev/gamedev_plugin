import pytest

from ga_harness.audio._browser import chromium


@pytest.fixture(scope="module")
def audio_browser():
    with chromium() as browser:
        yield browser
