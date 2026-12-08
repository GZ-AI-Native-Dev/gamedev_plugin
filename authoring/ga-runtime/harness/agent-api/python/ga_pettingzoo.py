"""the multi-seat adapter adapters for turn-based and simultaneous GA seats."""

from gymnasium.utils.seeding import np_random
from pettingzoo import AECEnv as PettingZooAECEnv
from pettingzoo import ParallelEnv as PettingZooParallelEnv
from pettingzoo.utils.conversions import parallel_to_aec

from ga_env import Env, seat_status
from ga_gymnasium import _reset_params, _Spaces


class _Seats:
    metadata = {"name": "game-anything-v1", "render_modes": []}
    render_mode = None

    def __init__(self, package=None, *, url=None, command=None, defaults=None):
        super().__init__()
        self.client = Env(package, url=url, command=command)
        try:
            self.description = self.client.description
            seats = self.description.get("seats", {})
            self.possible_agents = list(seats.get("ids", ["player"]))
            if len(self.possible_agents) < 2 or seats.get("mode", "turn") != self.mode:
                raise ValueError(f"Adapter requires a multi-seat {self.mode} environment")
            self._spaces = {seat: _Spaces(self.description) for seat in self.possible_agents}
        except Exception:
            self.client.close()
            raise
        self.defaults = dict(defaults or {})
        self.action_ids = self._spaces[self.possible_agents[0]].action_ids
        self.agents = []
        self._rng = None

    def _reset(self, seed, options):
        if seed is not None or self._rng is None:
            self._rng, _ = np_random(seed)
        params = _reset_params(self.description, self._rng, seed, self.defaults, options)
        view = self.client.request("reset", **params)
        self.agents = self.client.request("seats")
        return view

    def action_space(self, agent):
        return self._spaces[agent].action_space

    def observation_space(self, agent):
        return self._spaces[agent].observation.space

    def observe(self, agent):
        return self._spaces[agent].observation.encode(self.client.request("observe", seat=agent))

    def _observations(self, view, seats):
        return {seat: self._spaces[seat].observation.encode(view["observation"])
                if seat == view["seat"] else self.observe(seat) for seat in seats}

    def _infos(self, view):
        active = view["active"]
        return {
            seat: self._spaces[seat].info(
                view["legal"] if seat == view["seat"] else
                self.client.request("legal", seat=seat) if seat in active else [],
                status=seat_status(view, seat)["status"], reason=seat_status(view, seat)["reason"],
                tick=view.get("tick"), outcome=view.get("outcomes", {}).get(seat),
            ) for seat in self.agents
        }

    def render(self):
        return None

    def close(self):
        self.client.close()


class AECEnv(_Seats, PettingZooAECEnv):
    """Expose each rules-selected turn and accumulate rewards until the seat acts."""

    mode = "turn"
    metadata = {**_Seats.metadata, "is_parallelizable": False}

    def reset(self, seed=None, options=None):
        view = self._reset(seed, options)
        self._skip_agent_selection = None
        self.agent_selection = view["active"][0] if view["active"] else self.agents[0]
        self.rewards = dict.fromkeys(self.agents, 0.0)
        self._cumulative_rewards = dict(self.rewards)
        self.terminations = {seat: seat_status(view, seat)["terminated"] for seat in self.agents}
        self.truncations = {seat: seat_status(view, seat)["truncated"] for seat in self.agents}
        self.infos = self._infos(view)

    def step(self, action):
        agent = self.agent_selection
        if self.terminations[agent] or self.truncations[agent]:
            return self._was_dead_step(action)
        view = self.client.request("step", seat=agent, action=self._spaces[agent].move(action))
        self._cumulative_rewards[agent] = 0.0
        self.rewards = {seat: view["rewards"][seat] for seat in self.agents}
        self.terminations = {seat: seat_status(view, seat)["terminated"] for seat in self.agents}
        self.truncations = {seat: seat_status(view, seat)["truncated"] for seat in self.agents}
        self.infos = self._infos(view)
        self._accumulate_rewards()
        if view["active"]:
            self.agent_selection = view["active"][0]
        if any(self.terminations.values()) or any(self.truncations.values()):
            self._deads_step_first()


class ParallelEnv(_Seats, PettingZooParallelEnv):
    """Resolve each simultaneous round with one atomic GA step."""

    mode = "simultaneous"
    metadata = {**_Seats.metadata, "is_parallelizable": True}

    def _infos(self, view):
        infos = super()._infos(view)
        for seat, info in infos.items():
            self._spaces[seat].ids.available = info["action_mask"].copy()
        return infos

    def reset(self, seed=None, options=None):
        view = self._reset(seed, options)
        if not view["active"]:
            self.agents = []
        return self._observations(view, self.agents), self._infos(view)

    def step(self, actions):
        if not self.agents:
            raise ValueError("Episode has ended. Call reset before acting.")
        view = self.client.step_moves({seat: self._spaces[seat].move(action) for seat, action in actions.items()})
        obs, infos = self._observations(view, self.agents), self._infos(view)
        rewards = {seat: view["rewards"][seat] for seat in self.agents}
        ended = {seat: seat_status(view, seat)["terminated"] for seat in self.agents}
        truncated = {seat: seat_status(view, seat)["truncated"] for seat in self.agents}
        self.agents = [seat for seat in self.agents if not (ended[seat] or truncated[seat])]
        return obs, rewards, ended, truncated, infos


def aec_env(package=None, *, url=None, command=None, defaults=None, mode=None):
    """Return an AEC view of a turn game or a simultaneous game."""
    if mode is None:
        if package is not None:
            import json
            from pathlib import Path

            with (Path(package) / "ga.json").open(encoding="utf-8") as manifest:
                mode = json.load(manifest).get("env", {}).get("seats", {}).get("mode", "turn")
        else:
            raise ValueError("Specify mode='turn' or 'simultaneous' with url= or command=")
    transport = {"url": url, "command": command, "defaults": defaults}
    if mode == "turn":
        return AECEnv(package, **transport)
    if mode == "simultaneous":
        return parallel_to_aec(ParallelEnv(package, **transport))
    raise ValueError(f"Unknown seats mode {mode!r}")


def parallel_env(package=None, **kwargs):
    """Return a Parallel view for games with simultaneous moves."""
    return ParallelEnv(package, **kwargs)
