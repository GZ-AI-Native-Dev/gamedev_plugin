"""Game-Anything transport and lazy entry points for the .py client adapters."""

import json
import os
import shutil
import subprocess
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen

_COMMAND = Path(__file__).resolve().parents[3] / "harness/cli" / "lib" / "commands-env.mjs"


def _local_command(package):
    if (root := os.environ.get("GA_REPO_ROOT")) is not None:
        return ["node", str(Path(root) / "harness/cli" / "lib" / "commands-env.mjs"), "env", str(package)]
    if _COMMAND.is_file():
        return ["node", str(_COMMAND), "env", str(package)]
    if shutil.which("ga"):
        return ["ga", "env", str(package)]
    raise ValueError("Set GA_REPO_ROOT, install the ga CLI, or supply command= or url=")


def __getattr__(name):
    """Keep raw JSON-Lines users independent of the optional adapters."""
    if name in {"GymEnv", "register_game"}:
        import ga_gymnasium
        return getattr(ga_gymnasium, name)
    if name in {"AECEnv", "ParallelEnv", "aec_env", "parallel_env"}:
        import ga_pettingzoo
        return getattr(ga_pettingzoo, name)
    raise AttributeError(name)


def seat_status(result, seat):
    """Read v2 seat flags with a fallback for v1 remote servers."""
    statuses = result.get("statuses", {})
    if seat in statuses:
        return statuses[seat]
    return {"status": result["status"],
            "terminated": result.get("terminated", result["status"] != "playing"),
            "truncated": result.get("truncated", False), "reason": result.get("reason")}


class Env:
    """Single-seat training client, with raw access for multiplayer hosts."""

    def __init__(self, package=None, *, url=None, command=None, seat="player", _analytics_handled=False):
        """Start a Node worker or connect to a dedicated HTTP environment."""
        if sum(value is not None for value in (package, url, command)) != 1:
            raise ValueError("Specify exactly one package, url or command")
        self.url = url
        self.seat = seat
        self._serial = 0
        self._closed = False
        self._lock = threading.Lock()
        self._process = None if url else subprocess.Popen(
            command if command is not None else _local_command(package),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            env={**os.environ, "GA_ENV_ANALYTICS_HANDLED": "1"} if _analytics_handled else None,
        )
        try:
            self.description = self.request("describe")
        except Exception:
            self._stop_process()
            raise
        self.action_space = self.description.get("actionSpace")
        self.observation_space = self.description.get("observationSpace")

    def request(self, operation, **params):
        """Send one JSON-Lines or HTTP request to this environment."""
        with self._lock:
            if self._closed:
                raise RuntimeError("Environment is closed")
            self._serial += 1
            data = json.dumps({"id": self._serial, "op": operation, "params": params})
            if self.url:
                req = Request(self.url, data=data.encode(), headers={"Content-Type": "application/json"})
                with urlopen(req, timeout=30) as response:
                    reply = json.load(response)
            else:
                try:
                    self._process.stdin.write(data + "\n")
                    self._process.stdin.flush()
                    line = self._process.stdout.readline()
                except BrokenPipeError as error:
                    raise RuntimeError("Environment worker exited") from error
                if not line:
                    raise RuntimeError("Environment worker exited")
                reply = json.loads(line)
            if reply.get("id") != self._serial:
                raise RuntimeError("Environment response id mismatch")
            if "error" in reply:
                raise ValueError(reply["error"]["message"])
            return reply["result"]

    def reset(self, *, seed=None, options=None):
        """Return (observation, info), with legal actions in info."""
        params = dict(options or {})
        if seed is not None:
            params["seed"] = seed
        result = self.request("reset", **params)
        return self._view(result)

    def _view(self, result):
        observation = result["observation"]
        legal = result["legal"]
        active = result["active"]
        if result['seat'] != self.seat:
            observation = self.observe()
            legal = self.legal()
        status = seat_status(result, self.seat)
        return observation, {"legal": legal, "active": active, "status": status["status"],
                             "reason": status["reason"], "tick": result.get("tick"),
                             "outcome": result.get("outcomes", {}).get(self.seat)}

    def step(self, action, **clock):
        """Return (observation, reward, terminated, truncated, info)."""
        result = self.request("step", action=action, seat=self.seat, **clock)
        observation, info = self._view(result)
        status = seat_status(result, self.seat)
        return observation, result["rewards"][self.seat], status["terminated"], status["truncated"], info

    def step_moves(self, moves, **clock):
        """Commit one move per seat on a simultaneous environment."""
        return self.request("step", moves=moves, **clock)

    def observe(self, *, view="structured"):
        """Return the current observation for the configured seat."""
        return self.request("observe", seat=self.seat, **({} if view == "structured" else {"view": view}))

    def tools(self, *, legal=True):
        """Return a tool-call schema for the current seat or all declared moves."""
        return self.request("tools", **({"seat": self.seat} if legal else {"legal": False}))

    def legal(self):
        """Return the current legal actions for the configured seat."""
        return self.request("legal", seat=self.seat)

    def snapshot(self):
        """Return a host checkpoint containing the private simulation state."""
        return self.request("snapshot")

    def restore(self, snapshot):
        """Restore a host checkpoint and return (observation, info)."""
        return self._view(self.request("restore", snapshot=snapshot))

    def _stop_process(self):
        if self._process is None:
            return
        self._process.stdin.close()
        try:
            self._process.wait(timeout=3)
        except subprocess.TimeoutExpired:
            self._process.kill()
            self._process.wait()
        self._process.stdout.close()

    def close(self):
        """Close the session and reap the subprocess if present."""
        if self._closed:
            return
        try:
            self.request("close")
        finally:
            self._closed = True
            self._stop_process()

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()


class VecEnv:
    """Independent subprocess environments stepped in parallel with explicit resets."""

    def __init__(self, package, count):
        """Start count independent workers for the given package."""
        if not isinstance(count, int) or count < 1:
            raise ValueError("count must be a positive integer")
        self.workers = []
        self._pool = ThreadPoolExecutor(max_workers=count)
        try:
            for _ in range(count):
                self.workers.append(Env(package))
        except Exception:
            self.close()
            raise

    def _map(self, function, values):
        if len(values) != len(self.workers):
            raise ValueError("Pass one input per worker")
        return list(self._pool.map(function, self.workers, values))

    def reset(self, *, seeds=None, options=None):
        """Return lists of observations and info dictionaries."""
        seeds = [None] * len(self.workers) if seeds is None else seeds
        paired = self._map(lambda worker, seed: worker.reset(seed=seed, options=options), seeds)
        return tuple(map(list, zip(*paired)))

    def step(self, actions):
        """Step all workers and return five lists in the single-seat adapter order."""
        return tuple(map(list, zip(*self._map(lambda worker, action: worker.step(action), actions))))

    def step_selected(self, actions):
        """Step a mapping of worker indices to actions, returning futures per worker."""
        return {index: self._pool.submit(self.workers[index].step, action)
                for index, action in actions.items()}

    def close(self):
        """Close every worker, even if one previously failed."""
        futures = [self._pool.submit(worker.close) for worker in self.workers]
        self._pool.shutdown()
        for future in futures:
            future.result()

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()
