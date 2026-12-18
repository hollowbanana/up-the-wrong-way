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


rng = np.random.default_rng(42)

# 1. Footstep concrete
t = np.linspace(0, 0.14, int(SR * 0.14), endpoint=False)
thud = np.sin(2 * np.pi * (110 * np.exp(-t * 22) + 45) * t) * env_exp(t, 0.025)
grit = lowpass_simple(rng.normal(0, 1, len(t)), 0.35) * env_exp(t, 0.022)
save_wav("footstep_concrete.wav", (thud * 0.55 + grit * 0.35) * 0.85)

# 2. Footstep metal
t = np.linspace(0, 0.18, int(SR * 0.18), endpoint=False)
ring = (
    0.45 * np.sin(2 * np.pi * 310 * t) * env_exp(t, 0.06)
    + 0.30 * np.sin(2 * np.pi * 685 * t) * env_exp(t, 0.045)
    + 0.25 * np.sin(2 * np.pi * 1190 * t) * env_exp(t, 0.025)
)
hit = lowpass_simple(rng.normal(0, 1, len(t)), 0.45) * env_exp(t, 0.015)
save_wav("footstep_metal.wav", (ring * 0.5 + hit * 0.4) * 0.8)

# 3. Jump whoosh + spring
t = np.linspace(0, 0.22, int(SR * 0.22), endpoint=False)
freq = 140 + 260 * (t / 0.22)
body = np.sin(2 * np.pi * np.cumsum(freq) / SR) * env_exp(t, 0.08) * np.minimum(t / 0.015, 1.0)
air = lowpass_simple(rng.normal(0, 1, len(t)), 0.25) * np.sin(np.pi * t / 0.22) * 0.25
save_wav("jump.wav", (body * 0.5 + air * 0.5) * 0.8)

# 4. Land thud
t = np.linspace(0, 0.22, int(SR * 0.22), endpoint=False)
sub = np.sin(2 * np.pi * (95 * np.exp(-t * 16) + 38) * t) * env_exp(t, 0.055)
dust = lowpass_simple(rng.normal(0, 1, len(t)), 0.28) * env_exp(t, 0.04)
save_wav("land.wav", (sub * 0.7 + dust * 0.35) * 0.9)

# 5. Grip grab (tactile glove/ledge slap + metallic clack)
t = np.linspace(0, 0.16, int(SR * 0.16), endpoint=False)
slap = lowpass_simple(rng.normal(0, 1, len(t)), 0.5) * env_exp(t, 0.018)
clack = (np.sin(2 * np.pi * 420 * t) + 0.6 * np.sin(2 * np.pi * 890 * t)) * env_exp(t, 0.028)
save_wav("grip_grab.wav", (slap * 0.55 + clack * 0.35) * 0.85)

# 6. Grip release
t = np.linspace(0, 0.12, int(SR * 0.12), endpoint=False)
swish = lowpass_simple(rng.normal(0, 1, len(t)), 0.32) * env_exp(t, 0.03)
tone = np.sin(2 * np.pi * (280 - 110 * (t / 0.12)) * t) * env_exp(t, 0.03)
save_wav("grip_release.wav", (swish * 0.45 + tone * 0.3) * 0.7)

# 7. Brace stabilize (low tense rumble + leather creak)
t = np.linspace(0, 0.28, int(SR * 0.28), endpoint=False)
hum = np.sin(2 * np.pi * 82 * t) * np.sin(np.pi * t / 0.28) * 0.4
creak = np.sin(2 * np.pi * (190 + 40 * np.sin(2 * np.pi * 14 * t)) * t) * env_exp(t, 0.12) * 0.25
save_wav("brace.wav", (hum + creak) * 0.8)

# 8. Fall impact (heavy comedic slapstick thud + rattle)
t = np.linspace(0, 0.45, int(SR * 0.45), endpoint=False)
boom = np.sin(2 * np.pi * (120 * np.exp(-t * 14) + 32) * t) * env_exp(t, 0.11)
crunch = lowpass_simple(rng.normal(0, 1, len(t)), 0.45) * env_exp(t, 0.08)
rattle = np.sin(2 * np.pi * 510 * t) * np.maximum(0, np.sin(2 * np.pi * 24 * t)) * env_exp(t, 0.18) * 0.18
save_wav("fall_impact.wav", (boom * 0.72 + crunch * 0.35 + rattle) * 0.92)

# 9. Balance recovery / daze shake-off
t = np.linspace(0, 0.30, int(SR * 0.30), endpoint=False)
rise = np.sin(2 * np.pi * (180 + 180 * (t / 0.30)) * t) * np.sin(np.pi * t / 0.30) * 0.4
rustle = lowpass_simple(rng.normal(0, 1, len(t)), 0.3) * np.sin(np.pi * t / 0.30) * 0.25
save_wav("recover.wav", (rise + rustle) * 0.75)

# 10. UI click
t = np.linspace(0, 0.07, int(SR * 0.07), endpoint=False)
click = (np.sin(2 * np.pi * 760 * t) + 0.5 * np.sin(2 * np.pi * 1320 * t)) * env_exp(t, 0.012)
save_wav("ui_click.wav", click * 0.65)
