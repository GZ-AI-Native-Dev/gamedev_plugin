"""BS.1770-5 Annexes 1 and 2 for mono or stereo PCM at 48 kHz."""

import math

import numpy as np

RATE = 48_000
_STAGES = (
    ([1.53512485958697, -2.69169618940638, 1.19839281085285], [-1.69065929318241, 0.73248077421585]),
    ([1., -2., 1.], [-1.99004745483398, 0.99007225036621]),
)
# Annex 2 specifies four FIR phases, with phases 2 and 3 reversed from 1 and 0.
_PHASE_0 = [28, 180, -322, 544, -974, 2250, 15928, -1676, 780, -436, 244, -136]
_PHASE_1 = [-478, 480, -848, 1460, -2728, 7620, 12776, -3282, 1664, -954, 542, -310]
_PHASES = np.array([_PHASE_0, _PHASE_1, _PHASE_1[::-1], _PHASE_0[::-1]]) / 16384


def _biquad(channel, numerator, feedback):
    # Vectorize the feedforward leg. Each feedback sample needs the previous two.
    values = np.convolve(channel, numerator, mode="full")[:channel.size].tolist()
    a1, a2 = feedback
    last = previous = 0.0
    for i, value in enumerate(values):
        current = value - a1 * last - a2 * previous
        values[i] = current
        previous, last = last, current
    return np.asarray(values)


def _window_powers(channels, frames, hop):
    if not channels or channels[0].size < frames:
        return np.empty(0)
    rows = (np.lib.stride_tricks.sliding_window_view(channel, frames)[::hop] for channel in channels)
    return sum(row.mean(axis=1) for row in rows)


def _weighted(channels, sample_rate):
    if sample_rate != RATE:
        raise ValueError("BS.1770 K-weighting needs 48 kHz PCM")
    for channel in channels:
        signal = np.asarray(channel, dtype=np.float64)
        for numerator, feedback in _STAGES if signal.size else ():
            signal = _biquad(signal, numerator, feedback)
        yield np.square(signal)


def _to_lufs(power):
    return -0.691 + 10 * math.log10(power) if power > 0 else -math.inf


def _gated(powers):
    audible = powers[powers > 10 ** ((-70 + .691) / 10)]
    if not audible.size:
        return -math.inf
    relative = audible[audible > audible.mean() / 10]
    return _to_lufs(relative.mean()) if relative.size else -math.inf


def integrated(channels, sample_rate=RATE):
    """Return 400 ms block loudness with absolute and relative gates."""
    return _gated(_window_powers(list(_weighted(channels, sample_rate)), 19_200, 4_800))


def momentary_max(channels, sample_rate=RATE):
    """Return the loudest 400 ms window with 100 ms hops."""
    return _to_lufs(_window_powers(list(_weighted(channels, sample_rate)), 19_200, 4_800).max(initial=0))


def _sample_amplitude(channels):
    return max((np.abs(channel).max(initial=0) for channel in channels), default=0)


def sample_peak(channels):
    """Return the maximum sample amplitude in dBFS."""
    peak = _sample_amplitude(channels)
    return 20 * math.log10(peak) if peak > 0 else -math.inf


def true_peak(channels):
    """Return the maximum sample or interpolated peak in dBTP."""
    interpolated = (np.abs(np.convolve(channel, phase)).max() for channel in channels if len(channel) for phase in _PHASES)
    peak = max(_sample_amplitude(channels), max(interpolated, default=0))
    return 20 * math.log10(peak) if peak > 0 else -math.inf


def measure(channels, sample_rate=RATE):
    """Return all five readings from the same mono or stereo capture."""
    weighted = list(_weighted(channels, sample_rate))
    moments = _window_powers(weighted, 19_200, 4_800)
    short = _window_powers(weighted, 144_000, 48_000)
    return dict(lufs=_gated(moments), momentary=_to_lufs(moments.max(initial=0)),
                shortTerm=_to_lufs(short.max(initial=0)), peakDBFS=sample_peak(channels),
                dBTP=true_peak(channels))
