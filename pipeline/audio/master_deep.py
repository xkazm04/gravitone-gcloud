"""The `deep` master chain: recipe deep-1, the owner's default since 2026-11-24.

tone-1 (master_tone.py) with the D4 "dolby" stages on top. The owner auditioned seven variants of "Names Held Fast"
level-matched at -14 LUFS (D1..D5 beside tone-1 and the retired uni-2) and picked D4, kept on top of tone-1's
house-genre correction. Like tone-1 it has NO compressor, NO limiter and NO minimum-phase filter (the uni-* lesson,
master_tone.py's docstring): every filter is a symmetric linear-phase FIR or zero-phase, and the level is one static
gain stopped at the true-peak ceiling.

  1. tone-1's correction toward the target shape, PLUS a fixed `deep` curve (a low shelf of `depthDb` at `depthHz`,
     a bell of `mudDb` at `mudHz`, a high shelf of `airDb` at `airHz`) - both in dB, summed, so ONE linear-phase FIR
     on every channel;
  2. mid/side: the side channel's lows removed below `monoBelowHz` (the bass sits in the middle) and its highs
     lifted `sideAirDb` from `sideAirHz` - one linear-phase FIR on the side only;
  3. bass harmonics: the `harmLoHz`-`harmHiHz` band soft-saturated (tanh, 4x oversampled, so nothing folds back),
     only the harmonics above the band kept, and added at `harmMix` - weight that a small speaker can reproduce;
  4. one static gain to the target loudness, stopped at the ceiling (as tone-1).

Measured on Names Held Fast (2026-11-24, D4 against the gain-only control, level-matched): low 20-150 Hz +1.5 dB,
150-500 Hz -1.8 dB, air +2.0 dB, true peak -2.5 dBTP, width -0.6 dB (the mono low end outweighs the side lift: the
image is a little more centred, which the owner kept knowingly).
"""

import numpy as np

import loudness
import master_tone


def _curve_db(f, a, b, kind):
    """A smooth 4th-order shelf (a = corner Hz, b = dB) or a log-gaussian bell (a = centre Hz, b = dB, 0.8 oct)."""
    if kind == "low":
        return b / (1 + (f / a) ** 4)
    if kind == "high":
        return b / (1 + (a / f) ** 4)
    return b * np.exp(-0.5 * (np.log2(f / a) / 0.8) ** 2)


def _fir(db_of, rate, taps):
    """A symmetric FIR with |H(f)| = 10^(db_of(f)/20), on a log grid from 20 Hz."""
    from scipy.signal import firwin2

    fgrid = np.geomspace(20.0, rate / 2 * 0.999, 2048)
    cdb = db_of(fgrid)
    freq = np.concatenate([[0.0], fgrid / (rate / 2), [1.0]])
    gain = np.concatenate([[10 ** (cdb[0] / 20)], 10 ** (cdb / 20), [10 ** (cdb[-1] / 20)]])
    return firwin2(taps, freq, gain, window="hann")


def _tone_db(corr, row):
    """tone-1's per-band correction (interpolated, 1/3-octave smoothed as master_tone does) plus the deep curve."""
    def db(f):
        c = np.interp(np.log(f), np.log(master_tone.CENTRES), corr, left=0.0, right=0.0)
        k = np.exp(-0.5 * (np.log2(f)[:, None] - np.log2(f)[None, :]) ** 2 / (1 / 3.0) ** 2)
        c = (k @ c) / k.sum(axis=1)
        return (c + _curve_db(f, row["depthHz"], row["depthDb"], "low")
                + _curve_db(f, row["mudHz"], row["mudDb"], "bell")
                + _curve_db(f, row["airHz"], row["airDb"], "high"))
    return db


def _side_db(row):
    def db(f):
        return -40.0 / (1 + (f / row["monoBelowHz"]) ** 6) + row["sideAirDb"] / (1 + (row["sideAirHz"] / f) ** 2)
    return db


def harmonics(x, rate, row):
    """Step 3: x + the harmonics of its low band, at the band's own level times `harmMix`."""
    from scipy.signal import butter, resample_poly, sosfiltfilt

    lo, hi = row["harmLoHz"], row["harmHiHz"]
    band = sosfiltfilt(butter(4, [lo, hi], btype="band", fs=rate, output="sos"), x, axis=0)
    drive = row["harmDrive"]
    sat = np.tanh(resample_poly(band, 4, 1, axis=0) * drive) / np.tanh(drive)
    sat = resample_poly(sat, 1, 4, axis=0)[: x.shape[0]]
    added = sosfiltfilt(butter(4, hi * 1.2, btype="highpass", fs=rate, output="sos"), sat, axis=0)
    scale = 2.0 * float(np.std(band)) / (float(np.std(sat)) + 1e-12)
    return x + row["harmMix"] * scale * added


def apply(x, rate, row, target=None):
    """Steps 1-4; the same answer as master_tone.apply: (float64 master, correction dB per band, gain dB, stopped)."""
    from scipy.signal import oaconvolve

    x = x.astype(np.float64)
    corr = master_tone.correction_db(master_tone.third_octave_shape(x, rate),
                                     master_tone.target_shape(row["target"]) if target is None else target, row)
    h = _fir(_tone_db(corr, row), rate, row["taps"])
    y = np.stack([oaconvolve(x[:, c], h, mode="same") for c in range(x.shape[1])], axis=1)
    if y.shape[1] == 2:
        hs = _fir(_side_db(row), rate, row["taps"])
        mid, side = (y[:, 0] + y[:, 1]) / 2, (y[:, 0] - y[:, 1]) / 2
        side = oaconvolve(side, hs, mode="same")
        y = np.stack([mid + side, mid - side], axis=1)
    y = harmonics(y, rate, row)
    if not np.all(np.isfinite(y)):
        raise ValueError("the master chain produced non-finite samples")
    start = loudness.integrated_lufs(y, rate)
    if start is None:
        raise ValueError("the source has no measurable loudness (silent, or shorter than 400 ms); nothing to master")
    g_db = row["targetLufs"] - start
    stopped = False
    tp = loudness.true_peak_db(y, rate)
    if tp is not None and tp + g_db > row["ceilingDbtp"]:
        g_db = row["ceilingDbtp"] - tp
        stopped = True
    return y * 10 ** (g_db / 20), corr, g_db, stopped
