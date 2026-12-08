from ga_harness.core.env import open_env
from ga_harness.core.paths import REPO_ROOT


def test_real_headless_reset_and_step(monkeypatch):
    monkeypatch.setenv("GA_NO_ANALYTICS", "1")
    monkeypatch.delenv("GA_REPO_ROOT", raising=False)
    with open_env(REPO_ROOT / "games/bridge") as env:
        assert env.description["id"] == "bridge"
        observation, info = env.reset(seed=1)
        assert observation and info["legal"] and info["status"] == "playing"
        after, reward, terminated, truncated, step = env.step(info["legal"][0])
        assert after["daylightLeft"] == observation["daylightLeft"] - 1
        assert after["budget"] < observation["budget"]
        assert (reward, terminated, truncated, step["status"]) == (0, False, False, "playing")
