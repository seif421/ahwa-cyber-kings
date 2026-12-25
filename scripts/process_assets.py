#!/usr/bin/env python3
"""
Ahwa & Cyber Kings ("قهوة وسايبر") — 2D Isometric Sprite & Art Pipeline

Processes generated isometric art assets (clean chroma-key / flood-fill background
removal with anti-aliased edge un-premultiplication and spill suppression), renders
matching hand-painted isometric SVG sprites via headless Chrome for supplementary
assets, composites the PWA app icon, normalizes dimensions, exports crisp WebP/PNG
sprites, and generates frontend/public/assets/manifest.json.
"""

from __future__ import annotations

import collections
import glob
import json
import math
import os
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from PIL import Image, ImageChops, ImageDraw, ImageFilter

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------
SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent
ASSETS_DIR = REPO_ROOT / "frontend" / "public" / "assets"
SPRITES_DIR = ASSETS_DIR / "sprites"
MANIFEST_PATH = ASSETS_DIR / "manifest.json"

DEFAULT_RAW_DIR = Path(
    "/home/antigravity/.gemini/jetski/brain/28ec5e75be19e7d74a4cc9d3403055d5"
)
SCRATCH_DIR = DEFAULT_RAW_DIR / "scratch"

# ---------------------------------------------------------------------------
# Sprite specifications (matching shared/types.ts SpriteKey & SpriteManifest)
# ---------------------------------------------------------------------------
SPRITE_SPECS: Dict[str, dict] = {
    # Floors (256x256, centered)
    "floor_ahwa": {
        "category": "floor",
        "size": (256, 256),
        "anchor": (0.5, 0.5),
        "source": "raw",
        "punch_holes": False,
        "padding": 4,
    },
    "floor_cyber": {
        "category": "floor",
        "size": (256, 256),
        "anchor": (0.5, 0.5),
        "source": "raw",
        "punch_holes": False,
        "padding": 4,
    },
    # Stations (256x256, grounded near bottom)
    "cafe_hq": {
        "category": "station",
        "size": (256, 256),
        "anchor": (0.5, 0.78),
        "source": "raw",
        "punch_holes": False,
        "padding": 6,
    },
    "tea_bar": {
        "category": "station",
        "size": (256, 256),
        "anchor": (0.5, 0.78),
        "source": "raw",
        "punch_holes": False,
        "padding": 6,
    },
    "shisha_station": {
        "category": "station",
        "size": (256, 256),
        "anchor": (0.5, 0.78),
        "source": "raw",
        "punch_holes": True,
        "hole_min_rgb": 247,
        "hole_max_sat": 7,
        "hole_min_area": 18,
        "padding": 6,
    },
    "domino_table": {
        "category": "station",
        "size": (256, 256),
        "anchor": (0.5, 0.78),
        "source": "raw",
        "punch_holes": True,
        "hole_min_rgb": 248,
        "hole_max_sat": 6,
        "hole_min_area": 45,
        "padding": 6,
    },
    "match_tv": {
        "category": "station",
        "size": (256, 256),
        "anchor": (0.5, 0.78),
        "source": "raw",
        "punch_holes": True,
        "hole_min_rgb": 247,
        "hole_max_sat": 7,
        "hole_min_area": 30,
        "padding": 6,
    },
    "gaming_pc": {
        "category": "station",
        "size": (256, 256),
        "anchor": (0.5, 0.78),
        "source": "raw",
        "punch_holes": True,
        "hole_min_rgb": 247,
        "hole_max_sat": 7,
        "hole_min_area": 30,
        "padding": 6,
    },
    "ps5_booth": {
        "category": "station",
        "size": (256, 256),
        "anchor": (0.5, 0.78),
        "source": "raw",
        "punch_holes": True,
        "hole_min_rgb": 250,
        "hole_max_sat": 4,
        "hole_min_area": 120,
        "padding": 6,
    },
    "fiber_router": {
        "category": "station",
        "size": (256, 256),
        "anchor": (0.5, 0.80),
        "source": "raw",
        "punch_holes": True,
        "hole_min_rgb": 247,
        "hole_max_sat": 7,
        "hole_min_area": 25,
        "padding": 6,
    },
    "ac_generator": {
        "category": "station",
        "size": (256, 256),
        "anchor": (0.5, 0.78),
        "source": "svg",
        "padding": 6,
    },
    # Egyptian Characters (160x160, feet pivot)
    "char_hanafy": {
        "category": "character",
        "size": (160, 160),
        "anchor": (0.5, 0.90),
        "source": "svg",
        "padding": 5,
    },
    "char_abdo": {
        "category": "character",
        "size": (160, 160),
        "anchor": (0.5, 0.90),
        "source": "svg",
        "padding": 5,
    },
    "char_tamer": {
        "category": "character",
        "size": (160, 160),
        "anchor": (0.5, 0.90),
        "source": "svg",
        "padding": 5,
    },
    "char_belya": {
        "category": "character",
        "size": (160, 160),
        "anchor": (0.5, 0.90),
        "source": "svg",
        "padding": 5,
    },
    "char_customer_ahwa": {
        "category": "character",
        "size": (160, 160),
        "anchor": (0.5, 0.90),
        "source": "svg",
        "padding": 5,
    },
    "char_customer_gamer": {
        "category": "character",
        "size": (160, 160),
        "anchor": (0.5, 0.90),
        "source": "svg",
        "padding": 5,
    },
    # App Icon (512x512 webp + 512x512 png + 192x192 png)
    "app_icon": {
        "category": "icon",
        "size": (512, 512),
        "anchor": (0.5, 0.5),
        "source": "composite",
        "padding": 0,
    },
}


# ---------------------------------------------------------------------------
# Pro Chroma-Key & Flood-Fill Background Removal (Pure Pillow + Python)
# ---------------------------------------------------------------------------
def _detect_bg_mode(im: Image.Image) -> Tuple[str, Tuple[int, int, int]]:
    w, h = im.size
    samples = [
        im.getpixel((2, 2))[:3],
        im.getpixel((w - 3, 2))[:3],
        im.getpixel((2, h - 3))[:3],
        im.getpixel((w - 3, h - 3))[:3],
    ]
    avg_r = sum(c[0] for c in samples) // 4
    avg_g = sum(c[1] for c in samples) // 4
    avg_b = sum(c[2] for c in samples) // 4
    if avg_g > 180 and avg_g - max(avg_r, avg_b) > 70:
        return "green", (avg_r, avg_g, avg_b)
    return "white", (avg_r, avg_g, avg_b)


def remove_background_pro(
    im: Image.Image,
    punch_holes: bool = False,
    hole_min_rgb: int = 248,
    hole_max_sat: int = 6,
    hole_min_area: int = 30,
) -> Image.Image:
    """
    Removes solid flat white or bright chroma-green backgrounds cleanly using:
    1. Border 4-connected BFS flood-fill to mark exterior background.
    2. Optional enclosed pure-background hole removal (for open furniture gaps).
    3. 2-pixel anti-aliased edge alpha matting + color un-premultiplication
       (eliminating white halos and green spill completely).
    """
    rgba = im.convert("RGBA")
    w, h = rgba.size
    raw = bytearray(rgba.tobytes())
    mode, bg_rgb = _detect_bg_mode(rgba)
    br, bg, bb = bg_rgb

    # bg_mask: 0 = foreground, 1 = definite background
    bg_mask = bytearray(w * h)

    def is_bg_pixel(idx4: int) -> bool:
        r = raw[idx4]
        g = raw[idx4 + 1]
        b = raw[idx4 + 2]
        if mode == "green":
            return g > 175 and (g - max(r, b)) > 55
        # White background detection: high luminance, very low chroma
        mx = r if r >= g and r >= b else (g if g >= b else b)
        mn = r if r <= g and r <= b else (g if g <= b else b)
        sat = mx - mn
        if mn >= 235 and sat <= 20:
            return True
        dist = abs(r - br) + abs(g - bg) + abs(b - bb)
        return dist <= 45 and sat <= 22

    # 1. Seed BFS from all 4 image edges
    q = collections.deque()
    for x in range(w):
        for y in (0, h - 1):
            p = y * w + x
            if not bg_mask[p] and is_bg_pixel(p * 4):
                bg_mask[p] = 1
                q.append(p)
    for y in range(1, h - 1):
        for x in (0, w - 1):
            p = y * w + x
            if not bg_mask[p] and is_bg_pixel(p * 4):
                bg_mask[p] = 1
                q.append(p)

    while q:
        p = q.popleft()
        x = p % w
        y = p // w
        if x > 0:
            np_ = p - 1
            if not bg_mask[np_] and is_bg_pixel(np_ * 4):
                bg_mask[np_] = 1
                q.append(np_)
        if x + 1 < w:
            np_ = p + 1
            if not bg_mask[np_] and is_bg_pixel(np_ * 4):
                bg_mask[np_] = 1
                q.append(np_)
        if y > 0:
            np_ = p - w
            if not bg_mask[np_] and is_bg_pixel(np_ * 4):
                bg_mask[np_] = 1
                q.append(np_)
        if y + 1 < h:
            np_ = p + w
            if not bg_mask[np_] and is_bg_pixel(np_ * 4):
                bg_mask[np_] = 1
                q.append(np_)

    # 2. Optional enclosed pure-white background hole punching (chair legs, cables, etc.)
    if punch_holes and mode == "white":
        visited = bytearray(w * h)
        for p in range(w * h):
            if bg_mask[p] or visited[p]:
                continue
            i4 = p * 4
            r, g, b = raw[i4], raw[i4 + 1], raw[i4 + 2]
            mn = r if r <= g and r <= b else (g if g <= b else b)
            mx = r if r >= g and r >= b else (g if g >= b else b)
            if mn >= hole_min_rgb and (mx - mn) <= hole_max_sat:
                # Flood this candidate enclosed hole
                comp: List[int] = [p]
                visited[p] = 1
                hq = collections.deque([p])
                while hq:
                    cp = hq.popleft()
                    cx = cp % w
                    cy = cp // w
                    for np_ in (
                        cp - 1 if cx > 0 else -1,
                        cp + 1 if cx + 1 < w else -1,
                        cp - w if cy > 0 else -1,
                        cp + w if cy + 1 < h else -1,
                    ):
                        if np_ >= 0 and not bg_mask[np_] and not visited[np_]:
                            ni4 = np_ * 4
                            nr, ng, nb = raw[ni4], raw[ni4 + 1], raw[ni4 + 2]
                            nmn = nr if nr <= ng and nr <= nb else (ng if ng <= nb else nb)
                            nmx = nr if nr >= ng and nr >= nb else (ng if ng >= nb else nb)
                            if nmn >= hole_min_rgb - 4 and (nmx - nmn) <= hole_max_sat + 3:
                                visited[np_] = 1
                                comp.append(np_)
                                hq.append(np_)
                if len(comp) >= hole_min_area:
                    for cp in comp:
                        bg_mask[cp] = 1

    # Zero out definite background pixels
    for p in range(w * h):
        if bg_mask[p]:
            raw[p * 4 + 3] = 0

    # 3. 2-ring anti-aliased edge matting & fringe un-premultiplication
    # Ring 1: foreground pixels directly touching background
    ring1: List[int] = []
    in_ring = bytearray(w * h)
    for y in range(1, h - 1):
        row = y * w
        for x in range(1, w - 1):
            p = row + x
            if bg_mask[p]:
                continue
            if (
                bg_mask[p - 1]
                or bg_mask[p + 1]
                or bg_mask[p - w]
                or bg_mask[p + w]
                or bg_mask[p - w - 1]
                or bg_mask[p - w + 1]
                or bg_mask[p + w - 1]
                or bg_mask[p + w + 1]
            ):
                ring1.append(p)
                in_ring[p] = 1

    ring2: List[int] = []
    for p in ring1:
        x = p % w
        y = p // w
        for np_ in (
            p - 1 if x > 0 else -1,
            p + 1 if x + 1 < w else -1,
            p - w if y > 0 else -1,
            p + w if y + 1 < h else -1,
        ):
            if np_ >= 0 and not bg_mask[np_] and not in_ring[np_]:
                in_ring[np_] = 2
                ring2.append(np_)

    if mode == "white":
        for ring, strength in ((ring1, 1.0), (ring2, 0.55)):
            for p in ring:
                i4 = p * 4
                r, g, b = raw[i4], raw[i4 + 1], raw[i4 + 2]
                mx = max(r, g, b)
                mn = min(r, g, b)
                sat = mx - mn
                lum = (r * 299 + g * 587 + b * 114) / 1000.0
                # Light neutral fringe blended with white background
                if lum > 155.0 and sat < 36:
                    # Estimate alpha from how dark the outline blend is
                    if lum >= 244.0:
                        a = 0.0
                    else:
                        a = max(0.0, min(1.0, (246.0 - lum) / (105.0 * strength)))
                    if a <= 0.04:
                        raw[i4 + 3] = 0
                    else:
                        # Un-premultiply white: recover crisp dark ink tone
                        inv_a = 1.0 / a
                        nr = max(0, min(255, int((r - (1.0 - a) * 255.0) * inv_a)))
                        ng = max(0, min(255, int((g - (1.0 - a) * 255.0) * inv_a)))
                        nb = max(0, min(255, int((b - (1.0 - a) * 255.0) * inv_a)))
                        raw[i4] = nr
                        raw[i4 + 1] = ng
                        raw[i4 + 2] = nb
                        raw[i4 + 3] = int(round(a * 255))
    else:
        # Green screen edge alpha & spill suppression
        for ring in (ring1, ring2):
            for p in ring:
                i4 = p * 4
                r, g, b = raw[i4], raw[i4 + 1], raw[i4 + 2]
                rb_max = max(r, b)
                spill = g - rb_max
                if spill > 15:
                    a = max(0.0, min(1.0, 1.0 - (spill - 15) / 110.0))
                    raw[i4 + 1] = int(rb_max + min(spill * 0.25, 10))
                    raw[i4 + 3] = int(round(a * 255))

    return Image.frombytes("RGBA", (w, h), bytes(raw))


