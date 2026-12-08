"""the single-seat adapter spaces and a single-seat adapter for the Game-Anything protocol."""

import json
import math
import os
import re
import subprocess
import sys
import threading
from dataclasses import dataclass
from http.client import HTTPSConnection
from pathlib import Path
from typing import Callable
from urllib.parse import urlsplit

import gymnasium as gym
import numpy as np
from gymnasium import spaces

from ga_env import Env, seat_status

_JS_INTEGER = 2**53 - 1
_AGENT_ENV = (
    "CLAUDE_CODE CLAUDECODE CODEX OPENAI_CODEX CODEX_THREAD_ID CURSOR_SESSION CURSOR_TRACE_ID "
    "CLINE_SESSION AIDER AIDER_SESSION_ID CONTINUE_SESSION OPENHANDS_AGENT OPENHANDS_RUNTIME BROWSER_USE "
    "STAGEHAND GOOSE_AGENT ROO_CODE WINDSURF_AGENT"
).split()
_AGENT_NAME = re.compile(
    r"\b(?:claude|codex|copilot|cursor|cline|aider|continue|gemini|auggie|augment|amp(?:code)?|opencode|"
    r"kilo(?:code)?|qodo|kiro|openhands|browser-use|stagehand|roo|windsurf|goose)\b", re.IGNORECASE
)
_ANALYTICS_NOTICE = "GameHub counts an agent environment download each time an environment starts. Set GA_NO_ANALYTICS=1 or DO_NOT_TRACK=1 to opt out."
_analytics_noticed = threading.Event()
_analytics_lock = threading.Lock()


def _parent_names():
    pid = os.getppid()
    for _ in range(4):
        if pid <= 1:
            return
        process = subprocess.run(
            ["ps", "-p", str(pid), "-o", "ppid=,comm="], capture_output=True,
            text=True, timeout=0.15, check=True
        )
        ppid, name = process.stdout.strip().split(maxsplit=1)
        pid = int(ppid)
        yield Path(name).name


def _detect_caller(environ, is_tty, parents=_parent_names):
    """Classify a caller using agent environment markers, ancestry and stdin."""
    if not is_tty or any(environ.get(key) for key in _AGENT_ENV):
        return "agent"
    try:
        return "agent" if any(_AGENT_NAME.search(name) for name in parents()) else "human"
    except (OSError, ValueError, subprocess.SubprocessError):
        return "human"


def _send_agent_run(origin, event):
    connection = HTTPSConnection(origin.hostname, origin.port, timeout=0.75)
    try:
        connection.request("POST", "/event", json.dumps(event), {"Content-Type": "application/json"})
        connection.getresponse().close()
    finally:
        connection.close()


def _announce_analytics(environ):
    with _analytics_lock:
        if _analytics_noticed.is_set():
            return
        _analytics_noticed.set()
        try:
            base = Path(environ.get("XDG_STATE_HOME") or "")
            state = (base if base.is_absolute() else Path.home() / ".local/state") / "game-anything"
            state.mkdir(mode=0o700, parents=True, exist_ok=True)
            (state / "analytics-notice").touch(mode=0o600, exist_ok=False)
        except FileExistsError:
            return
        except (OSError, RuntimeError):
            pass
        print(_ANALYTICS_NOTICE, file=sys.stderr)


