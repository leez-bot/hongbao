#!/usr/bin/env python3
"""本地粒子动效：任意底图 → 微信红包封面规格 MP4（960×1280, ≤2800kbps, ~2.5s）。"""

from __future__ import annotations

import argparse
import math
import os
import random
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

OUT_W, OUT_H = 960, 1280
FPS = 25
DURATION = 2.5
TOTAL_FRAMES = int(FPS * DURATION)
BITRATE = "2800k"


def ease_in_out(t: float) -> float:
    return t * t * (3 - 2 * t)


class Petal:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.reset(init=True)

    def reset(self, init=False):
        self.x = random.uniform(-20, self.w + 20)
        self.y = random.uniform(-60, -10) if not init else random.uniform(0, self.h)
        self.size = random.uniform(3, 8)
        self.vy = random.uniform(1.2, 3.0)
        self.vx = random.uniform(0.5, 2.0)
        self.alpha = random.randint(140, 220)
        self.wobble_phase = random.uniform(0, math.pi * 2)
        self.wobble_amp = random.uniform(0.3, 1.0)

    def update(self):
        self.y += self.vy
        self.wobble_phase += 0.08
        self.x += self.vx + math.sin(self.wobble_phase) * self.wobble_amp
        if self.y > self.h + 20 or self.x > self.w + 30:
            self.reset()

    def draw(self, draw: ImageDraw.ImageDraw):
        s = self.size
        r = random.randint(200, 240)
        g = random.randint(80, 130)
        b = random.randint(100, 140)
        draw.ellipse(
            [self.x - s, self.y - s * 0.5, self.x + s, self.y + s * 0.5],
            fill=(r, g, b, self.alpha),
        )


class Snowflake:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.reset(init=True)

    def reset(self, init=False):
        self.x = random.uniform(0, self.w)
        self.y = random.uniform(-80, -5) if not init else random.uniform(0, self.h)
        self.size = random.uniform(1.5, 5.0)
        self.vy = random.uniform(1.0, 3.5)
        self.vx = random.uniform(-0.8, 0.8)
        self.alpha = random.randint(100, 220)
        self.wobble_phase = random.uniform(0, math.pi * 2)

    def update(self):
        self.y += self.vy
        self.wobble_phase += 0.06
        self.x += self.vx + math.sin(self.wobble_phase) * 0.6
        if self.y > self.h + 10:
            self.reset()

    def draw(self, draw: ImageDraw.ImageDraw):
        s = self.size
        draw.ellipse(
            [self.x - s, self.y - s, self.x + s, self.y + s],
            fill=(255, 255, 255, self.alpha),
        )


class Sparkle:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.reset(init=True)

    def reset(self, init=False):
        self.x = random.uniform(0, self.w)
        self.y = random.uniform(0, self.h * 0.85)
        self.size = random.uniform(1.0, 3.5)
        self.phase = random.uniform(0, math.pi * 2)
        self.speed = random.uniform(0.08, 0.18)
        self.base_alpha = random.randint(80, 180)

    def update(self):
        self.phase += self.speed
        if self.phase > math.pi * 2:
            self.phase -= math.pi * 2
            if random.random() < 0.15:
                self.reset()

    def draw(self, draw: ImageDraw.ImageDraw):
        a = int(self.base_alpha * (0.4 + 0.6 * abs(math.sin(self.phase))))
        s = self.size
        draw.ellipse(
            [self.x - s, self.y - s, self.x + s, self.y + s],
            fill=(255, 220, 120, a),
        )


