"""Sheep-year cover stills CLI. Uses IMAGE_* env (openai or atlascloud)."""

import base64
import os
import time
from pathlib import Path

import httpx
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env.local")
load_dotenv(ROOT / ".env")

PROVIDER = os.environ.get("IMAGE_PROVIDER", "openai")
API_KEY = os.environ.get("IMAGE_API_KEY", "")
API_BASE = (os.environ.get("IMAGE_API_BASE") or "").rstrip("/")
MODEL = os.environ.get("IMAGE_MODEL") or "qwen-image-3.5"
SIZE = os.environ.get("IMAGE_SIZE") or "960x1280"
GENERATE_PATH = os.environ.get("IMAGE_GENERATE_PATH") or "/images/generations"
OUTPUT_DIR = ROOT / "output" / "anime_covers"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

PROMPTS = {
    "01_萌系_萌系羊羊": (
        "Adorable chibi fluffy white sheep with big sparkling anime eyes and rosy cheeks, "
        "wearing a tiny red Chinese New Year silk cape with golden embroidery, "
        "hugging a glowing golden-trimmed red envelope with both hooves, "
        "fireworks and red lanterns, golden confetti and sparkles, "
        "warm red and gold gradient background, cel-shaded kawaii illustration, "
        "Year of the Goat 2027 spring festival, vertical 3:4, highly detailed anime art"
    ),
    "02_国风_国风瑞羊": (
        "Elegant auspicious white sheep with flowing silk ribbons, "
        "Chinese ink wash painting blended with anime aesthetics, "
        "misty mountain landscape, red plum blossom branches, "
        "golden auspicious clouds, ethereal eastern mythology atmosphere, "
        "red and gold accents on monochrome ink base, Year of the Goat 2027, vertical 3:4"
    ),
    "03_游戏CG_神羊": (
        "Majestic mythical divine sheep with ornate golden armor and glowing crimson jewels, "
        "standing on floating golden clouds above a festival night city, "
        "dramatic volumetric lighting, highly detailed game CG illustration, "
        "luxurious red and gold palette, Year of the Goat 2027, vertical 3:4, high quality"
    ),
}


def generate_openai(name: str, prompt: str) -> Path | None:
    out = OUTPUT_DIR / f"{name}.png"
    if out.exists():
        print(f"  exists: {out.name}")
        return out
    if not API_KEY or not API_BASE or "{" in API_BASE:
        print("  configure IMAGE_API_BASE / IMAGE_API_KEY")
        return None
    path = GENERATE_PATH if GENERATE_PATH.startswith("/") else f"/{GENERATE_PATH}"
    url = f"{API_BASE}{path}"
    payload = {"model": MODEL, "prompt": prompt, "n": 1, "size": SIZE}
    print(f"  openai-compatible: {name}")
    resp = httpx.post(
        url,
        headers={"Authorization": f"Bearer {API_KEY}", "Content-Type": "application/json"},
        json=payload,
        timeout=300,
    )
    resp.raise_for_status()
    data = resp.json()
    item = (data.get("data") or [None])[0] or {}
    if item.get("b64_json"):
        out.write_bytes(base64.b64decode(item["b64_json"]))
    elif item.get("url"):
        img = httpx.get(item["url"], timeout=120)
        img.raise_for_status()
        out.write_bytes(img.content)
    else:
        print(f"  no image field: {data}")
        return None
    print(f"  ok {out.name}")
    return out


def generate_atlas(name: str, prompt: str) -> Path | None:
    out = OUTPUT_DIR / f"{name}.png"
    if out.exists():
        print(f"  exists: {out.name}")
        return out
    if not API_KEY:
        print("  configure IMAGE_API_KEY")
        return None
    base = API_BASE or "https://api.atlascloud.ai/api/v1"
    print(f"  atlascloud: {name}")
    resp = httpx.post(
        f"{base}/model/generateImage",
        headers={"Authorization": f"Bearer {API_KEY}", "Content-Type": "application/json"},
        json={
            "model": MODEL if "/" in MODEL else "google/imagen4",
            "prompt": prompt,
            "aspect_ratio": "3:4",
            "output_format": "png",
            "enable_sync_mode": True,
        },
        timeout=300,
    )
    resp.raise_for_status()
    raw = resp.json()
    data = raw.get("data", raw) if isinstance(raw.get("data"), dict) else raw
    url = None
    if isinstance(data.get("outputs"), list) and data["outputs"]:
        url = data["outputs"][0]
    if not url:
        print(f"  no output: {raw}")
        return None
    img = httpx.get(url, timeout=120)
    img.raise_for_status()
    out.write_bytes(img.content)
    print(f"  ok {out.name}")
    return out


def main():
    print(f"provider={PROVIDER} model={MODEL}")
    for name, prompt in PROMPTS.items():
        print(name)
        try:
            if PROVIDER == "atlascloud":
                generate_atlas(name, prompt)
            else:
                generate_openai(name, prompt)
        except Exception as e:
            print(f"  error: {e}")
        time.sleep(1)


if __name__ == "__main__":
    main()