def trim_and_normalize(
    rgba: Image.Image,
    target_size: Tuple[int, int],
    category: str,
    padding: int = 6,
) -> Image.Image:
    """Trims transparent borders and scales cleanly into target_size canvas."""
    alpha = rgba.getchannel("A")
    # Threshold alpha > 14 for clean bounding box (avoid faint dust pixels)
    mask = alpha.point(lambda v: 255 if v > 14 else 0)
    bbox = mask.getbbox()
    if bbox is None:
        return Image.new("RGBA", target_size, (0, 0, 0, 0))

    x0, y0, x1, y1 = bbox
    w, h = rgba.size
    # Add 2px source margin so anti-aliased edge pixels aren't clipped
    x0 = max(0, x0 - 2)
    y0 = max(0, y0 - 2)
    x1 = min(w, x1 + 2)
    y1 = min(h, y1 + 2)
    cropped = rgba.crop((x0, y0, x1, y1))

    tw, th = target_size
    avail_w = max(1, tw - padding * 2)
    avail_h = max(1, th - padding * 2)
    cw, ch = cropped.size
    scale = min(avail_w / cw, avail_h / ch)
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))

    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (tw, th), (0, 0, 0, 0))

    ox = (tw - nw) // 2
    if category == "floor":
        oy = (th - nh) // 2
    elif category == "character":
        oy = th - padding - nh
    else:
        # Stations grounded cleanly near bottom
        oy = th - padding - nh

    canvas.alpha_composite(resized, (ox, oy))
    return canvas


