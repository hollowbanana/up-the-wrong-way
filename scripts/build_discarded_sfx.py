import os
import wave
import numpy as np

SR = 44100
OUT_DIR = "/workspace/assets/audio"
os.makedirs(OUT_DIR, exist_ok=True)


def save_wav(filename, samples):
    samples = np.clip(samples, -1.0, 1.0)
    pcm = (samples * 32767.0).astype(np.int16)
    path = os.path.join(OUT_DIR, filename)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())
    print(f"Generated {path}")


def env_exp(t, tau):
    return np.exp(-t / max(tau, 1e-5))


def lowpass_simple(x, alpha=0.2):
    y = np.zeros_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc += alpha * (x[i] - acc)
        y[i] = acc
    return y


def bandpass_simple(x, low_alpha=0.05, high_alpha=0.25):
    return lowpass_simple(x, high_alpha) - lowpass_simple(x, low_alpha)


rng = np.random.default_rng(501)

# 1. amb_junkyard_wind.wav (6.0s seamless loop: hollow wind whistling through steel containers)
dur = 6.0
n = int(SR * dur)
t = np.linspace(0, dur, n, endpoint=False)
raw = rng.normal(0, 1, n)
wind_bed = bandpass_simple(raw, 0.012, 0.075)
whistle_env = 0.55 + 0.45 * np.sin(2 * np.pi * t / dur)
whistle_freq = 215.0 + 28.0 * np.sin(2 * np.pi * t / dur) + 12.0 * np.sin(4 * np.pi * t / dur)
whistle = np.sin(2 * np.pi * np.cumsum(whistle_freq) / SR) * 0.14 * whistle_env
hollow_res = np.sin(2 * np.pi * 112.0 * t) * 0.08 * (0.6 + 0.4 * np.cos(2 * np.pi * t / dur))
# Crossfade tail into head for click-free loop
wind = wind_bed * 0.72 + whistle + hollow_res
fade = int(SR * 0.25)
w = np.linspace(0, 1, fade)
wind[:fade] = wind[:fade] * w + wind[-fade:] * (1 - w)
wind = wind[:-fade]
save_wav("amb_junkyard_wind.wav", wind / (np.max(np.abs(wind)) + 1e-6) * 0.58)

# 2. amb_chain_rattle.wav (1.4s distant metallic chains swaying and clinking)
dur = 1.4
t = np.linspace(0, dur, int(SR * dur), endpoint=False)
out = np.zeros_like(t)
clink_times = [0.08, 0.23, 0.34, 0.58, 0.77, 0.96, 1.12]
for idx, ct in enumerate(clink_times):
    mask = t >= ct
    dt = t[mask] - ct
    f0 = 1480 + (idx * 173) % 620
    f1 = f0 * 1.63
    f2 = f0 * 2.41
    amp = 0.26 * (0.65 + 0.35 * np.sin(idx * 1.9))
    ring = (
        0.5 * np.sin(2 * np.pi * f0 * dt) * env_exp(dt, 0.055)
        + 0.35 * np.sin(2 * np.pi * f1 * dt) * env_exp(dt, 0.038)
        + 0.2 * np.sin(2 * np.pi * f2 * dt) * env_exp(dt, 0.022)
    )
    out[mask] += ring * amp
save_wav("amb_chain_rattle.wav", out / (np.max(np.abs(out)) + 1e-6) * 0.62)

# 3. amb_hull_groan.wav (2.6s deep structural steel hull groan)
dur = 2.6
t = np.linspace(0, dur, int(SR * dur), endpoint=False)
env = np.sin(np.pi * t / dur) ** 1.35
f_base = 68.0 - 16.0 * (t / dur) + 3.5 * np.sin(2 * np.pi * 1.8 * t)
phase = 2 * np.pi * np.cumsum(f_base) / SR
groan = (
    0.55 * np.sin(phase)
    + 0.32 * np.sin(phase * 2.01 + 0.4)
    + 0.18 * np.sin(phase * 3.04)
    + 0.10 * np.sin(phase * 4.52)
) * env
grit = bandpass_simple(rng.normal(0, 1, len(t)), 0.02, 0.10) * env * 0.18
save_wav("amb_hull_groan.wav", (groan + grit) / (np.max(np.abs(groan + grit)) + 1e-6) * 0.68)

# 4. footstep_container.wav (0.20s hollow resonant shipping-container steel footstep)
dur = 0.20
t = np.linspace(0, dur, int(SR * dur), endpoint=False)
thump = np.sin(2 * np.pi * (145 * np.exp(-t * 14) + 74) * t) * env_exp(t, 0.065)
hollow = (
    0.48 * np.sin(2 * np.pi * 240 * t) * env_exp(t, 0.075)
    + 0.32 * np.sin(2 * np.pi * 495 * t) * env_exp(t, 0.05)
    + 0.20 * np.sin(2 * np.pi * 920 * t) * env_exp(t, 0.025)
)
tap = lowpass_simple(rng.normal(0, 1, len(t)), 0.42) * env_exp(t, 0.016)
res = thump * 0.42 + hollow * 0.46 + tap * 0.30
save_wav("footstep_container.wav", res / (np.max(np.abs(res)) + 1e-6) * 0.80)