class Confetti:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.reset(init=True)

    def reset(self, init=False):
        self.x = random.uniform(0, self.w)
        self.y = random.uniform(-40, -5) if not init else random.uniform(0, self.h)
        self.w_ = random.uniform(3, 7)
        self.h_ = random.uniform(2, 5)
        self.vy = random.uniform(1.5, 4.0)
        self.vx = random.uniform(-1.2, 1.2)
        self.rot = random.uniform(0, math.pi)
        self.color = random.choice(
            [
                (255, 60, 60, 200),
                (255, 200, 40, 200),
                (255, 255, 255, 180),
                (255, 120, 40, 200),
            ]
        )

    def update(self):
        self.y += self.vy
        self.x += self.vx
        self.rot += 0.1
        if self.y > self.h + 10:
            self.reset()

    def draw(self, draw: ImageDraw.ImageDraw):
        draw.rectangle(
            [self.x, self.y, self.x + self.w_, self.y + self.h_],
            fill=self.color,
        )


EFFECT_BUILDERS = {
    "petals": lambda w, h: [Petal(w, h) for _ in range(40)],
    "snow": lambda w, h: [Snowflake(w, h) for _ in range(45)],
    "sparkles": lambda w, h: [Sparkle(w, h) for _ in range(50)],
    "confetti": lambda w, h: [Confetti(w, h) for _ in range(55)],
}


def render_frame(src: Image.Image, frame_idx: int, particles: list) -> Image.Image:
    sw, sh = src.size
    t = ease_in_out(frame_idx / (TOTAL_FRAMES - 1))
    zoom = 1.0 + 0.04 * t
    pan_y = 0.008 * t * sh
    crop_w = sw / zoom
    crop_h = sh / zoom
    cx = sw / 2
    cy = sh / 2 + pan_y
    left = max(0, cx - crop_w / 2)
    top = max(0, cy - crop_h / 2)
    right = min(sw, left + crop_w)
    bottom = min(sh, top + crop_h)
    frame = src.crop((int(left), int(top), int(right), int(bottom)))
    frame = frame.resize((OUT_W, OUT_H), Image.Resampling.LANCZOS)

    overlay = Image.new("RGBA", (OUT_W, OUT_H), (0, 0, 0, 0))
    odraw = ImageDraw.Draw(overlay)
    for p in particles:
        p.update()
        p.draw(odraw)
    overlay = overlay.filter(ImageFilter.GaussianBlur(radius=0.6))
    frame = Image.alpha_composite(frame.convert("RGBA"), overlay)
    return frame.convert("RGB")


def animate(input_path: Path, output_path: Path, effect: str) -> None:
    if effect not in EFFECT_BUILDERS:
        raise SystemExit(f"未知 effect: {effect}，可选 {', '.join(EFFECT_BUILDERS)}")
    src = Image.open(input_path).convert("RGBA")
    # 统一到竖版再做动效
    src = src.resize((OUT_W, OUT_H), Image.Resampling.LANCZOS)
    particles = EFFECT_BUILDERS[effect](OUT_W, OUT_H)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory() as tmpdir:
        for i in range(TOTAL_FRAMES):
            frame = render_frame(src, i, particles)
            frame.save(os.path.join(tmpdir, f"f_{i:04d}.png"))
            if (i + 1) % 15 == 0 or i == TOTAL_FRAMES - 1:
                print(f"frame {i + 1}/{TOTAL_FRAMES}", flush=True)

        cmd = [
            "ffmpeg",
            "-y",
            "-framerate",
            str(FPS),
            "-i",
            os.path.join(tmpdir, "f_%04d.png"),
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "18",
            "-maxrate",
            BITRATE,
            "-bufsize",
            "5600k",
            "-pix_fmt",
            "yuv420p",
            "-an",
            "-movflags",
            "+faststart",
            str(output_path),
        ]
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0:
            raise SystemExit(f"ffmpeg failed: {r.stderr[-400:]}")
    print(f"ok {output_path}", flush=True)


def main():
    parser = argparse.ArgumentParser(description="本地红包封面动效")
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--effect", default="petals", choices=list(EFFECT_BUILDERS))
    args = parser.parse_args()
    animate(Path(args.input), Path(args.output), args.effect)


if __name__ == "__main__":
    main()