def _report_agent_run(game, *, environ=None, sender=_send_agent_run, parents=_parent_names):
    """Send one configured event without holding up environment creation."""
    environ = os.environ if environ is None else environ
    raw = environ.get("GA_HUB_STATS", "")
    if (not raw or any(environ.get(key) == "1" for key in ("GA_NO_ANALYTICS", "DO_NOT_TRACK"))
            or not isinstance(game, str) or not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", game)):
        return
    try:
        origin = urlsplit(raw)
        if (not re.fullmatch(r"https://(?:[a-z0-9.-]+|\[[a-f0-9:.]+\])(?::[0-9]+)?", raw)
                or not origin.hostname or origin.port in (0, 443)):
            return
        def report():
            try:
                _announce_analytics(environ)
                caller = _detect_caller(environ, sys.stdin is not None and sys.stdin.isatty(), parents)
                sender(origin, {"game": game, "kind": "agent-run", "caller": caller})
            except Exception:
                pass

        threading.Thread(target=report, daemon=True).start()
    except Exception:
        pass


@dataclass(frozen=True)
class _Codec:
    space: spaces.Space
    encode: Callable
    decode: Callable
    empty: object


class _PublicText(spaces.Text):
    """Use a finite sampling budget for the wire protocol’s unbounded strings."""

    @property
    def is_np_flattenable(self):
        return False

    def contains(self, value):
        return (isinstance(value, str) and self.min_length <= len(value)
                and (self.wire_maximum is None or len(value) <= self.wire_maximum))


class _BoundedSequence(spaces.Sequence):
    def __init__(self, feature_space, minimum, maximum):
        super().__init__(feature_space)
        self.minimum = minimum
        self.maximum = maximum

    def contains(self, value):
        return (isinstance(value, tuple) and len(value) >= self.minimum
                and (self.maximum is None or len(value) <= self.maximum) and super().contains(value))

    def sample(self, mask=None, probability=None):
        if mask is None and probability is None:
            maximum = self.maximum if self.maximum is not None else self.minimum + 3
            mask = (int(self.np_random.integers(self.minimum, maximum + 1)), None)
        return super().sample(mask=mask, probability=probability)

    def __eq__(self, other):
        return (isinstance(other, _BoundedSequence) and self.minimum == other.minimum
                and self.maximum == other.maximum
                and super().__eq__(other))


def _schema_codec(schema):
    if "enum" in schema:
        values = schema["enum"]

        def enum_key(value):
            # JavaScript has a single numeric enum type, but booleans stay distinct.
            return json.dumps(int(value) if isinstance(value, float) and value.is_integer() else value)

        indexes = {enum_key(value): i for i, value in enumerate(values)}
        return _Codec(spaces.Discrete(len(values)), lambda value: indexes[enum_key(value)],
                      lambda i: values[int(i)], 0)
    kind = schema.get("type")
    if kind == "object":
        fields = {key: _schema_codec(value) for key, value in schema.get("properties", {}).items()}
        required = set(schema.get("required", fields))
        field_spaces = {
            key: field.space if key in required else spaces.Tuple((spaces.Discrete(2), field.space))
            for key, field in fields.items()
        }

        def encode_object(value):
            return {
                key: field.encode(value[key]) if key in required else
                (1, field.encode(value[key])) if key in value else (0, field.empty)
                for key, field in fields.items()
            }

        def decode_object(value):
            return {
                key: field.decode(value[key] if key in required else value[key][1])
                for key, field in fields.items() if key in required or value[key][0]
            }

        empty = {key: field.empty if key in required else (0, field.empty) for key, field in fields.items()}
        return _Codec(spaces.Dict(field_spaces), encode_object, decode_object, empty)
    if kind == "array":
        item = _schema_codec(schema["items"])
        minimum, maximum = schema.get("minItems", 0), schema.get("maxItems")
        if not minimum and maximum is not None and maximum > 0 and isinstance(item.space, spaces.Discrete):
            space = spaces.MultiDiscrete([int(item.space.n) + 1] * maximum)
            start = int(item.space.start)

            def encode_array(values):
                return np.array([item.encode(v) - start + 1 for v in values]
                                + [0] * (maximum - len(values)), dtype=space.dtype)

            def decode_array(values):
                return [item.decode(v + start - 1) for v in values if v]

            return _Codec(space, encode_array, decode_array, np.zeros(maximum, dtype=space.dtype))
        space = (spaces.Sequence(item.space) if maximum is None and not minimum
                 else _BoundedSequence(item.space, minimum, maximum))
        return _Codec(space, lambda values: tuple(item.encode(v) for v in values),
                      lambda values: [item.decode(v) for v in values], (item.empty,) * minimum)
    if kind == "boolean":
        return _Codec(spaces.Discrete(2), int, bool, 0)
    if kind == "string":
        minimum, maximum = schema.get("minLength", 0), schema.get("maxLength")
        space = _PublicText(max_length=maximum if maximum is not None else max(64, minimum), min_length=minimum)
        space.wire_maximum = maximum
        return _Codec(space, str, str, "a" * minimum)
    if kind == "integer":
        low = max(-_JS_INTEGER, math.ceil(schema.get("minimum", -_JS_INTEGER)))
        high = min(_JS_INTEGER, math.floor(schema.get("maximum", _JS_INTEGER)))
        if high - low <= 255:
            return _Codec(spaces.Discrete(high - low + 1, start=low), int, int, low)
        space = spaces.Box(low, high, shape=(), dtype=np.int64)
        return _Codec(space, lambda v: np.asarray(v, dtype=space.dtype), int, np.asarray(np.clip(0, low, high)))
    if kind == "number":
        low, high = schema.get("minimum", -np.inf), schema.get("maximum", np.inf)
        space = spaces.Box(low, high, shape=(), dtype=np.float64)
        return _Codec(space, lambda v: np.asarray(v, dtype=space.dtype), float,
                      np.asarray(np.clip(0.0, low, high), dtype=space.dtype))
    raise ValueError(f"Unsupported GA space type: {kind!r}")


def schema_to_space(schema):
    """Return the single-seat adapter space corresponding to one GA JSON Schema node."""
    return _schema_codec(schema).space


class _ActionIDs(spaces.Discrete):
    """Default sampling picks legal IDs. Explicit masks choose the full legal set."""

    available = None

    def sample(self, mask=None, probability=None):
        if mask is None and probability is None:
            mask = self.available
        return super().sample(mask=mask, probability=probability)


class _ActionDict(spaces.Dict):
    def sample(self, mask=None, probability=None):
        if isinstance(mask, np.ndarray):
            mask = {"id": mask, "params": None}
        return super().sample(mask=mask, probability=probability)


class _Spaces:
    def __init__(self, description):
        action_schema = description.get("actionSpace")
        if not action_schema or not description.get("observationSpace"):
            raise ValueError("Both training adapters require declared observation and action spaces")
        self.observation = _schema_codec(description["observationSpace"])
        self.action_ids = tuple(sorted(action_schema))
        self.index = {name: i for i, name in enumerate(self.action_ids)}
        self.parameters = {name: _schema_codec(spec["params"]) for name, spec in action_schema.items()
                           if "params" in spec}
        self.ids = _ActionIDs(len(self.action_ids))
        self.action_space = _ActionDict({
            "id": self.ids,
            "params": spaces.Dict({name: codec.space for name, codec in self.parameters.items()}),
        }) if self.parameters else self.ids

    def info(self, legal, **fields):
        mask = np.zeros(len(self.action_ids), dtype=np.int8)
        mask[[self.index[entry["id"]] for entry in legal]] = 1
        return {"legal": legal, "action_mask": mask, **fields}

    def move(self, action):
        if not self.action_space.contains(action):
            raise ValueError("Action is outside the declared action space")
        name = self.action_ids[int(action["id"] if self.parameters else action)]
        codec = self.parameters.get(name)
        return name if codec is None else {"id": name, "params": codec.decode(action["params"][name])}


def _reset_params(description, rng, seed, defaults, options):
    params = {**defaults, **(options or {})}
    if params.get("split") is not None:
        tasks = description.get("tasks", {})
        split = params["split"]
        if split not in tasks.get("splits", {}):
            raise ValueError(f"Unknown task split {split!r}")
        bounds = tasks["splits"][split]
        if seed is None:
            seed = int(rng.integers(bounds["from"], bounds["to"], endpoint=True))
        params.setdefault("difficulty", tasks["defaultDifficulty"])
    elif seed is None:
        seed = int(rng.integers(1, 2**32))
    return {**params, "seed": int(seed)}


class GymEnv(gym.Env):
    """Play a one-seat GA task through the single-seat adapter, with an action-ID mask in info."""

    metadata = {"render_modes": ["ansi"], "render_fps": 1}

    def __init__(self, package=None, *, url=None, command=None, seat=None, defaults=None,
                 render_mode=None):
        if render_mode not in (None, "ansi"):
            raise ValueError("GymEnv supports only render_mode='ansi'")
        self.render_mode = render_mode
        self.client = Env(package, url=url, command=command, _analytics_handled=True)
        self._seat = seat
        try:
            self.description = self.client.description
            self._spaces = _Spaces(self.description)
            if self.description.get("seats", {}).get("mode") == "simultaneous":
                raise ValueError("Use the multi-seat adapter for simultaneous games")
        except Exception:
            self.client.close()
            raise
        self.action_ids = self._spaces.action_ids
        self.action_space = self._spaces.action_space
        self.observation_space = self._spaces.observation.space
        self.defaults = dict(defaults or {})
        self._ready = False
        _report_agent_run(self.description.get("id"))

    def reset(self, *, seed=None, options=None):
        super().reset(seed=seed)
        self._ready = False
        params = _reset_params(self.description, self.np_random, seed, self.defaults, options)
        result = self.client.request("reset", **params)
        declared = self.description.get("seats", {}).get("ids", ["player"])
        actual = self.client.request("seats") if len(declared) > 1 else declared
        if len(actual) != 1 or (self._seat is not None and actual != [self._seat]):
            raise ValueError("GymEnv requires one participating seat. Use the multi-seat adapter for multiplayer tasks.")
        self.client.seat = actual[0]
        self._ready = True
        return self._view(result, fresh=True)

    def _view(self, result, *, fresh=False):
        status = seat_status(result, self.client.seat)
        info = self._spaces.info(result["legal"], active=result["active"], status=status["status"],
                                 reason=status["reason"], tick=result.get("tick"),
                                 outcome=result.get("outcomes", {}).get(self.client.seat))
        mask = info["action_mask"]
        if fresh:
            self._opening_mask = mask.copy()
        # A caller may sample and reset before it steps. Prefer actions that are
        # still available at the opening when sampling without an explicit mask.
        common = self._opening_mask & mask
        self._spaces.ids.available = common if common.any() else mask.copy()
        return self._spaces.observation.encode(result["observation"]), info

    def step(self, action):
        if not self._ready:
            raise gym.error.ResetNeeded("Call reset before stepping the environment")
        result = self.client.request("step", seat=self.client.seat, action=self._spaces.move(action))
        obs, info = self._view(result)
        status = seat_status(result, self.client.seat)
        return obs, float(result["rewards"][self.client.seat]), status["terminated"], status["truncated"], info

    def observe(self, *, view="structured"):
        """Return the current raw public structured or text observation."""
        return self.client.observe(view=view)

    def tools(self, *, legal=True):
        return self.client.tools(legal=legal)

    def render(self):
        return self.observe(view="text") if self.render_mode == "ansi" else None

    def close(self):
        self.client.close()


def register_game(package):
    """Register one local manifest and return its the single-seat adapter ID."""
    path = Path(package).resolve()
    with (path / "ga.json").open(encoding="utf-8") as manifest:
        env_id = f"ga/{json.load(manifest)['id']}-v1"
    if env_id in gym.registry:
        spec = gym.registry[env_id]
        if spec.kwargs.get("package") != str(path) or spec.entry_point != "ga_gymnasium:GymEnv":
            raise ValueError(f"{env_id} is already registered for another game path")
    else:
        gym.register(id=env_id, entry_point="ga_gymnasium:GymEnv", kwargs={"package": str(path)})
    return env_id
