import math

import numpy as np
import pytest

from ga_harness.audio.loudness import RATE, integrated, measure, momentary_max, sample_peak, true_peak


def test_reference_sine():
    sine = (.1 * np.sin(2 * np.pi * 997 * np.arange(RATE * 5) / RATE)).astype(np.float32)
    channels = [sine]
    assert integrated(channels) == pytest.approx(-23.01, abs=.01)
    assert momentary_max(channels) == pytest.approx(-23.01, abs=.01)
    assert measure(channels)["shortTerm"] == pytest.approx(-23.01, abs=.01)
    assert sample_peak(channels) == pytest.approx(-20, abs=.01)
    assert true_peak(channels) == pytest.approx(-19.99, abs=.01)


def test_silence_and_short_capture():
    assert set(measure(np.zeros((2, RATE))).values()) == {-math.inf}
    short = measure([[.5]])
    assert short["lufs"] == short["momentary"] == short["shortTerm"] == -math.inf
    assert short["peakDBFS"] == short["dBTP"] == pytest.approx(-6.0206)
