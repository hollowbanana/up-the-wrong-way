#!/usr/bin/env python3
"""
Synthesizes deterministic residential soundscape loops and subtle ambient SFX
for Region 04: THE WRONG NEIGHBORHOOD (open-air wind, distant electrical hum,
distant dog bark, empty-house settling creak / chime, and asphalt shingle footsteps).
"""
import os
import wave
import numpy as np

SR = 24000
OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "assets", "audio")
os.makedirs(OUT_DIR, exist_ok=True)


def save_wav(filename: str, samples: np.ndarray) -> None:
    path = os.path.join(OUT_DIR, filename)
    peak = np.max(np.abs(samples))
    if peak > 0.94:
        samples = samples * (0.94 / peak)
    pcm = np.clip(samples * 32767.0, -32768, 32767).astype(np.int16)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())
    print(f"Wrote {filename} ({len(pcm) / SR:.2f}s)")


def lowpass(x: np.ndarray, cutoff_hz: float) -> np.ndarray:
    alpha = min(1.0, (2.0 * np.pi * cutoff_hz) / (SR + 2.0 * np.pi * cutoff_hz))
    y = np.zeros_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc += alpha * (x[i] - acc)
        y[i] = acc
    return y


def build_neighborhood_wind():
    """Seamless 7.0s open-air high-altitude residential breeze (lighter, wider than industrial wind)."""
    dur = 7.0
    n = int(SR * dur)
    t = np.arange(n) / SR
    rng = np.random.default_rng(501)
    noise = rng.standard_normal(n)
    # Soft airy bandpass: 180Hz..1100Hz
    lp_hi = lowpass(noise, 1100.0)
    lp_lo = lowpass(noise, 180.0)
    breeze = lp_hi - lp_lo
    # Gentle gust swell (1 cycle per 7s) + subtle power-line whistle
    swell = 0.72 + 0.28 * np.sin(2 * np.pi * (1.0 / dur) * t)
    whistle = (
        0.04 * np.sin(2 * np.pi * 412.0 * t + 0.6 * np.sin(2 * np.pi * (2.0 / dur) * t))
        * (0.5 + 0.5 * np.sin(2 * np.pi * (1.0 / dur) * t + 1.1))
    )
    sig = breeze * swell * 0.42 + whistle
    fade = int(SR * 0.25)
    w = np.linspace(0, 1, fade)
    sig[:fade] = sig[:fade] * w + sig[-fade:] * (1 - w)
    save_wav("amb_neighborhood_wind.wav", sig * 0.55)


def build_electrical_hum():
    """Seamless 5.0s distant telephone pole transformer & overhead power-line hum (60/120/180Hz)."""
    dur = 5.0
    n = int(SR * dur)
    t = np.arange(n) / SR
    hum = (
        0.34 * np.sin(2 * np.pi * 60.0 * t)
        + 0.28 * np.sin(2 * np.pi * 120.0 * t + 0.35)
        + 0.14 * np.sin(2 * np.pi * 180.0 * t + 1.1)
        + 0.06 * np.sin(2 * np.pi * 240.0 * t + 0.7)
        + 0.03 * np.sin(2 * np.pi * 360.0 * t)
    )
    # Subtle slow voltage drift (1 cycle per 5s)
    mod = 0.88 + 0.12 * np.sin(2 * np.pi * (1.0 / dur) * t)
    rng = np.random.default_rng(502)
    crackle = lowpass(rng.standard_normal(n), 1800.0) * 0.025
    sig = hum * mod * 0.48 + crackle
    save_wav("amb_electrical_hum.wav", sig)


def build_dog_bark():
    """Distant muffled suburban dog double-bark echoing across empty suspended streets."""
    dur = 2.4
    n = int(SR * dur)
    t = np.arange(n) / SR
    rng = np.random.default_rng(503)
    out = np.zeros(n)

    def add_bark(t0: float, f_start: float, f_end: float, amp: float):
        mask = (t >= t0) & (t < t0 + 0.22)
        lt = t[mask] - t0
        # Formant-like nasal bark envelope
        env = np.sin(np.pi * (lt / 0.22)) ** 1.3 * np.exp(-lt * 4.5)
        freq = f_start + (f_end - f_start) * (lt / 0.22)
        phase = 2 * np.pi * np.cumsum(freq) / SR
        tone = (
            0.55 * np.sin(phase)
            + 0.32 * np.sin(phase * 2.02)
            + 0.18 * np.sin(phase * 3.05)
        )
        breath = rng.standard_normal(len(lt)) * 0.18
        out[mask] += (tone + breath) * env * amp

    add_bark(0.08, 395.0, 265.0, 0.75)
    add_bark(0.46, 420.0, 275.0, 0.68)

    # Lowpass to make it feel genuinely distant & atmospheric
    muffled = lowpass(out, 980.0)
    # Soft open-air suburban echo
    wet = muffled.copy()
    for delay_s, gain in [(0.26, 0.32), (0.58, 0.16), (0.95, 0.08)]:
        d = int(delay_s * SR)
        if d < n:
            wet[d:] += muffled[: n - d] * gain
    save_wav("amb_dog_bark.wav", wet * 0.65)


def build_house_noise():
    """Subtle distant empty-house settling creak + faint hollow porch chime."""
    dur = 2.8
    n = int(SR * dur)
    t = np.arange(n) / SR
    # Soft wood house-frame settle
    creak_t = np.clip(t - 0.12, 0, None)
    creak_env = np.where((t >= 0.12) & (t < 0.95), np.sin(np.pi * np.clip((t - 0.12) / 0.83, 0, 1)), 0.0)
    creak_freq = 148.0 - 24.0 * np.clip((t - 0.12) / 0.83, 0, 1)
    creak = (
        0.38 * np.sin(2 * np.pi * creak_freq * creak_t)
        + 0.22 * np.sin(2 * np.pi * creak_freq * 2.13 * creak_t)
    ) * creak_env

    # Faint distant porch wind chime (two soft metallic tubes)
    chime1 = np.where(t >= 0.65, np.sin(2 * np.pi * 784.0 * (t - 0.65)) * np.exp(-(t - 0.65) * 2.1), 0.0) * 0.16
    chime2 = np.where(t >= 0.92, np.sin(2 * np.pi * 988.0 * (t - 0.92)) * np.exp(-(t - 0.92) * 2.3), 0.0) * 0.14
    sig = lowpass(creak, 650.0) + chime1 + chime2
    save_wav("amb_house_noise.wav", sig * 0.68)


def build_footstep_shingles():
    """Gritty, slightly hollow boot step on weathered asphalt roof shingles."""
    dur = 0.24
    n = int(SR * dur)
    t = np.arange(n) / SR
    rng = np.random.default_rng(504)
    noise = rng.standard_normal(n)
    # Granular grit scrape + muted hollow roof-deck thump
    grit = (lowpass(noise, 2600.0) - lowpass(noise, 720.0)) * np.exp(-t * 36.0) * 0.58
    thump = (
        0.42 * np.sin(2 * np.pi * (128.0 * np.exp(-t * 14.0) + 64.0) * t) * np.exp(-t * 28.0)
        + 0.18 * np.sin(2 * np.pi * 215.0 * t) * np.exp(-t * 34.0)
    )
    sig = grit + thump
    save_wav("footstep_shingles.wav", sig * 0.78)


if __name__ == "__main__":
    build_neighborhood_wind()
    build_electrical_hum()
    build_dog_bark()
    build_house_noise()
    build_footstep_shingles()
