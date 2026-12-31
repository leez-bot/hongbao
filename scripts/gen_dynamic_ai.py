"""AI image-to-video CLI. Uses VIDEO_* env (falls back to IMAGE_API_KEY)."""

import base64
import os
import subprocess
import time
from pathlib import Path

import httpx
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env.local")
load_dotenv(ROOT / ".env")

API_KEY = os.environ.get("VIDEO_API_KEY") or os.environ.get("IMAGE_API_KEY") or ""
API_BASE = (os.environ.get("VIDEO_API_BASE") or "https://api.atlascloud.ai/api/v1").rstrip("/")
MODEL = os.environ.get("VIDEO_MODEL") or "kwaivgi/kling-v3.0-pro/image-to-video"
GENERATE_PATH = os.environ.get("VIDEO_GENERATE_PATH") or "/model/generateVideo"
DURATION = int(os.environ.get("VIDEO_DURATION_SEC") or "5")
EXPORT_DURATION = float(os.environ.get("VIDEO_EXPORT_DURATION_SEC") or "2.5")

SOURCE_DIR = ROOT / "output" / "anime_covers"
OUTPUT_DIR = ROOT / "output" / "anime_dynamic_ai"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

TARGETS = {
    "01_萌系_萌系羊羊": (
        "The cute chibi sheep gently blinks and nods, soft wool fluff swaying. "
        "Golden confetti and red petals float down slowly. Lanterns sway lightly. "
        "Warm festive glow pulses softly. Gentle continuous motion, locked camera."
    ),
    "02_国风_国风瑞羊": (
        "Red plum blossom petals drift slowly. Soft ink-wash mist moves through mountains. "
        "The auspicious sheep's ribbons sway gently. Golden clouds swirl subtly. "
        "Elegant continuous motion, locked camera."
    ),
    "03_游戏CG_神羊": (
        "Dramatic rim light flickers across ornate golden armor and wool. "
        "Tiny sparkles drift upward. The mythical sheep's mane moves in a soft wind. "
        "Cinematic continuous motion, locked camera."
    ),
}


def image_to_base64_uri(path: Path) -> str:
    data = path.read_bytes()
    b64 = base64.b64encode(data).decode()
    suffix = path.suffix.lower().lstrip(".")
    mime = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg"}.get(
        suffix, "image/png"
    )
    return f"data:{mime};base64,{b64}"


def generate_video(name: str, prompt: str) -> str | None:
    if not API_KEY:
        print("  missing VIDEO_API_KEY / IMAGE_API_KEY")
        return None

    src_path = SOURCE_DIR / f"{name}.png"
    raw_path = OUTPUT_DIR / f"{name}_raw.mp4"
    final_path = OUTPUT_DIR / f"{name}_dynamic.mp4"

    if final_path.exists():
        print(f"  exists: {final_path.name}")
        return str(final_path)

    if not src_path.exists():
        print(f"  missing source: {src_path}")
        return None

    print(f"  submit: {name}")
    headers = {
        "Authorization": f"Bearer {API_KEY}",
        "Content-Type": "application/json",
    }
    image_uri = image_to_base64_uri(src_path)
    path = GENERATE_PATH if GENERATE_PATH.startswith("/") else f"/{GENERATE_PATH}"

    try:
        resp = httpx.post(
            f"{API_BASE}{path}",
            headers=headers,
            json={
                "model": MODEL,
                "prompt": prompt,
                "image": image_uri,
                "duration": DURATION,
                "cfg_scale": 0.5,
            },
            timeout=60,
        )
        resp.raise_for_status()
        data = resp.json()
        inner = data.get("data", data)
        outputs = inner.get("outputs")
        if outputs and len(outputs) > 0:
            return _download_and_process(outputs[0], raw_path, final_path, name)

        prediction_id = inner.get("id")
        poll_url = inner.get("urls", {}).get("get")
        if not (prediction_id and poll_url):
            print(f"  unexpected: {data}")
            return None

        for i in range(150):
            time.sleep(4)
            poll = httpx.get(poll_url, headers=headers, timeout=30)
            poll.raise_for_status()
            result = poll.json()
            inner_r = result.get("data", result)
            status = inner_r.get("status", "")
            if status in ("succeeded", "completed"):
                outputs = inner_r.get("outputs")
                if outputs and len(outputs) > 0:
                    return _download_and_process(outputs[0], raw_path, final_path, name)
                return None
            if status in ("failed", "error", "canceled"):
                print(f"  failed: {inner_r.get('error', status)}")
                return None
        print("  timeout")
        return None
    except Exception as e:
        print(f"  error: {name} - {e}")
        return None


def _download_and_process(url: str, raw_path: Path, final_path: Path, name: str) -> str | None:
    try:
        vid_resp = httpx.get(url, timeout=120)
        raw_path.write_bytes(vid_resp.content)
    except Exception as e:
        print(f"  download failed: {name} - {e}")
        return None

    cmd = [
        "ffmpeg", "-y",
        "-i", str(raw_path),
        "-t", str(EXPORT_DURATION),
        "-vf", "scale=960:1280:force_original_aspect_ratio=decrease,pad=960:1280:(ow-iw)/2:(oh-ih)/2",
        "-c:v", "libx264",
        "-preset", "slow",
        "-crf", "18",
        "-maxrate", "2800k",
        "-bufsize", "5600k",
        "-pix_fmt", "yuv420p",
        "-an",
        "-movflags", "+faststart",
        str(final_path),
    ]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print(f"  encode failed: {r.stderr[-300:]}")
        return None
    print(f"  ok {final_path.name}")
    return str(final_path)


def main():
    print(f"model={MODEL} api={API_BASE}")
    for name, prompt in TARGETS.items():
        print(name)
        generate_video(name, prompt)


if __name__ == "__main__":
    main()