# ---------------------------------------------------------------------------
# Headless Chrome SVG -> Transparent PNG Renderer (4x supersampled)
# ---------------------------------------------------------------------------
def render_svg_to_rgba(svg_code: str, render_size: int = 640) -> Image.Image:
    with tempfile.TemporaryDirectory() as tmpdir:
        html_path = Path(tmpdir) / "sprite.html"
        png_path = Path(tmpdir) / "sprite.png"
        html = f"""<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body {{
    margin: 0;
    padding: 0;
    width: {render_size}px;
    height: {render_size}px;
    background: transparent;
    overflow: hidden;
  }}
  svg {{
    display: block;
    width: {render_size}px;
    height: {render_size}px;
  }}
</style>
</head>
<body>
{svg_code}
</body>
</html>"""
        html_path.write_text(html, encoding="utf-8")
        subprocess.run(
            [
                "google-chrome",
                "--headless=new",
                "--no-sandbox",
                "--disable-gpu",
                "--hide-scrollbars",
                "--default-background-color=00000000",
                f"--window-size={render_size},{render_size}",
                f"--screenshot={png_path}",
                f"file://{html_path}",
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        return Image.open(png_path).convert("RGBA")


# ---------------------------------------------------------------------------
# Hand-Painted Isometric Cartoon SVG Library (matching style_anchor palette)
# ---------------------------------------------------------------------------
INK = "#2a1b14"

SVG_DEFS_COMMON = """
  <defs>
    <!-- Skin tones (warm Egyptian olive-tan, matching style_anchor) -->
    <radialGradient id="skinHead" cx="42%" cy="35%" r="65%">
      <stop offset="0%" stop-color="#f0bd91"/>
      <stop offset="60%" stop-color="#dc9d6b"/>
      <stop offset="100%" stop-color="#b87649"/>
    </radialGradient>
    <linearGradient id="skinLimb" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#e8b082"/>
      <stop offset="100%" stop-color="#bc7a4c"/>
    </linearGradient>
    <!-- Brass / Gold -->
    <linearGradient id="brassGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fff0a6"/>
      <stop offset="35%" stop-color="#e8b743"/>
      <stop offset="75%" stop-color="#be8622"/>
      <stop offset="100%" stop-color="#875810"/>
    </linearGradient>
    <!-- Mint tea amber -->
    <linearGradient id="teaAmber" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#f7b731"/>
      <stop offset="60%" stop-color="#c96b18"/>
      <stop offset="100%" stop-color="#7c360a"/>
    </linearGradient>
    <!-- Hair dark brown/black -->
    <linearGradient id="hairDark" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#4d362c"/>
      <stop offset="50%" stop-color="#2e1e18"/>
      <stop offset="100%" stop-color="#1c120e"/>
    </linearGradient>
    <!-- Generator industrial yellow -->
    <linearGradient id="genYellowTop" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffe166"/>
      <stop offset="55%" stop-color="#f2b61d"/>
      <stop offset="100%" stop-color="#cc890e"/>
    </linearGradient>
    <linearGradient id="genYellowSide" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#e6a217"/>
      <stop offset="100%" stop-color="#a8680a"/>
    </linearGradient>
    <linearGradient id="metalDark" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#5a6578"/>
      <stop offset="50%" stop-color="#3a4250"/>
      <stop offset="100%" stop-color="#222731"/>
    </linearGradient>
    <linearGradient id="acTop" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#e8ecf2"/>
      <stop offset="100%" stop-color="#c8d0de"/>
    </linearGradient>
    <linearGradient id="acLeft" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#ced6e3"/>
      <stop offset="100%" stop-color="#9fabbe"/>
    </linearGradient>
    <linearGradient id="acRight" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#b4bfd1"/>
      <stop offset="100%" stop-color="#808ea6"/>
    </linearGradient>
    <radialGradient id="coalGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#fff4b8"/>
      <stop offset="45%" stop-color="#ff6b1a"/>
      <stop offset="80%" stop-color="#d9260d"/>
      <stop offset="100%" stop-color="#d9260d" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="cyanGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#80ffff"/>
      <stop offset="50%" stop-color="#00d2ff" stop-opacity="0.7"/>
      <stop offset="100%" stop-color="#00d2ff" stop-opacity="0"/>
    </radialGradient>
    <filter id="softGlow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="5" result="blur"/>
      <feMerge>
        <feMergeNode in="blur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>
  </defs>
"""


def svg_ac_generator() -> str:
    """Isometric 2:1 rugged yellow backup generator + split AC compressor unit."""
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640">
  {SVG_DEFS_COMMON}
  <!-- Compact steel mounting skid platform (2:1 isometric) -->
  <g stroke="{INK}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round">
    <!-- Base steel frame -->
    <polygon points="320,565 568,441 568,463 320,587" fill="#323846"/>
    <polygon points="320,565 72,441 72,463 320,587" fill="#464f61"/>
    <polygon points="320,317 568,441 320,565 72,441" fill="#5e687c"/>
    <!-- Diamond plate subtle texture lines -->
    <line x1="160" y1="400" x2="405" y2="522" stroke="#3c4454" stroke-width="3"/>
    <line x1="230" y1="364" x2="475" y2="486" stroke="#3c4454" stroke-width="3"/>
    <line x1="190" y1="496" x2="440" y2="372" stroke="#3c4454" stroke-width="3"/>
    <!-- Hazard yellow-black corner bumpers -->
    <polygon points="320,565 365,542 365,564 320,587" fill="#f2b61d"/>
    <polygon points="320,565 275,542 275,564 320,587" fill="#f2b61d"/>
  </g>

  <!-- BACK-RIGHT: Split Air Conditioner Outdoor Unit (تكييف) -->
  <g stroke="{INK}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round">
    <!-- Rubber mounting feet -->
    <polygon points="348,402 382,419 382,434 348,417" fill="#272c36"/>
    <polygon points="482,468 516,485 516,500 482,483" fill="#272c36"/>

    <!-- AC main isometric body -->
    <!-- Top face -->
    <polygon points="416,136 560,208 468,254 324,182" fill="url(#acTop)"/>
    <!-- Front-left (facing bottom-left) fan face -->
    <polygon points="324,182 468,254 468,468 324,396" fill="url(#acLeft)"/>
    <!-- Front-right louver & pipe face -->
    <polygon points="468,254 560,208 560,422 468,468" fill="url(#acRight)"/>

    <!-- Subtle top panel seam & vents -->
    <polygon points="416,154 532,212 468,244 352,186" fill="none" stroke="#8b96a9" stroke-width="3.5"/>

    <!-- Circular fan grille on front-left isometric face (skewed ellipse) -->
    <g transform="translate(392, 326) skewY(26.565)">
      <ellipse cx="0" cy="0" rx="54" ry="72" fill="#283140" stroke="{INK}" stroke-width="6"/>
      <ellipse cx="0" cy="0" rx="46" ry="62" fill="#1d2430" stroke="#4f5c73" stroke-width="3"/>
      <!-- Curved 3-blade fan inside -->
      <path d="M0,0 C-18,-20 -34,-12 -28,12 C-22,28 -6,20 0,0 Z" fill="#4f607a" stroke="{INK}" stroke-width="4"/>
      <path d="M0,0 C18,-28 36,-10 26,14 C16,28 4,14 0,0 Z" fill="#647896" stroke="{INK}" stroke-width="4"/>
      <path d="M0,0 C-12,26 14,48 24,28 C28,14 10,6 0,0 Z" fill="#415066" stroke="{INK}" stroke-width="4"/>
      <circle cx="0" cy="0" r="11" fill="#8b9db8" stroke="{INK}" stroke-width="4"/>
      <!-- Protective concentric wire grille -->
      <ellipse cx="0" cy="0" rx="38" ry="51" fill="none" stroke="#cfd8e6" stroke-width="3.5"/>
      <ellipse cx="0" cy="0" rx="22" ry="30" fill="none" stroke="#cfd8e6" stroke-width="3.5"/>
      <line x1="-50" y1="0" x2="50" y2="0" stroke="#cfd8e6" stroke-width="3.5"/>
      <line x1="0" y1="-68" x2="0" y2="68" stroke="#cfd8e6" stroke-width="3.5"/>
    </g>

    <!-- Cyan cooling status LED + brand badge plate -->
    <polygon points="338,205 376,224 376,238 338,219" fill="#2b3547" stroke="{INK}" stroke-width="3.5"/>
    <circle cx="348" cy="217" r="4.5" fill="#32f5ff" stroke="none" filter="url(#softGlow)"/>
    <circle cx="360" cy="223" r="3.5" fill="#47ff8e" stroke="none"/>

    <!-- Right side cooling louver slats -->
    <g stroke="#556175" stroke-width="4.5">
      <line x1="484" y1="274" x2="544" y2="244"/>
      <line x1="484" y1="292" x2="544" y2="262"/>
      <line x1="484" y1="310" x2="544" y2="280"/>
      <line x1="484" y1="328" x2="544" y2="298"/>
      <line x1="484" y1="346" x2="544" y2="316"/>
    </g>
    <!-- Insulated copper refrigerant pipes exiting right bottom -->
    <path d="M518,382 C545,392 558,370 554,344" fill="none" stroke="#cf7b46" stroke-width="11"/>
    <path d="M518,382 C545,392 558,370 554,344" fill="none" stroke="#f0a875" stroke-width="4"/>
    <circle cx="516" cy="382" r="8" fill="#4c576b" stroke="{INK}" stroke-width="4"/>
  </g>

  <!-- Heavy coiled orange power cable linking Generator to AC -->
  <g fill="none" stroke-linecap="round">
    <path d="M295,436 C332,462 384,458 418,430 C442,410 475,418 492,402" stroke="{INK}" stroke-width="18"/>
    <path d="M295,436 C332,462 384,458 418,430 C442,410 475,418 492,402" stroke="#f26b1d" stroke-width="10"/>
    <path d="M297,434 C332,459 384,455 418,427" stroke="#ffaa52" stroke-width="3"/>
  </g>

  <!-- FRONT-LEFT: Rugged Yellow Diesel Backup Generator (مولد كهرباء) -->
  <g stroke="{INK}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round">
    <!-- Wheels & rubber feet -->
    <ellipse cx="145" cy="458" rx="16" ry="22" fill="#242933"/>
    <ellipse cx="145" cy="458" rx="7" ry="10" fill="#7d899e" stroke-width="3.5"/>
    <ellipse cx="268" cy="520" rx="16" ry="22" fill="#242933"/>
    <ellipse cx="268" cy="520" rx="7" ry="10" fill="#7d899e" stroke-width="3.5"/>
    <ellipse cx="348" cy="480" rx="14" ry="19" fill="#242933"/>

    <!-- Back tubular steel roll-cage poles -->
    <line x1="216" y1="258" x2="216" y2="395" stroke="#222731" stroke-width="12"/>
    <line x1="364" y1="332" x2="364" y2="465" stroke="#222731" stroke-width="12"/>

    <!-- Dark metallic engine block inside cage -->
    <polygon points="150,362 280,427 346,394 216,329" fill="#465063"/>
    <polygon points="150,362 280,427 280,492 150,427" fill="url(#metalDark)"/>
    <polygon points="280,427 346,394 346,459 280,492" fill="#262c38"/>

    <!-- Engine cooling fins & alternator cylinder -->
    <g stroke="#1b1f29" stroke-width="4">
      <line x1="168" y1="388" x2="225" y2="416"/>
      <line x1="168" y1="402" x2="225" y2="430"/>
      <line x1="168" y1="416" x2="225" y2="444"/>
    </g>
    <!-- Red recoil pull-starter housing -->
    <g transform="translate(242, 444) skewY(26.565)">
      <ellipse cx="0" cy="0" rx="22" ry="28" fill="#d93829" stroke="{INK}" stroke-width="5"/>
      <ellipse cx="0" cy="0" rx="12" ry="15" fill="#2e3542" stroke="{INK}" stroke-width="3.5"/>
      <circle cx="0" cy="0" r="5" fill="#c7d0de" stroke="{INK}" stroke-width="2.5"/>
    </g>
    <!-- Exhaust muffler box -->
    <polygon points="146,348 186,368 186,404 146,384" fill="#5b6475" stroke="{INK}" stroke-width="5"/>
    <circle cx="158" cy="368" r="6" fill="#1e222b" stroke="{INK}" stroke-width="3"/>

    <!-- Front-right electrical control panel -->
    <polygon points="286,408 352,375 352,448 286,481" fill="#202530" stroke="{INK}" stroke-width="5.5"/>
    <!-- Analog voltmeter dial -->
    <ellipse cx="308" cy="414" rx="11" ry="13" fill="#fff6d6" stroke="{INK}" stroke-width="3.5"/>
    <line x1="308" y1="414" x2="314" y2="406" stroke="#d93829" stroke-width="3"/>
    <!-- Breaker switches & power sockets -->
    <rect x="326" y="394" width="14" height="14" rx="2" fill="#e63946" stroke="{INK}" stroke-width="3"/>
    <circle cx="333" cy="422" r="5" fill="#32ff7e" stroke="{INK}" stroke-width="2.5"/>
    <rect x="297" y="438" width="17" height="19" rx="3" fill="#465166" stroke="{INK}" stroke-width="3"/>
    <rect x="322" y="426" width="17" height="19" rx="3" fill="#465166" stroke="{INK}" stroke-width="3"/>

    <!-- Bold Yellow Fuel Tank on top -->
    <!-- Tank top -->
    <polygon points="216,246 358,317 282,355 140,284" fill="url(#genYellowTop)"/>
    <!-- Tank front-left -->
    <polygon points="140,284 282,355 282,392 140,321" fill="url(#genYellowSide)"/>
    <!-- Tank front-right -->
    <polygon points="282,355 358,317 358,354 282,392" fill="#ba760d"/>
    <!-- Glossy highlight stripe on tank -->
    <polygon points="216,257 328,313 308,323 196,267" fill="#fff2a8" opacity="0.55" stroke="none"/>
    <!-- Metallic fuel cap -->
    <ellipse cx="222" cy="285" rx="17" ry="10" fill="#454e5e" stroke="{INK}" stroke-width="4.5"/>
    <ellipse cx="222" cy="281" rx="13" ry="7" fill="#828fa6" stroke="{INK}" stroke-width="3.5"/>
    <!-- Lightning bolt decal on tank side -->
    <polygon points="208,334 222,324 216,338 228,342 212,358 218,343 206,339" fill="#2a1b14" stroke="none"/>

    <!-- Front tubular steel roll-cage frame (drawn over engine) -->
    <g fill="none" stroke="{INK}" stroke-width="15" stroke-linecap="round" stroke-linejoin="round">
      <polyline points="122,424 122,276 278,354 278,504"/>
      <polyline points="122,276 212,231 368,309 278,354"/>
      <polyline points="278,504 368,459 368,309"/>
      <line x1="122" y1="424" x2="278" y2="504"/>
    </g>
    <g fill="none" stroke="#363d4d" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round">
      <polyline points="122,424 122,276 278,354 278,504"/>
      <polyline points="122,276 212,231 368,309 278,354"/>
      <polyline points="278,504 368,459 368,309"/>
      <line x1="122" y1="424" x2="278" y2="504"/>
    </g>
    <!-- Yellow corner grip accent on roll cage -->
    <line x1="158" y1="258" x2="188" y2="243" stroke="#f2b61d" stroke-width="8"/>
  </g>
</svg>"""


def _char_head_base(
    hair_svg: str,
    mustache_svg: str = "",
    beard_svg: str = "",
    mouth_svg: str = "",
    brows_svg: str = "",
    extra_face_svg: str = "",
    head_cy: int = 186,
) -> str:
    """Shared expressive Clash-of-Clans / Overcooked cartoon character head facing bottom-right."""
    dy = head_cy - 186
    return f"""
  <g transform="translate(0,{dy})" stroke="{INK}" stroke-width="7.5" stroke-linejoin="round" stroke-linecap="round">
    <!-- Neck -->
    <path d="M292,248 L338,248 L342,282 L288,282 Z" fill="#c9885b"/>
    <!-- Left ear -->
    <ellipse cx="242" cy="196" rx="16" ry="22" fill="#d99666"/>
    <path d="M242,188 C236,194 236,202 243,205" fill="none" stroke="#9e623a" stroke-width="4"/>
    <!-- Round expressive cartoon head -->
    <ellipse cx="322" cy="186" rx="78" ry="74" fill="url(#skinHead)"/>
    {beard_svg}
    <!-- Rosy warm cheek accents -->
    <ellipse cx="294" cy="212" rx="14" ry="8" fill="#e87461" opacity="0.35" stroke="none"/>
    <ellipse cx="378" cy="209" rx="11" ry="7" fill="#e87461" opacity="0.35" stroke="none"/>
    <!-- Expressive eyes (shifted right for 3/4 bottom-right facing) -->
    <g>
      <!-- Left eye -->
      <ellipse cx="318" cy="184" rx="13" ry="16" fill="#ffffff" stroke="{INK}" stroke-width="4.5"/>
      <ellipse cx="322" cy="185" rx="7.5" ry="9.5" fill="#241610" stroke="none"/>
      <circle cx="325" cy="180" r="3.4" fill="#ffffff" stroke="none"/>
      <!-- Right eye -->
      <ellipse cx="364" cy="182" rx="12" ry="15" fill="#ffffff" stroke="{INK}" stroke-width="4.5"/>
      <ellipse cx="367" cy="183" rx="7" ry="9" fill="#241610" stroke="none"/>
      <circle cx="370" cy="178" r="3.2" fill="#ffffff" stroke="none"/>
    </g>
    <!-- Cute stylized cartoon nose -->
    <path d="M348,188 C358,196 359,206 346,208" fill="#dc9867" stroke="{INK}" stroke-width="5"/>
    {brows_svg}
    {mouth_svg}
    {mustache_svg}
    {extra_face_svg}
    {hair_svg}
  </g>
"""


def svg_char_hanafy() -> str:
    """المعلم حنفي — Jolly mustached Egyptian café boss in cream galabeya & burgundy gold vest holding ledger & cash."""
    hair = f"""
      <path d="M244,174 C240,122 278,104 326,108 C368,112 396,134 396,164 C382,144 358,136 322,138 C288,140 264,154 252,184 Z" fill="url(#hairDark)"/>
      <!-- Subtle distinguished silver sideburn -->
      <path d="M250,174 C252,184 258,190 262,188" fill="none" stroke="#b8b5b0" stroke-width="5"/>
    """
    brows = f"""
      <path d="M300,164 C310,156 324,156 333,163" fill="none" stroke="{INK}" stroke-width="7"/>
      <path d="M352,162 C360,155 372,155 380,162" fill="none" stroke="{INK}" stroke-width="7"/>
    """
    mouth = f"""
      <path d="M322,222 C336,238 362,236 372,220 Z" fill="#8f2929" stroke="{INK}" stroke-width="4.5"/>
      <path d="M328,223 L366,222" stroke="#ffffff" stroke-width="5"/>
    """
    mustache = f"""
      <!-- Iconic glorious Egyptian handlebar mustache -->
      <path d="M346,210 C334,202 312,204 298,216 C288,224 278,218 282,210 C288,200 298,202 302,208 C314,196 336,196 348,204 C360,196 378,198 386,210 C392,218 398,212 394,205 C402,208 400,224 388,224 C374,224 360,214 346,210 Z" fill="url(#hairDark)" stroke="{INK}" stroke-width="5"/>
    """
    head = _char_head_base(hair, mustache_svg=mustache, mouth_svg=mouth, brows_svg=brows, head_cy=176)
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640">
  {SVG_DEFS_COMMON}
  <defs>
    <linearGradient id="galabeyaCream" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fdf7e7"/>
      <stop offset="65%" stop-color="#ecddc0"/>
      <stop offset="100%" stop-color="#cbb48b"/>
    </linearGradient>
    <linearGradient id="vestBurgundy" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#b53344"/>
      <stop offset="60%" stop-color="#871f2e"/>
      <stop offset="100%" stop-color="#5c131d"/>
    </linearGradient>
  </defs>

  <g stroke="{INK}" stroke-width="7.5" stroke-linejoin="round" stroke-linecap="round">
    <!-- Traditional Egyptian red-brown leather markoub shoes -->
    <ellipse cx="272" cy="574" rx="40" ry="20" fill="#7d321c"/>
    <ellipse cx="366" cy="580" rx="44" ry="21" fill="#8f3b22"/>
    <path d="M250,570 C268,562 288,564 300,570" fill="none" stroke="#c96e4b" stroke-width="3.5"/>
    <path d="M342,576 C362,568 384,570 398,576" fill="none" stroke="#c96e4b" stroke-width="3.5"/>

    <!-- Plump cream Egyptian galabeya robe -->
    <path d="M236,274 C216,348 202,464 214,556 C258,578 382,580 426,554 C438,464 422,350 400,272 Z" fill="url(#galabeyaCream)"/>
    <!-- Soft robe fold lines -->
    <path d="M266,434 C262,482 264,524 270,564" fill="none" stroke="#c2aa82" stroke-width="5"/>
    <path d="M368,438 C374,484 374,522 368,562" fill="none" stroke="#c2aa82" stroke-width="5"/>
    <!-- Galabeya collar opening -->
    <path d="M286,262 L322,318 L356,262" fill="#f7efdc" stroke="{INK}" stroke-width="6"/>

    <!-- Ornate burgundy velvet vest (سديري) with gold trim -->
    <path d="M242,272 C226,330 228,392 238,434 L318,442 L318,314 L284,264 Z" fill="url(#vestBurgundy)"/>
    <path d="M398,272 C414,330 412,392 400,434 L326,442 L326,314 L356,264 Z" fill="url(#vestBurgundy)"/>
    <!-- Gold embroidered trim along vest edges -->
    <path d="M244,424 L314,432" stroke="#f0be46" stroke-width="6"/>
    <path d="M330,432 L396,424" stroke="#f0be46" stroke-width="6"/>
    <path d="M312,318 L312,434" stroke="#f0be46" stroke-width="5"/>
    <path d="M332,318 L332,434" stroke="#f0be46" stroke-width="5"/>
    <!-- Golden brass buttons & pocket watch chain -->
    <circle cx="304" cy="348" r="5" fill="#f5c84c" stroke="{INK}" stroke-width="3"/>
    <circle cx="304" cy="378" r="5" fill="#f5c84c" stroke="{INK}" stroke-width="3"/>
    <circle cx="304" cy="408" r="5" fill="#f5c84c" stroke="{INK}" stroke-width="3"/>
    <path d="M334,378 C354,404 378,402 390,384" fill="none" stroke="#f5c84c" stroke-width="5.5"/>

    <!-- Left arm holding leather cafe ledger book -->
    <path d="M238,284 C194,306 184,358 210,398 L252,386 C236,360 242,334 256,316 Z" fill="url(#galabeyaCream)"/>
    <!-- Open leather ledger book -->
    <g transform="translate(152, 344) rotate(-14)">
      <rect x="0" y="16" width="112" height="74" rx="8" fill="#6b341e"/>
      <polygon points="8,16 56,6 56,74 8,82" fill="#fff7e3" stroke="{INK}" stroke-width="5"/>
      <polygon points="56,6 106,16 106,82 56,74" fill="#f5e7c6" stroke="{INK}" stroke-width="5"/>
      <line x1="18" y1="30" x2="48" y2="25" stroke="#8a6e52" stroke-width="3.5"/>
      <line x1="18" y1="45" x2="48" y2="40" stroke="#8a6e52" stroke-width="3.5"/>
      <line x1="18" y1="60" x2="46" y2="56" stroke="#8a6e52" stroke-width="3.5"/>
      <line x1="64" y1="25" x2="94" y2="30" stroke="#8a6e52" stroke-width="3.5"/>
      <line x1="64" y1="40" x2="94" y2="45" stroke="#8a6e52" stroke-width="3.5"/>
      <line x1="64" y1="56" x2="92" y2="60" stroke="#8a6e52" stroke-width="3.5"/>
    </g>
    <!-- Left hand gripping ledger -->
    <circle cx="228" cy="396" r="22" fill="url(#skinLimb)"/>

    <!-- Right arm holding fanned Egyptian banknotes -->
    <path d="M402,286 C442,306 458,348 446,386 L406,380 C414,354 406,332 392,318 Z" fill="url(#galabeyaCream)"/>
    <!-- Fanned green cash bills -->
    <g transform="translate(428, 312)">
      <rect x="0" y="10" width="66" height="36" rx="4" fill="#3a8f54" transform="rotate(-24 33 28)"/>
      <rect x="8" y="14" width="66" height="36" rx="4" fill="#52b56e" transform="rotate(-8 41 32)"/>
      <rect x="14" y="20" width="66" height="36" rx="4" fill="#6ad186" transform="rotate(10 47 38)"/>
      <circle cx="48" cy="38" r="9" fill="#3a8f54" stroke="{INK}" stroke-width="3"/>
      <rect x="36" y="20" width="14" height="36" fill="#f0c048" stroke="{INK}" stroke-width="3.5" transform="rotate(10 47 38)"/>
    </g>
    <!-- Right hand -->
    <circle cx="436" cy="378" r="22" fill="url(#skinLimb)"/>
  </g>
  {head}
</svg>"""


def svg_char_abdo() -> str:
    """عبده ولعة — Egyptian shisha master in teal shirt & heavy apron holding glowing coal tongs & ornate hookah."""
    hair = f"""
      <path d="M244,174 C242,118 282,98 332,104 C374,108 398,128 398,158 C382,138 358,132 330,134 C308,135 288,124 274,140 C262,152 254,168 250,182 Z" fill="url(#hairDark)"/>
      <!-- Tousled top tuft -->
      <path d="M312,104 C324,84 352,86 364,106" fill="url(#hairDark)"/>
    """
    beard = f"""
      <path d="M266,216 C284,258 366,262 392,220 C376,246 312,250 266,216 Z" fill="#38251d" stroke="none" opacity="0.72"/>
    """
    brows = f"""
      <path d="M300,164 C312,158 326,160 334,166" fill="none" stroke="{INK}" stroke-width="7"/>
      <path d="M352,165 C362,158 374,158 382,164" fill="none" stroke="{INK}" stroke-width="7"/>
    """
    mouth = f"""
      <path d="M326,220 C342,232 362,228 374,216" fill="none" stroke="{INK}" stroke-width="6"/>
    """
    mustache = f"""
      <path d="M322,212 C334,205 362,204 374,212" fill="none" stroke="{INK}" stroke-width="7.5"/>
    """
    head = _char_head_base(hair, mustache_svg=mustache, beard_svg=beard, mouth_svg=mouth, brows_svg=brows, head_cy=176)
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640">
  {SVG_DEFS_COMMON}
  <defs>
    <linearGradient id="tealShirt" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#2fa2ab"/>
      <stop offset="100%" stop-color="#195c63"/>
    </linearGradient>
    <linearGradient id="apronDark" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#544741"/>
      <stop offset="100%" stop-color="#302724"/>
    </linearGradient>
    <linearGradient id="rubyGlass" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ff6b7a"/>
      <stop offset="50%" stop-color="#d41e3a"/>
      <stop offset="100%" stop-color="#7a0d20"/>
    </linearGradient>
  </defs>

  <g stroke="{INK}" stroke-width="7.5" stroke-linejoin="round" stroke-linecap="round">
    <!-- Ornate ruby & brass shisha hookah carried at left side -->
    <g transform="translate(152, 240)">
      <!-- Glowing clay head with hot coal -->
      <ellipse cx="44" cy="46" rx="18" ry="12" fill="#a84829"/>
      <circle cx="44" cy="36" r="16" fill="url(#coalGlow)" stroke="none" filter="url(#softGlow)"/>
      <rect x="37" y="29" width="14" height="12" rx="3" fill="#ff5e14" stroke="{INK}" stroke-width="3.5"/>
      <!-- Brass ashtray plate & stem -->
      <ellipse cx="44" cy="68" rx="30" ry="10" fill="url(#brassGrad)"/>
      <path d="M36,68 L52,68 L56,162 L32,162 Z" fill="url(#brassGrad)"/>
      <ellipse cx="44" cy="112" rx="16" ry="10" fill="url(#brassGrad)"/>
      <!-- Ruby glass vase base -->
      <path d="M26,162 C6,194 4,242 20,256 L68,256 C84,242 82,194 62,162 Z" fill="url(#rubyGlass)"/>
      <!-- Glass specular reflection -->
      <path d="M26,184 C20,204 20,224 28,238" fill="none" stroke="#ffbec6" stroke-width="5" opacity="0.7"/>
      <!-- Coiled shisha hose -->
      <path d="M56,146 C94,154 102,202 78,228" fill="none" stroke="#b32436" stroke-width="11"/>
      <path d="M56,146 C94,154 102,202 78,228" fill="none" stroke="#e8b743" stroke-width="3" stroke-dasharray="6 8"/>
    </g>

    <!-- Legs & boots -->
    <path d="M266,456 L260,552 L306,554 L314,458 Z" fill="#2c3545"/>
    <path d="M326,458 L338,554 L384,552 L374,456 Z" fill="#242c3a"/>
    <ellipse cx="282" cy="568" rx="34" ry="18" fill="#4a3125"/>
    <ellipse cx="366" cy="574" rx="38" ry="19" fill="#593b2c"/>

    <!-- Casual teal shirt torso -->
    <path d="M248,274 C236,332 238,412 248,464 L394,464 C402,410 402,332 388,274 Z" fill="url(#tealShirt)"/>

    <!-- Rugged heavy canvas apron -->
    <path d="M266,304 L374,304 L388,488 C356,502 284,502 252,488 Z" fill="url(#apronDark)"/>
    <!-- Apron leather neck/waist straps & brass rivets -->
    <path d="M282,274 L282,308" stroke="#9e5a2b" stroke-width="9"/>
    <path d="M358,274 L358,308" stroke="#9e5a2b" stroke-width="9"/>
    <circle cx="282" cy="316" r="6" fill="#e8b743" stroke="{INK}" stroke-width="3.5"/>
    <circle cx="358" cy="316" r="6" fill="#e8b743" stroke="{INK}" stroke-width="3.5"/>
    <!-- Front tool pocket -->
    <rect x="282" y="394" width="76" height="54" rx="8" fill="#3f342f" stroke="{INK}" stroke-width="5.5"/>
    <line x1="286" y1="406" x2="354" y2="406" stroke="#c98c4a" stroke-width="3" stroke-dasharray="6 5"/>

    <!-- Left arm holding hookah stem -->
    <path d="M248,292 C214,312 198,354 214,394 L246,386 C238,360 242,340 258,324 Z" fill="url(#tealShirt)"/>
    <circle cx="212" cy="388" r="21" fill="url(#skinLimb)"/>

    <!-- Right arm raised holding gleaming coal tongs + glowing charcoal! -->
    <path d="M388,292 C426,306 456,334 468,364 L434,376 C422,352 406,334 384,324 Z" fill="url(#tealShirt)"/>
    <circle cx="458" cy="368" r="22" fill="url(#skinLimb)"/>
    <!-- Silver metal shisha tongs -->
    <g transform="translate(462, 356) rotate(-32)">
      <path d="M-8,8 L72,-12 L74,-2 L-6,16 Z" fill="#cfd8e6" stroke="{INK}" stroke-width="5"/>
      <path d="M-4,16 L76,12 L74,22 L-6,24 Z" fill="#a8b5c9" stroke="{INK}" stroke-width="5"/>
      <!-- Glowing fiery orange-red shisha coal gripped in tongs -->
      <circle cx="84" cy="2" r="34" fill="url(#coalGlow)" stroke="none" filter="url(#softGlow)"/>
      <rect x="68" y="-12" width="26" height="26" rx="5" fill="#ff5c14" stroke="{INK}" stroke-width="5"/>
      <rect x="74" y="-6" width="12" height="12" rx="2" fill="#ffe066" stroke="none"/>
    </g>
  </g>
  {head}
</svg>"""


def svg_char_tamer() -> str:
    """كابتن تامر — Cool Egyptian cyber café manager in navy/cyan esports hoodie, RGB headset around neck, holding tablet."""
    hair = f"""
      <!-- Stylish modern fade esports haircut -->
      <path d="M250,164 C248,118 286,92 338,98 C378,104 402,124 400,152 C384,132 356,126 326,130 C294,134 270,148 258,172 Z" fill="url(#hairDark)"/>
      <path d="M320,98 C344,82 378,90 394,116 C374,108 350,108 320,112 Z" fill="#3d2921"/>
    """
    brows = f"""
      <path d="M300,164 C312,158 326,160 334,166" fill="none" stroke="{INK}" stroke-width="7"/>
      <path d="M352,164 C362,156 374,156 382,162" fill="none" stroke="{INK}" stroke-width="7"/>
    """
    mouth = f"""
      <!-- Cool confident smirk -->
      <path d="M328,220 C346,228 366,224 378,212" fill="none" stroke="{INK}" stroke-width="6"/>
    """
    head = _char_head_base(hair, mouth_svg=mouth, brows_svg=brows, head_cy=176)
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640">
  {SVG_DEFS_COMMON}
  <defs>
    <linearGradient id="cyberHoodie" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#35466b"/>
      <stop offset="55%" stop-color="#202a42"/>
      <stop offset="100%" stop-color="#131929"/>
    </linearGradient>
    <linearGradient id="neonCyanMag" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#2ef2ff"/>
      <stop offset="100%" stop-color="#ff3eb5"/>
    </linearGradient>
  </defs>

  <g stroke="{INK}" stroke-width="7.5" stroke-linejoin="round" stroke-linecap="round">
    <!-- Dark esports joggers & neon-trimmed sneakers -->
    <path d="M268,452 L262,550 L306,552 L314,454 Z" fill="#1e2433"/>
    <path d="M326,454 L340,552 L384,550 L374,452 Z" fill="#171c29"/>
    <!-- Sneakers with glowing cyan soles -->
    <ellipse cx="282" cy="568" rx="36" ry="18" fill="#2c364d"/>
    <path d="M250,574 C272,584 298,584 316,574" fill="none" stroke="#2ef2ff" stroke-width="6"/>
    <ellipse cx="368" cy="574" rx="40" ry="19" fill="#323e57"/>
    <path d="M332,580 C356,590 386,590 404,580" fill="none" stroke="#ff3eb5" stroke-width="6"/>

    <!-- Sleek esports zip-up hoodie -->
    <path d="M242,272 C226,336 228,412 242,462 L398,462 C410,410 410,334 394,272 Z" fill="url(#cyberHoodie)"/>
    <!-- Glowing cyan & magenta piping stripes on hoodie -->
    <path d="M252,324 L302,344" stroke="#2ef2ff" stroke-width="6"/>
    <path d="M388,324 L338,344" stroke="#ff3eb5" stroke-width="6"/>
    <!-- Inner dark graphic tee & zipper -->
    <polygon points="292,276 348,276 336,462 304,462" fill="#182033"/>
    <polygon points="310,342 330,342 320,378" fill="url(#neonCyanMag)" stroke="none"/>
    <!-- Hoodie hood collar -->
    <path d="M254,268 C272,298 368,298 386,268" fill="#283552"/>

    <!-- Left arm holding energy drink can -->
    <path d="M242,288 C206,312 194,358 210,396 L246,388 C236,362 242,338 256,322 Z" fill="url(#cyberHoodie)"/>
    <!-- Energy drink can -->
    <g transform="translate(184, 344) rotate(-14)">
      <rect x="0" y="0" width="34" height="58" rx="8" fill="#23345c"/>
      <rect x="4" y="12" width="26" height="32" fill="#2ef2ff" stroke="none" opacity="0.85"/>
      <polygon points="18,16 10,30 17,30 14,42 25,26 18,26" fill="#ff3eb5" stroke="none"/>
    </g>
    <circle cx="222" cy="390" r="20" fill="url(#skinLimb)"/>

    <!-- Right arm holding glowing esports tournament tablet -->
    <path d="M394,288 C432,308 450,348 442,388 L406,384 C412,356 404,334 388,320 Z" fill="url(#cyberHoodie)"/>
    <!-- Glowing tablet -->
    <g transform="translate(416, 326) rotate(12)">
      <rect x="0" y="0" width="84" height="62" rx="10" fill="#1c2333"/>
      <rect x="8" y="8" width="68" height="46" rx="5" fill="#165a72" stroke="none"/>
      <polyline points="16,42 32,26 48,34 66,16" fill="none" stroke="#32f5ff" stroke-width="5"/>
      <circle cx="66" cy="16" r="5" fill="#ff3eb5" stroke="none"/>
    </g>
    <circle cx="430" cy="384" r="21" fill="url(#skinLimb)"/>
  </g>

  {head}

  <!-- Iconic RGB Gaming Headset resting around neck (over collar & chin) -->
  <g stroke="{INK}" stroke-width="6.5" stroke-linejoin="round" stroke-linecap="round">
    <path d="M270,270 C286,308 358,310 376,272" fill="none" stroke="#2c354a" stroke-width="14"/>
    <path d="M270,270 C286,308 358,310 376,272" fill="none" stroke="#2ef2ff" stroke-width="4"/>
    <!-- Left earcup -->
    <ellipse cx="272" cy="276" rx="22" ry="26" fill="#242c40"/>
    <ellipse cx="272" cy="276" rx="12" ry="15" fill="#2ef2ff" stroke="{INK}" stroke-width="3.5"/>
    <!-- Right earcup -->
    <ellipse cx="372" cy="276" rx="22" ry="26" fill="#242c40"/>
    <ellipse cx="372" cy="276" rx="12" ry="15" fill="#ff3eb5" stroke="{INK}" stroke-width="3.5"/>
    <!-- Boom mic -->
    <path d="M286,292 C304,306 322,304 334,296" fill="none" stroke="#1e2433" stroke-width="6"/>
    <circle cx="336" cy="295" r="5.5" fill="#ff3eb5"/>
  </g>
</svg>"""


def svg_char_belya() -> str:
    """بلية — Energetic young Egyptian tea runner hustling with a brass tray of mint tea glasses!"""
    hair = f"""
      <!-- Energetic messy youthful dark hair -->
      <path d="M242,174 C236,120 278,94 328,98 C372,102 400,124 398,156 C380,136 356,132 328,136 C298,140 270,152 252,180 Z" fill="url(#hairDark)"/>
      <path d="M294,104 C308,76 340,74 352,98" fill="url(#hairDark)"/>
      <path d="M342,100 C362,80 388,92 384,116" fill="url(#hairDark)"/>
    """
    brows = f"""
      <path d="M300,160 C312,150 326,152 334,160" fill="none" stroke="{INK}" stroke-width="6.5"/>
      <path d="M352,158 C362,148 374,150 382,158" fill="none" stroke="{INK}" stroke-width="6.5"/>
    """
    mouth = f"""
      <!-- Huge enthusiastic joyful grin -->
      <path d="M318,214 C336,242 366,238 380,212 Z" fill="#9c2929" stroke="{INK}" stroke-width="4.5"/>
      <path d="M324,216 L374,215" stroke="#ffffff" stroke-width="6"/>
    """
    head = _char_head_base(hair, mouth_svg=mouth, brows_svg=brows, head_cy=188)
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640">
  {SVG_DEFS_COMMON}
  <defs>
    <linearGradient id="mustardTee" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#f7be38"/>
      <stop offset="60%" stop-color="#e09419"/>
      <stop offset="100%" stop-color="#b0690d"/>
    </linearGradient>
    <linearGradient id="jeansBlue" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4c7cb5"/>
      <stop offset="100%" stop-color="#2a4b75"/>
    </linearGradient>
  </defs>

  <g stroke="{INK}" stroke-width="7.5" stroke-linejoin="round" stroke-linecap="round">
    <!-- Dynamic hustling stride legs (blue jeans & sporty red-white sneakers) -->
    <path d="M266,456 L224,548 L266,558 L310,468 Z" fill="url(#jeansBlue)"/>
    <path d="M326,460 L372,546 L414,536 L370,454 Z" fill="#2c4f7a"/>
    <!-- Sneakers -->
    <ellipse cx="240" cy="568" rx="38" ry="18" fill="#d93829"/>
    <path d="M208,572 L272,574" stroke="#ffffff" stroke-width="7"/>
    <ellipse cx="398" cy="554" rx="40" ry="18" fill="#e64537"/>
    <path d="M364,558 L432,558" stroke="#ffffff" stroke-width="7"/>

    <!-- Youthful mustard-gold t-shirt torso -->
    <path d="M254,284 C238,342 242,412 256,464 L386,464 C396,410 396,342 380,284 Z" fill="url(#mustardTee)"/>
    <!-- Red & white checkered ahwa cloth towel slung over left shoulder -->
    <path d="M254,282 C238,314 236,368 248,408 L290,404 C280,362 282,318 292,284 Z" fill="#fff7e8"/>
    <g stroke="#d93829" stroke-width="5">
      <line x1="250" y1="312" x2="286" y2="310"/>
      <line x1="246" y1="342" x2="282" y2="340"/>
      <line x1="246" y1="372" x2="284" y2="370"/>
      <line x1="268" y1="288" x2="264" y2="402"/>
    </g>

    <!-- Left arm swinging dynamically for balance -->
    <path d="M252,302 C210,322 184,364 198,396 L228,392 C222,368 232,344 256,332 Z" fill="url(#skinLimb)"/>
    <circle cx="204" cy="396" r="20" fill="url(#skinLimb)"/>

    <!-- Right arm raised high carrying the gleaming brass tea tray! -->
    <path d="M378,298 C416,284 452,256 462,216 L432,212 C422,240 400,258 372,268 Z" fill="url(#skinLimb)"/>
    <circle cx="448" cy="212" r="20" fill="url(#skinLimb)"/>
  </g>

  {head}

  <!-- Gleaming Round Golden Brass Tea Tray balanced overhead/right with 3 mint tea glasses -->
  <g transform="translate(362, 74)" stroke="{INK}" stroke-width="6.5" stroke-linejoin="round" stroke-linecap="round">
    <!-- Brass tray ellipse -->
    <ellipse cx="96" cy="126" rx="98" ry="30" fill="#a87018"/>
    <ellipse cx="96" cy="118" rx="96" ry="28" fill="url(#brassGrad)"/>
    <ellipse cx="96" cy="118" rx="76" ry="18" fill="none" stroke="#fff2b2" stroke-width="3.5" opacity="0.7"/>

    <!-- Glass 1 (left) -->
    <g transform="translate(36, 54)">
      <path d="M6,10 L40,10 L35,62 C34,66 12,66 11,62 Z" fill="url(#teaAmber)"/>
      <ellipse cx="23" cy="10" rx="17" ry="6" fill="#ffd970"/>
      <path d="M18,6 C10,-8 2,-4 12,8 Z" fill="#38b856" stroke="{INK}" stroke-width="3.5"/>
      <path d="M26,6 C34,-10 42,-4 30,8 Z" fill="#4cd66c" stroke="{INK}" stroke-width="3.5"/>
      <line x1="14" y1="20" x2="16" y2="50" stroke="#ffffff" stroke-width="3.5" opacity="0.65"/>
    </g>
    <!-- Glass 2 (center-front) -->
    <g transform="translate(76, 62)">
      <path d="M6,10 L42,10 L37,64 C36,68 12,68 11,64 Z" fill="url(#teaAmber)"/>
      <ellipse cx="24" cy="10" rx="18" ry="6" fill="#ffd970"/>
      <path d="M20,6 C12,-10 4,-4 14,8 Z" fill="#38b856" stroke="{INK}" stroke-width="3.5"/>
      <path d="M28,6 C36,-10 44,-4 32,8 Z" fill="#4cd66c" stroke="{INK}" stroke-width="3.5"/>
      <line x1="15" y1="20" x2="17" y2="52" stroke="#ffffff" stroke-width="3.5" opacity="0.65"/>
    </g>
    <!-- Glass 3 (right) -->
    <g transform="translate(116, 52)">
      <path d="M6,10 L40,10 L35,62 C34,66 12,66 11,62 Z" fill="url(#teaAmber)"/>
      <ellipse cx="23" cy="10" rx="17" ry="6" fill="#ffd970"/>
      <path d="M18,6 C10,-8 2,-4 12,8 Z" fill="#38b856" stroke="{INK}" stroke-width="3.5"/>
      <line x1="14" y1="20" x2="16" y2="50" stroke="#ffffff" stroke-width="3.5" opacity="0.65"/>
    </g>
    <!-- Gentle steam wisps -->
    <path d="M64,34 C58,20 72,14 66,2" fill="none" stroke="#fff7e3" stroke-width="4.5" opacity="0.8"/>
    <path d="M104,38 C98,22 114,16 108,2" fill="none" stroke="#fff7e3" stroke-width="4.5" opacity="0.8"/>
  </g>
</svg>"""


def svg_char_customer_ahwa() -> str:
    """عم سيد / أحمد تفاحتين — Friendly Egyptian ahwa regular in sky-blue striped galabeya holding mint tea & tasbih."""
    hair = f"""
      <path d="M244,174 C242,122 280,104 328,108 C368,112 396,132 396,160 C380,142 356,136 324,138 C290,140 264,154 252,182 Z" fill="#463a35"/>
      <!-- Salt & pepper streaks -->
      <path d="M262,142 C276,132 292,128 308,128" fill="none" stroke="#a6a19c" stroke-width="5"/>
    """
    brows = f"""
      <path d="M300,164 C312,156 326,156 334,164" fill="none" stroke="#463a35" stroke-width="6.5"/>
      <path d="M352,162 C362,154 374,156 382,162" fill="none" stroke="#463a35" stroke-width="6.5"/>
    """
    mouth = f"""
      <path d="M324,220 C340,234 362,232 374,218" fill="none" stroke="{INK}" stroke-width="5.5"/>
    """
    mustache = f"""
      <path d="M318,210 C332,200 364,200 378,210 C366,216 330,216 318,210 Z" fill="#4f433d" stroke="{INK}" stroke-width="4.5"/>
    """
    head = _char_head_base(hair, mustache_svg=mustache, mouth_svg=mouth, brows_svg=brows, head_cy=178)
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640">
  {SVG_DEFS_COMMON}
  <defs>
    <linearGradient id="skyGalabeya" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#89bce0"/>
      <stop offset="60%" stop-color="#5d94bd"/>
      <stop offset="100%" stop-color="#3e6f96"/>
    </linearGradient>
    <linearGradient id="oliveVest" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#7c8f52"/>
      <stop offset="100%" stop-color="#4e5e31"/>
    </linearGradient>
  </defs>

  <g stroke="{INK}" stroke-width="7.5" stroke-linejoin="round" stroke-linecap="round">
    <!-- Warm brown sandals -->
    <ellipse cx="276" cy="574" rx="38" ry="19" fill="#7d4a26"/>
    <ellipse cx="366" cy="580" rx="42" ry="20" fill="#8f562e"/>

    <!-- Classic sky-blue striped Egyptian cotton galabeya -->
    <path d="M244,276 C224,352 214,464 226,556 C272,576 376,576 416,554 C428,464 414,352 396,276 Z" fill="url(#skyGalabeya)"/>
    <!-- Subtle vertical woven stripes -->
    <g stroke="#b3d7f2" stroke-width="4" opacity="0.65">
      <line x1="264" y1="300" x2="254" y2="556"/>
      <line x1="296" y1="306" x2="290" y2="562"/>
      <line x1="330" y1="306" x2="332" y2="564"/>
      <line x1="364" y1="302" x2="372" y2="560"/>
      <line x1="392" y1="312" x2="402" y2="552"/>
    </g>

    <!-- Casual olive waistcoat -->
    <path d="M250,276 C236,332 238,392 248,432 L316,436 L316,316 L284,268 Z" fill="url(#oliveVest)"/>
    <path d="M392,276 C404,332 402,392 392,432 L326,436 L326,316 L356,268 Z" fill="url(#oliveVest)"/>

    <!-- Left arm holding traditional amber tasbih prayer beads -->
    <path d="M248,292 C210,316 196,364 212,404 L244,396 C236,368 242,342 256,324 Z" fill="url(#skyGalabeya)"/>
    <circle cx="222" cy="404" r="21" fill="url(#skinLimb)"/>
    <!-- Dangling amber beads -->
    <g fill="#e69128" stroke="{INK}" stroke-width="3.5">
      <circle cx="212" cy="432" r="7"/>
      <circle cx="206" cy="448" r="7"/>
      <circle cx="212" cy="464" r="7"/>
      <circle cx="226" cy="472" r="7"/>
      <circle cx="238" cy="462" r="7"/>
      <circle cx="240" cy="446" r="7"/>
      <circle cx="234" cy="432" r="7"/>
      <path d="M226,479 L226,498" stroke="#a84819" stroke-width="6"/>
    </g>

    <!-- Right arm casually holding a warm glass of mint tea -->
    <path d="M394,292 C432,310 448,352 440,390 L404,386 C410,358 404,336 388,322 Z" fill="url(#skyGalabeya)"/>
    <!-- Mint tea glass -->
    <g transform="translate(422, 326)">
      <path d="M8,12 L46,12 L40,70 C39,75 15,75 14,70 Z" fill="url(#teaAmber)"/>
      <ellipse cx="27" cy="12" rx="19" ry="6.5" fill="#ffd970"/>
      <path d="M22,8 C14,-8 4,-2 16,10 Z" fill="#38b856" stroke="{INK}" stroke-width="3.5"/>
      <path d="M32,8 C40,-8 48,-2 36,10 Z" fill="#4cd66c" stroke="{INK}" stroke-width="3.5"/>
      <line x1="17" y1="24" x2="19" y2="56" stroke="#ffffff" stroke-width="3.5" opacity="0.65"/>
    </g>
    <circle cx="436" cy="382" r="21" fill="url(#skinLimb)"/>
  </g>
  {head}
</svg>"""


def svg_char_customer_gamer() -> str:
    """كريم فيفا / شادي فريمات — Trendy young Egyptian gamer in purple/cyan streetwear hoodie & backpack holding PS5 controller!"""
    hair = f"""
      <!-- Cool trendy swept gamer hair -->
      <path d="M246,174 C242,118 282,92 336,98 C378,104 404,126 402,156 C384,134 358,128 326,132 C294,136 266,152 252,180 Z" fill="url(#hairDark)"/>
      <path d="M308,100 C332,76 376,78 396,106 C374,98 344,100 318,108 Z" fill="#3a261e"/>
    """
    brows = f"""
      <path d="M300,162 C312,154 326,156 334,162" fill="none" stroke="{INK}" stroke-width="6.5"/>
      <path d="M352,160 C362,152 374,154 382,160" fill="none" stroke="{INK}" stroke-width="6.5"/>
    """
    mouth = f"""
      <!-- Excited happy gamer grin -->
      <path d="M322,216 C338,236 364,234 378,214 Z" fill="#9c2929" stroke="{INK}" stroke-width="4.5"/>
      <path d="M327,218 L372,217" stroke="#ffffff" stroke-width="5.5"/>
    """
    head = _char_head_base(hair, mouth_svg=mouth, brows_svg=brows, head_cy=178)
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640">
  {SVG_DEFS_COMMON}
  <defs>
    <linearGradient id="purpleHoodie" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#8b5cf6"/>
      <stop offset="55%" stop-color="#6036bd"/>
      <stop offset="100%" stop-color="#3c1e82"/>
    </linearGradient>
    <linearGradient id="backpackDark" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#3a455e"/>
      <stop offset="100%" stop-color="#1e2433"/>
    </linearGradient>
  </defs>

  <g stroke="{INK}" stroke-width="7.5" stroke-linejoin="round" stroke-linecap="round">
    <!-- Tech backpack peeking behind left shoulder -->
    <rect x="200" y="276" width="66" height="144" rx="22" fill="url(#backpackDark)"/>
    <line x1="214" y1="312" x2="232" y2="312" stroke="#2ef2ff" stroke-width="6"/>

    <!-- Dark cargo joggers & chunky white-cyan high-top sneakers -->
    <path d="M268,452 L258,548 L304,552 L314,454 Z" fill="#283142"/>
    <path d="M326,454 L344,550 L388,548 L374,452 Z" fill="#1e2636"/>
    <!-- High-top sneakers -->
    <ellipse cx="278" cy="568" rx="38" ry="18" fill="#eef3fa"/>
    <path d="M246,564 C264,556 292,556 308,564" fill="none" stroke="#2ef2ff" stroke-width="7"/>
    <ellipse cx="372" cy="574" rx="42" ry="19" fill="#eef3fa"/>
    <path d="M336,570 C358,562 390,562 406,570" fill="none" stroke="#8b5cf6" stroke-width="7"/>

    <!-- Oversized vibrant purple streetwear hoodie -->
    <path d="M244,274 C228,334 230,414 244,462 L398,462 C410,412 408,334 392,274 Z" fill="url(#purpleHoodie)"/>
    <!-- Backpack shoulder straps -->
    <path d="M266,276 C256,330 256,384 268,434" fill="none" stroke="#232a3b" stroke-width="14"/>
    <path d="M372,276 C380,330 378,384 368,434" fill="none" stroke="#232a3b" stroke-width="14"/>
    <!-- Cyan hood drawstrings & front kangaroo pocket -->
    <path d="M304,284 L300,342" stroke="#2ef2ff" stroke-width="5.5"/>
    <path d="M342,284 L346,342" stroke="#2ef2ff" stroke-width="5.5"/>
    <polygon points="274,394 368,394 378,448 264,448" fill="#4f28a3"/>

    <!-- Both arms forward excitedly holding a sleek white-and-black PS5 DualSense controller! -->
    <path d="M248,294 C216,326 226,374 266,396 L286,374 C262,358 258,336 270,318 Z" fill="url(#purpleHoodie)"/>
    <path d="M392,294 C424,322 434,366 404,394 L378,376 C396,356 394,334 378,318 Z" fill="url(#purpleHoodie)"/>

    <!-- Sleek PS5 DualSense Controller held in front -->
    <g transform="translate(274, 344) rotate(6)">
      <path d="M22,12 C48,4 94,4 120,12 C136,18 148,48 140,70 C134,84 118,86 108,72 L96,52 L46,52 L34,72 C24,86 8,84 2,70 C-6,48 6,18 22,12 Z" fill="#f0f4fa" stroke="{INK}" stroke-width="6.5"/>
      <!-- Black center touchpad & grips -->
      <path d="M46,14 L96,14 L90,46 L52,46 Z" fill="#232a38" stroke="{INK}" stroke-width="4"/>
      <line x1="50" y1="18" x2="92" y2="18" stroke="#2ef2ff" stroke-width="4.5"/>
      <!-- Joysticks & colorful buttons -->
      <circle cx="52" cy="40" r="8" fill="#374157" stroke="{INK}" stroke-width="3.5"/>
      <circle cx="90" cy="40" r="8" fill="#374157" stroke="{INK}" stroke-width="3.5"/>
      <circle cx="114" cy="24" r="4" fill="#32f5ff" stroke="none"/>
      <circle cx="122" cy="32" r="4" fill="#ff3eb5" stroke="none"/>
      <circle cx="106" cy="32" r="4" fill="#47ff8e" stroke="none"/>
      <circle cx="114" cy="40" r="4" fill="#ffbe2e" stroke="none"/>
    </g>
    <!-- Hands gripping controller -->
    <circle cx="276" cy="390" r="20" fill="url(#skinLimb)"/>
    <circle cx="406" cy="396" r="20" fill="url(#skinLimb)"/>
  </g>
  {head}
</svg>"""


SVG_GENERATORS = {
    "ac_generator": svg_ac_generator,
    "char_hanafy": svg_char_hanafy,
    "char_abdo": svg_char_abdo,
    "char_tamer": svg_char_tamer,
    "char_belya": svg_char_belya,
    "char_customer_ahwa": svg_char_customer_ahwa,
    "char_customer_gamer": svg_char_customer_gamer,
}


# ---------------------------------------------------------------------------
# App Icon Compositor (uses our REAL generated sprites over split gold/cyber bg!)
# ---------------------------------------------------------------------------
def build_app_icon(clean_raw_sprites: Dict[str, Image.Image]) -> Image.Image:
    """
    Creates a vibrant 1024x1024 mobile game icon (zero text) combining our real
    generated Ahwa (tea_bar, cafe_hq, shisha_station) and Cyber (ps5_booth, gaming_pc)
    sprites over a glowing split Cairo-Gold & Cyber-Neon radial burst backdrop.
    """
    backdrop_svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
      <defs>
        <radialGradient id="ahwaBg" cx="24%" cy="34%" r="72%">
          <stop offset="0%" stop-color="#ffe680"/>
          <stop offset="38%" stop-color="#f29b24"/>
          <stop offset="75%" stop-color="#a84314"/>
          <stop offset="100%" stop-color="#4d180a"/>
        </radialGradient>
        <radialGradient id="cyberBg" cx="78%" cy="32%" r="72%">
          <stop offset="0%" stop-color="#38f3ff"/>
          <stop offset="35%" stop-color="#4634c9"/>
          <stop offset="72%" stop-color="#221359"/>
          <stop offset="100%" stop-color="#0d0826"/>
        </radialGradient>
        <linearGradient id="seamGlow" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#fff4b8"/>
          <stop offset="50%" stop-color="#2ef2ff"/>
          <stop offset="100%" stop-color="#ff3eb5"/>
        </linearGradient>
        <filter id="glowLg" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="22" result="b"/>
          <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
      </defs>
      <!-- Split diagonal background -->
      <rect x="0" y="0" width="1024" height="1024" fill="url(#cyberBg)"/>
      <polygon points="0,0 590,0 434,1024 0,1024" fill="url(#ahwaBg)"/>
      <!-- Subtle golden rays on Ahwa side -->
      <g opacity="0.22" fill="#fff3b0">
        <polygon points="260,360 -80,-40 120,-40"/>
        <polygon points="260,360 280,-40 440,-40"/>
        <polygon points="260,360 -80,320 -80,520"/>
        <polygon points="260,360 -40,860 140,1060"/>
      </g>
      <!-- Neon cyber rings on Cyber side -->
      <g fill="none" opacity="0.45" filter="url(#glowLg)">
        <circle cx="770" cy="340" r="240" stroke="#2ef2ff" stroke-width="14"/>
        <circle cx="770" cy="340" r="165" stroke="#ff3eb5" stroke-width="10"/>
      </g>
      <!-- Diagonal energy seam -->
      <line x1="590" y1="-20" x2="434" y2="1044" stroke="url(#seamGlow)" stroke-width="18" filter="url(#glowLg)"/>
      <line x1="590" y1="-20" x2="434" y2="1044" stroke="#ffffff" stroke-width="5" opacity="0.9"/>
      <!-- Vignette inner frame shadow -->
      <rect x="0" y="0" width="1024" height="1024" fill="none" stroke="#180d14" stroke-width="48" opacity="0.35"/>
    </svg>"""
    canvas = render_svg_to_rgba(backdrop_svg, render_size=1024)

    def paste_hero(im: Image.Image, target_w: int, pos: Tuple[int, int]) -> None:
        bbox = im.getchannel("A").point(lambda v: 255 if v > 20 else 0).getbbox()
        if not bbox:
            return
        crop = im.crop(bbox)
        cw, ch = crop.size
        nh = int(round(ch * (target_w / cw)))
        scaled = crop.resize((target_w, nh), Image.Resampling.LANCZOS)
        # Soft drop shadow behind hero prop for punchy icon depth
        shadow = Image.new("RGBA", scaled.size, (18, 8, 22, 165))
        shadow.putalpha(scaled.getchannel("A").point(lambda v: int(v * 0.55)))
        shadow = shadow.filter(ImageFilter.GaussianBlur(12))
        canvas.alpha_composite(shadow, (pos[0] + 6, pos[1] + 14))
        canvas.alpha_composite(scaled, pos)

    # Composite our real generated isometric artwork in a clean high-contrast 2x2 split composition!
    if "cafe_hq" in clean_raw_sprites:
        paste_hero(clean_raw_sprites["cafe_hq"], 440, (28, 36))
    if "gaming_pc" in clean_raw_sprites:
        paste_hero(clean_raw_sprites["gaming_pc"], 500, (496, 80))
    if "shisha_station" in clean_raw_sprites:
        paste_hero(clean_raw_sprites["shisha_station"], 490, (22, 470))
    if "ps5_booth" in clean_raw_sprites:
        paste_hero(clean_raw_sprites["ps5_booth"], 520, (478, 468))

    # Glossy game-icon sparkle & full-bleed inset bevel frame overlay (no corner gaps!)
    overlay_svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
      <defs>
        <linearGradient id="rimGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#ffe270"/>
          <stop offset="48%" stop-color="#f5a623"/>
          <stop offset="52%" stop-color="#2ef2ff"/>
          <stop offset="100%" stop-color="#ff3eb5"/>
        </linearGradient>
        <linearGradient id="topGloss" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.28"/>
          <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <!-- Subtle top glossy sheen -->
      <path d="M0,0 L1024,0 L1024,260 C720,380 304,380 0,260 Z" fill="url(#topGloss)"/>
      <!-- Sparkle stars -->
      <g fill="#fff8cc" stroke="#2a1b14" stroke-width="4">
        <path d="M168,140 L178,166 L204,176 L178,186 L168,212 L158,186 L132,176 L158,166 Z"/>
        <path d="M846,154 L856,180 L882,190 L856,200 L846,226 L836,200 L810,190 L836,180 Z" fill="#80ffff"/>
        <path d="M512,92 L520,114 L542,122 L520,130 L512,152 L504,130 L482,122 L504,114 Z"/>
      </g>
      <!-- Full-bleed inset game-icon bevel border -->
      <rect x="20" y="20" width="984" height="984" rx="28" fill="none" stroke="url(#rimGrad)" stroke-width="24"/>
      <rect x="6" y="6" width="1012" height="1012" rx="14" fill="none" stroke="#2a1b14" stroke-width="12"/>
    </svg>"""
    overlay = render_svg_to_rgba(overlay_svg, render_size=1024)
    canvas.alpha_composite(overlay)
    return canvas


# ---------------------------------------------------------------------------
# Find Raw Generated File
# ---------------------------------------------------------------------------
def find_raw_image(raw_dir: Path, key: str) -> Optional[Path]:
    matches = sorted(raw_dir.glob(f"{key}_*.jpg")) + sorted(raw_dir.glob(f"{key}_*.png"))
    if not matches:
        exact = [raw_dir / f"{key}.jpg", raw_dir / f"{key}.png"]
        matches = [p for p in exact if p.exists()]
    return matches[-1] if matches else None


# ---------------------------------------------------------------------------
# Alpha Verification & Contact Sheet Builder
# ---------------------------------------------------------------------------
def alpha_stats(im: Image.Image) -> dict:
    rgba = im.convert("RGBA")
    a_bytes = rgba.getchannel("A").tobytes()
    total = len(a_bytes)
    transparent = sum(1 for v in a_bytes if v == 0)
    opaque = sum(1 for v in a_bytes if v >= 245)
    semi = total - transparent - opaque
    w, h = rgba.size
    px = rgba.load()
    corners_alpha = [px[0, 0][3], px[w - 1, 0][3], px[0, h - 1][3], px[w - 1, h - 1][3]]
    return {
        "transparent_pct": round(100.0 * transparent / total, 1),
        "opaque_pct": round(100.0 * opaque / total, 1),
        "semi_pct": round(100.0 * semi / total, 1),
        "corners_alpha": corners_alpha,
    }


def build_verification_sheet(processed: Dict[str, Image.Image], out_path: Path) -> None:
    keys = list(SPRITE_SPECS.keys())
    cols = 6
    rows = math.ceil(len(keys) / cols)
    cell_w, cell_h = 220, 240
    sheet = Image.new("RGBA", (cols * cell_w, rows * cell_h), (24, 26, 36, 255))
    draw = ImageDraw.Draw(sheet)

    # Checkerboard per cell (dark cyber navy/indigo so any white halo immediately stands out!)
    for idx, key in enumerate(keys):
        r = idx // cols
        c = idx % cols
        x0 = c * cell_w
        y0 = r * cell_h
        tile = 16
        for ty in range(y0 + 24, y0 + cell_h - 4, tile):
            for tx in range(x0 + 4, x0 + cell_w - 4, tile):
                is_light = ((tx // tile) + (ty // tile)) % 2 == 0
                col = (46, 52, 74, 255) if is_light else (30, 34, 50, 255)
                draw.rectangle([tx, ty, min(tx + tile, x0 + cell_w - 4), min(ty + tile, y0 + cell_h - 4)], fill=col)
        draw.rectangle([x0 + 2, y0 + 2, x0 + cell_w - 2, y0 + cell_h - 2], outline=(90, 100, 130, 255), width=2)
        draw.text((x0 + 10, y0 + 6), key, fill=(245, 224, 160, 255))

        sp = processed[key].copy()
        sp.thumbnail((cell_w - 24, cell_h - 40), Image.Resampling.LANCZOS)
        ox = x0 + (cell_w - sp.width) // 2
        oy = y0 + 28 + (cell_h - 36 - sp.height) // 2
        sheet.alpha_composite(sp, (ox, oy))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.convert("RGB").save(out_path, "PNG")


# ---------------------------------------------------------------------------
# Main Pipeline
# ---------------------------------------------------------------------------
def main() -> int:
    raw_dir = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_RAW_DIR
    SPRITES_DIR.mkdir(parents=True, exist_ok=True)
    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)

    clean_raw_full: Dict[str, Image.Image] = {}
    processed: Dict[str, Image.Image] = {}
    manifest: Dict[str, dict] = {}

    print(f"Processing assets from {raw_dir} -> {SPRITES_DIR}")
    for key, spec in SPRITE_SPECS.items():
        src_type = spec["source"]
        size = spec["size"]
        category = spec["category"]
        padding = spec["padding"]

        if src_type == "raw":
            raw_path = find_raw_image(raw_dir, key)
            if not raw_path:
                raise FileNotFoundError(f"Missing raw image for sprite '{key}' in {raw_dir}")
            raw_im = Image.open(raw_path)
            cleaned = remove_background_pro(
                raw_im,
                punch_holes=spec.get("punch_holes", False),
                hole_min_rgb=spec.get("hole_min_rgb", 248),
                hole_max_sat=spec.get("hole_max_sat", 6),
                hole_min_area=spec.get("hole_min_area", 30),
            )
            clean_raw_full[key] = cleaned
            final_im = trim_and_normalize(cleaned, size, category, padding=padding)
        elif src_type == "svg":
            svg_code = SVG_GENERATORS[key]()
            rendered = render_svg_to_rgba(svg_code, render_size=640)
            final_im = trim_and_normalize(rendered, size, category, padding=padding)
        elif src_type == "composite":
            icon_1024 = build_app_icon(clean_raw_full)
            final_im = icon_1024.resize((512, 512), Image.Resampling.LANCZOS)
            # Also save PWA & Splash PNG icons (512x512, 192x192, and app_icon.png)
            icon_512_png = SPRITES_DIR / "app_icon_512.png"
            icon_192_png = SPRITES_DIR / "app_icon_192.png"
            icon_default_png = SPRITES_DIR / "app_icon.png"
            final_im.save(icon_512_png, "PNG", optimize=True)
            final_im.save(icon_default_png, "PNG", optimize=True)
            icon_1024.resize((192, 192), Image.Resampling.LANCZOS).save(
                icon_192_png, "PNG", optimize=True
            )
        else:
            raise ValueError(f"Unknown source type: {src_type}")

        out_webp = SPRITES_DIR / f"{key}.webp"
        final_im.save(out_webp, "WEBP", quality=92, method=6)
        processed[key] = final_im

        stats = alpha_stats(final_im)
        kb = out_webp.stat().st_size / 1024.0
        print(
            f"  [OK] {key:20s} {size[0]}x{size[1]}  {kb:6.1f} KB  "
            f"alpha(trans={stats['transparent_pct']:4.1f}%, opaque={stats['opaque_pct']:4.1f}%, "
            f"semi={stats['semi_pct']:3.1f}%, corners={stats['corners_alpha']})"
        )

        manifest[key] = {
            "url": f"/assets/sprites/{key}.webp",
            "width": size[0],
            "height": size[1],
            "anchorX": spec["anchor"][0],
            "anchorY": spec["anchor"][1],
        }

    # Write manifest.json
    MANIFEST_PATH.write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(f"\nWrote manifest: {MANIFEST_PATH} ({len(manifest)} entries)")

    # Build verification sheet
    verify_path = SCRATCH_DIR / "verify_sheet.png"
    build_verification_sheet(processed, verify_path)
    print(f"Wrote verification contact sheet: {verify_path}")

    # Compute total assets size
    total_bytes = sum(p.stat().st_size for p in SPRITES_DIR.glob("*") if p.is_file())
    total_bytes += MANIFEST_PATH.stat().st_size
    print(f"Total asset bundle size: {total_bytes / 1024.0:.1f} KB ({total_bytes / (1024*1024):.2f} MB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
