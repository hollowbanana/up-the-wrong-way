#!/usr/bin/env python3
"""
Synthesizes deterministic industrial soundscape loops and metallic reverberation SFX
for Region 03: THE MACHINE (turbine hum, ventilation, distant mechanical impacts,
metallic reverberation clang, and reverberant industrial steel footsteps).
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
    if peak > 0.96:
        samples = samples * (0.96 / peak)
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


def build_turbine_hum():
    """Seamless 6.0s deep functioning turbine & generator hum."""
    dur = 6.0
    n = int(SR * dur)
    t = np.arange(n) / SR
    # Integer cycles per 6s for seamless looping
    base = (
        0.34 * np.sin(2 * np.pi * 52.0 * t)
        + 0.24 * np.sin(2 * np.pi * 104.0 * t + 0.4)
        + 0.14 * np.sin(2 * np.pi * 156.0 * t + 1.1)
        + 0.08 * np.sin(2 * np.pi * 78.0 * t)
    )
    # Slow turbine blade modulation (2 cycles per 6s)
    mod = 0.82 + 0.18 * np.sin(2 * np.pi * (2.0 / dur) * t)
    rng = np.random.default_rng(401)
    air = lowpass(rng.standard_normal(n), 240.0) * 0.22
    sig = (base * mod + air) * 0.55
    # Seamless crossfade edge safety
    save_wav("amb_turbine_hum.wav", sig)


def build_ventilation():
    """Seamless 5.0s hollow industrial ventilation & duct airflow."""
    dur = 5.0
    n = int(SR * dur)
    t = np.arange(n) / SR
    rng = np.random.default_rng(402)
    noise = rng.standard_normal(n)
    lp1 = lowpass(noise, 680.0)
    lp2 = lowpass(noise, 140.0)
    band = lp1 - lp2
    # Resonant duct tone
    duct = 0.09 * np.sin(2 * np.pi * 118.0 * t) + 0.05 * np.sin(2 * np.pi * 236.0 * t)
    swirl = 0.85 + 0.15 * np.sin(2 * np.pi * (1.0 / dur) * t)
    sig = (band * 0.42 + duct) * swirl
    # Seamless loop blend
    fade = int(SR * 0.15)
    w = np.linspace(0, 1, fade)
    sig[:fade] = sig[:fade] * w + sig[-fade:] * (1 - w)
    save_wav("amb_ventilation.wav", sig * 0.52)


def build_machine_impact():
    """Distant heavy pneumatic piston / mechanical hammer thud with cavern reverb."""
    dur = 2.6
    n = int(SR * dur)
    t = np.arange(n) / SR
    rng = np.random.default_rng(403)
    # Heavy low thump + metallic ring
    thump = np.sin(2 * np.pi * (68.0 * np.exp(-t * 5.0) + 28.0) * t) * np.exp(-t * 4.2)
    clang = (
        0.32 * np.sin(2 * np.pi * 184.0 * t) * np.exp(-t * 2.4)
        + 0.22 * np.sin(2 * np.pi * 312.0 * t) * np.exp(-t * 3.1)
        + 0.14 * np.sin(2 * np.pi * 498.0 * t) * np.exp(-t * 4.0)
    )
    burst = lowpass(rng.standard_normal(n), 420.0) * np.exp(-t * 14.0) * 0.45
    dry = thump * 0.65 + clang * 0.45 + burst
    # Simple multi-tap industrial chamber echo
    out = dry.copy()
    for delay_s, gain in [(0.19, 0.36), (0.41, 0.22), (0.68, 0.13), (1.02, 0.07)]:
        d = int(delay_s * SR)
        if d < n:
            out[d:] += dry[: n - d] * gain
    save_wav("amb_machine_impact.wav", out * 0.72)


def build_metal_reverb_clang():
    """Resonant distant industrial steel reverberation / girder groan."""
    dur = 2.4
    n = int(SR * dur)
    t = np.arange(n) / SR
    sig = (
        0.38 * np.sin(2 * np.pi * 224.0 * t) * np.exp(-t * 1.9)
        + 0.28 * np.sin(2 * np.pi * 367.0 * t) * np.exp(-t * 2.3)
        + 0.19 * np.sin(2 * np.pi * 589.0 * t) * np.exp(-t * 2.9)
        + 0.12 * np.sin(2 * np.pi * 842.0 * t) * np.exp(-t * 3.8)
    )
    env = np.minimum(1.0, t / 0.015)
    sig *= env
    out = sig.copy()
    for delay_s, gain in [(0.24, 0.34), (0.53, 0.18), (0.86, 0.09)]:
        d = int(delay_s * SR)
        if d < n:
            out[d:] += sig[: n - d] * gain
    save_wav("amb_metal_reverb_clang.wav", out * 0.65)


def build_footstep_steel_reverb():
    """Crisp boot step on heavy industrial catwalk grating with subtle metallic chamber tail."""
    dur = 0.36
    n = int(SR * dur)
    t = np.arange(n) / SR
    rng = np.random.default_rng(404)
    heel = lowpass(rng.standard_normal(n), 950.0) * np.exp(-t * 42.0) * 0.55
    ring = (
        0.32 * np.sin(2 * np.pi * 340.0 * t) * np.exp(-t * 16.0)
        + 0.24 * np.sin(2 * np.pi * 620.0 * t) * np.exp(-t * 22.0)
        + 0.16 * np.sin(2 * np.pi * 1120.0 * t) * np.exp(-t * 28.0)
    )
    sig = heel + ring
    # Subtle short metallic catwalk echo
    d = int(0.065 * SR)
    sig[d:] += sig[: n - d] * 0.22
    save_wav("footstep_steel_reverb.wav", sig * 0.72)


if __name__ == "__main__":
    build_turbine_hum()
    build_ventilation()
    build_machine_impact()
    build_metal_reverb_clang()
    build_footstep_steel_reverb()
