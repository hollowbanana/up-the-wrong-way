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


def lowpass_simple(x, alpha=0.25):
    y = np.zeros_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc += alpha * (x[i] - acc)
        y[i] = acc
    return y


def bandpass_simple(x, low_alpha=0.12, high_alpha=0.45):
    return lowpass_simple(x, high_alpha) - lowpass_simple(x, low_alpha)


rng = np.random.default_rng(42)

# 1. Footstep concrete
t = np.linspace(0, 0.14, int(SR * 0.14), endpoint=False)
thud = np.sin(2 * np.pi * (110 * np.exp(-t * 22) + 45) * t) * env_exp(t, 0.025)
grit = lowpass_simple(rng.normal(0, 1, len(t)), 0.35) * env_exp(t, 0.022)
save_wav("footstep_concrete.wav", (thud * 0.55 + grit * 0.35) * 0.82)

# 2. Footstep metal
t = np.linspace(0, 0.18, int(SR * 0.18), endpoint=False)
ring = (
    0.45 * np.sin(2 * np.pi * 310 * t) * env_exp(t, 0.06)
    + 0.30 * np.sin(2 * np.pi * 685 * t) * env_exp(t, 0.045)
    + 0.25 * np.sin(2 * np.pi * 1190 * t) * env_exp(t, 0.025)
)
hit = lowpass_simple(rng.normal(0, 1, len(t)), 0.45) * env_exp(t, 0.015)
save_wav("footstep_metal.wav", (ring * 0.5 + hit * 0.4) * 0.78)

# 3. Jump takeoff whoosh + sneaker push
t = np.linspace(0, 0.20, int(SR * 0.20), endpoint=False)
freq = 135 + 240 * (t / 0.20)
body = np.sin(2 * np.pi * np.cumsum(freq) / SR) * env_exp(t, 0.075) * np.minimum(t / 0.012, 1.0)
air = lowpass_simple(rng.normal(0, 1, len(t)), 0.24) * np.sin(np.pi * t / 0.20) * 0.28
save_wav("jump.wav", (body * 0.48 + air * 0.52) * 0.78)

# 4. Land thud
t = np.linspace(0, 0.22, int(SR * 0.22), endpoint=False)
sub = np.sin(2 * np.pi * (95 * np.exp(-t * 16) + 38) * t) * env_exp(t, 0.055)
dust = lowpass_simple(rng.normal(0, 1, len(t)), 0.28) * env_exp(t, 0.04)
save_wav("land.wav", (sub * 0.7 + dust * 0.35) * 0.88)

# 5. Catch metal (palm slap + metallic bar resonance)
t = np.linspace(0, 0.20, int(SR * 0.20), endpoint=False)
slap = lowpass_simple(rng.normal(0, 1, len(t)), 0.52) * env_exp(t, 0.016)
clank = (
    0.50 * np.sin(2 * np.pi * 395 * t) * env_exp(t, 0.065)
    + 0.35 * np.sin(2 * np.pi * 840 * t) * env_exp(t, 0.04)
    + 0.20 * np.sin(2 * np.pi * 1420 * t) * env_exp(t, 0.022)
)
save_wav("catch_metal.wav", (slap * 0.48 + clank * 0.48) * 0.85)

# 6. Catch concrete (gritty ledge grab + palm impact)
t = np.linspace(0, 0.17, int(SR * 0.17), endpoint=False)
slap = lowpass_simple(rng.normal(0, 1, len(t)), 0.42) * env_exp(t, 0.022)
thump = np.sin(2 * np.pi * (140 * np.exp(-t * 20) + 55) * t) * env_exp(t, 0.03)
scrape = bandpass_simple(rng.normal(0, 1, len(t)), 0.15, 0.55) * env_exp(t, 0.035) * 0.4
save_wav("catch_concrete.wav", (slap * 0.45 + thump * 0.45 + scrape * 0.35) * 0.85)

# 7. Grip release (crisp push-off + cloth snap)
t = np.linspace(0, 0.14, int(SR * 0.14), endpoint=False)
swish = bandpass_simple(rng.normal(0, 1, len(t)), 0.10, 0.38) * env_exp(t, 0.035)
tone = np.sin(2 * np.pi * (290 - 120 * (t / 0.14)) * t) * env_exp(t, 0.03)
save_wav("release.wav", (swish * 0.55 + tone * 0.28) * 0.72)

# 8. Swing whoosh (air + jacket swing)
t = np.linspace(0, 0.32, int(SR * 0.32), endpoint=False)
env = np.sin(np.pi * t / 0.32) ** 1.6
whoosh = bandpass_simple(rng.normal(0, 1, len(t)), 0.04, 0.22) * env
save_wav("swing_whoosh.wav", whoosh * 0.72)

# 9. Clothing rustle (subtle weight shift / sprint fabric)
t = np.linspace(0, 0.18, int(SR * 0.18), endpoint=False)
env = np.sin(np.pi * t / 0.18)
rustle = bandpass_simple(rng.normal(0, 1, len(t)), 0.14, 0.48) * env
save_wav("cloth_rustle.wav", rustle * 0.48)

# 10. Slip (shoe scrape + subtle metal rattle)
t = np.linspace(0, 0.24, int(SR * 0.24), endpoint=False)
scrape = bandpass_simple(rng.normal(0, 1, len(t)), 0.18, 0.62) * env_exp(t, 0.07)
skid = np.sin(2 * np.pi * (520 - 180 * (t / 0.24)) * t) * env_exp(t, 0.05) * 0.22
save_wav("slip.wav", (scrape * 0.6 + skid) * 0.8)

# 11. Stop scuff (sneaker deceleration scuff)
t = np.linspace(0, 0.16, int(SR * 0.16), endpoint=False)
scuff = bandpass_simple(rng.normal(0, 1, len(t)), 0.12, 0.50) * env_exp(t, 0.04)
save_wav("stop_scuff.wav", scuff * 0.65)

# 12. Fall impact (heavy thud + rattle)
t = np.linspace(0, 0.45, int(SR * 0.45), endpoint=False)
boom = np.sin(2 * np.pi * (120 * np.exp(-t * 14) + 32) * t) * env_exp(t, 0.11)
crunch = lowpass_simple(rng.normal(0, 1, len(t)), 0.45) * env_exp(t, 0.08)
rattle = np.sin(2 * np.pi * 510 * t) * np.maximum(0, np.sin(2 * np.pi * 24 * t)) * env_exp(t, 0.18) * 0.18
save_wav("fall_impact.wav", (boom * 0.72 + crunch * 0.35 + rattle) * 0.90)

# 13. Recovery shake-off
t = np.linspace(0, 0.30, int(SR * 0.30), endpoint=False)
rise = np.sin(2 * np.pi * (180 + 180 * (t / 0.30)) * t) * np.sin(np.pi * t / 0.30) * 0.38
rustle = lowpass_simple(rng.normal(0, 1, len(t)), 0.3) * np.sin(np.pi * t / 0.30) * 0.25
save_wav("recover.wav", (rise + rustle) * 0.72)

# 14. UI click
t = np.linspace(0, 0.07, int(SR * 0.07), endpoint=False)
click = (np.sin(2 * np.pi * 760 * t) + 0.5 * np.sin(2 * np.pi * 1320 * t)) * env_exp(t, 0.012)
save_wav("ui_click.wav", click * 0.65)
