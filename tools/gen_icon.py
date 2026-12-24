"""Generate STORM READER official icons and logo matching STORM TORRENT / STORM LIMITS neon style."""

from __future__ import annotations

import struct
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageFilter
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "assets"


def build_svg(*, rounded: bool = True, tray: bool = False) -> str:
    """Build 1024x1024 SVG: glowing open codex + bookmark + electric cyan STORM bolt."""
    if tray:
        rect_x, rect_y, rect_size, rect_rx = 20, 20, 984, 196
        rim_stroke = 12.0
        emblem_scale = 1.14
        book_stroke = 24.0
        page_stroke = 18.0
        line_stroke = 0.0
        ribbon_stroke = 20.0
        bolt_scale = 1.24
    else:
        rect_x, rect_y, rect_size, rect_rx = 36, 36, 952, 190
        rim_stroke = 4.5
        emblem_scale = 1.0 if rounded else 1.06
        book_stroke = 14.0
        page_stroke = 9.5
        line_stroke = 8.0
        ribbon_stroke = 10.5
        bolt_scale = 1.0

    # Symmetrical open codex centered around x=512
    # Left cover + right cover (outer cradle)
    outer_book_d = (
        "M 188 342 L 188 688 Q 348 648 512 724 Q 676 648 836 688 L 836 342 "
        "Q 676 300 512 374 Q 348 300 188 342 Z"
    )
    # Inner floating fanned pages (top contour arches)
    left_page_arch_d = "M 228 634 L 228 310 Q 370 264 512 342"
    right_page_arch_d = "M 796 634 L 796 310 Q 654 264 512 342"
    left_inner_arch_d = "M 228 634 Q 370 598 512 674"
    right_inner_arch_d = "M 796 634 Q 654 598 512 674"
    spine_d = "M 512 342 L 512 724"

    # Subtle glowing horizontal reading lines inside each page
    lines_svg = ""
    if line_stroke > 0:
        lines_svg = f"""
        <g opacity="0.72">
          <path d="M 278 408 Q 360 390 432 418" fill="none" stroke="url(#neonVertGrad)" stroke-width="{line_stroke:.1f}" stroke-linecap="round"/>
          <path d="M 278 470 Q 354 453 422 478" fill="none" stroke="url(#neonVertGrad)" stroke-width="{line_stroke:.1f}" stroke-linecap="round"/>
          <path d="M 278 532 Q 352 516 422 540" fill="none" stroke="url(#neonVertGrad)" stroke-width="{line_stroke:.1f}" stroke-linecap="round"/>

          <path d="M 592 418 Q 664 390 746 408" fill="none" stroke="url(#neonVertGrad)" stroke-width="{line_stroke:.1f}" stroke-linecap="round"/>
          <path d="M 602 478 Q 670 453 746 470" fill="none" stroke="url(#neonVertGrad)" stroke-width="{line_stroke:.1f}" stroke-linecap="round"/>
          <path d="M 602 540 Q 672 516 746 532" fill="none" stroke="url(#neonVertGrad)" stroke-width="{line_stroke:.1f}" stroke-linecap="round"/>
        </g>"""

    # Subtle bookmark ribbon dropping below spine center
    ribbon_d = "M 484 720 L 484 826 L 512 798 L 540 826 L 540 720"

    # Iconic STORM Electric Cyan lightning bolt floating cleanly at center
    bolt_points = "544,236 446,438 508,438 482,610 584,404 522,404"

    # Corner subtle knowledge sparks / orbit arcs
    spark_arc_left = "M 224 238 A 355 355 0 0 1 398 158"
    spark_arc_right = "M 626 158 A 355 355 0 0 1 800 238"

    if rounded:
        bg_block = f"""
  <g filter="url(#squircleShadow)">
    <rect x="{rect_x}" y="{rect_y}" width="{rect_size}" height="{rect_size}" rx="{rect_rx}" ry="{rect_rx}" fill="#060918"/>
  </g>"""
        clip_open = '<g clip-path="url(#squircleClip)">'
        clip_close = "</g>"
        rim_block = f"""
    <rect x="{rect_x + rim_stroke / 2:.2f}" y="{rect_y + rim_stroke / 2:.2f}"
          width="{rect_size - rim_stroke:.2f}" height="{rect_size - rim_stroke:.2f}"
          rx="{rect_rx - rim_stroke / 2:.2f}" ry="{rect_rx - rim_stroke / 2:.2f}"
          fill="none" stroke="url(#rimGrad)" stroke-width="{rim_stroke}" filter="url(#rimGlow)"/>"""
        clip_def = f"""
    <clipPath id="squircleClip">
      <rect x="{rect_x}" y="{rect_y}" width="{rect_size}" height="{rect_size}" rx="{rect_rx}" ry="{rect_rx}"/>
    </clipPath>"""
    else:
        bg_block = '<rect x="0" y="0" width="1024" height="1024" fill="#060918"/>'
        clip_open = "<g>"
        clip_close = "</g>"
        rim_block = ""
        clip_def = ""

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <radialGradient id="topCyanGlow" cx="50%" cy="26%" r="48%">
      <stop offset="0%" stop-color="#00F0FF" stop-opacity="0.26"/>
      <stop offset="46%" stop-color="#0284C7" stop-opacity="0.11"/>
      <stop offset="100%" stop-color="#060918" stop-opacity="0"/>
    </radialGradient>

    <radialGradient id="midBlueGlow" cx="50%" cy="52%" r="44%">
      <stop offset="0%" stop-color="#3B82F6" stop-opacity="0.22"/>
      <stop offset="56%" stop-color="#1D4ED8" stop-opacity="0.09"/>
      <stop offset="100%" stop-color="#060918" stop-opacity="0"/>
    </radialGradient>

    <radialGradient id="bottomPurpleGlow" cx="50%" cy="76%" r="48%">
      <stop offset="0%" stop-color="#DF3BFF" stop-opacity="0.25"/>
      <stop offset="46%" stop-color="#7E22CE" stop-opacity="0.11"/>
      <stop offset="100%" stop-color="#060918" stop-opacity="0"/>
    </radialGradient>

    <linearGradient id="neonVertGrad" gradientUnits="userSpaceOnUse" x1="512" y1="150" x2="512" y2="850">
      <stop offset="0%" stop-color="#00F0FF"/>
      <stop offset="28%" stop-color="#0EA5E9"/>
      <stop offset="52%" stop-color="#6366F1"/>
      <stop offset="76%" stop-color="#9333EA"/>
      <stop offset="100%" stop-color="#DF3BFF"/>
    </linearGradient>

    <linearGradient id="neonCoreGrad" gradientUnits="userSpaceOnUse" x1="512" y1="150" x2="512" y2="850">
      <stop offset="0%" stop-color="#C8FFFF"/>
      <stop offset="50%" stop-color="#A5C9FF"/>
      <stop offset="100%" stop-color="#F7C2FF"/>
    </linearGradient>

    <linearGradient id="rimGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#00F0FF" stop-opacity="0.62"/>
      <stop offset="50%" stop-color="#3B82F6" stop-opacity="0.44"/>
      <stop offset="100%" stop-color="#DF3BFF" stop-opacity="0.62"/>
    </linearGradient>

    <linearGradient id="boltCyanGrad" x1="25%" y1="0%" x2="75%" y2="100%">
      <stop offset="0%" stop-color="#B0FFFF"/>
      <stop offset="42%" stop-color="#22F8FF"/>
      <stop offset="100%" stop-color="#00D2FF"/>
    </linearGradient>

    <filter id="squircleShadow" x="-10%" y="-10%" width="120%" height="120%">
      <feDropShadow dx="0" dy="3" stdDeviation="6" flood-color="#000000" flood-opacity="0.60"/>
    </filter>

    <filter id="rimGlow" x="-8%" y="-8%" width="116%" height="116%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="4" result="b"/>
      <feMerge>
        <feMergeNode in="b"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>

    <filter id="neonGlow" x="-35%" y="-35%" width="170%" height="170%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="20" result="gOuter"/>
      <feGaussianBlur in="SourceGraphic" stdDeviation="7.5" result="gMid"/>
      <feGaussianBlur in="SourceGraphic" stdDeviation="2.4" result="gTight"/>
      <feMerge>
        <feMergeNode in="gOuter"/>
        <feMergeNode in="gMid"/>
        <feMergeNode in="gTight"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>

    <filter id="boltGlow" x="-60%" y="-60%" width="220%" height="220%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="24" result="bOuter"/>
      <feGaussianBlur in="SourceGraphic" stdDeviation="9" result="bMid"/>
      <feGaussianBlur in="SourceGraphic" stdDeviation="3" result="bInner"/>
      <feMerge>
        <feMergeNode in="bOuter"/>
        <feMergeNode in="bMid"/>
        <feMergeNode in="bInner"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>

    <mask id="boltCutoutMask">
      <rect x="0" y="0" width="1024" height="1024" fill="#FFFFFF"/>
      <g transform="translate(512,424) scale({bolt_scale:.3f}) translate(-512,-424)">
        <polygon points="{bolt_points}" fill="#000000" stroke="#000000" stroke-width="30" stroke-linejoin="round"/>
      </g>
    </mask>
    {clip_def}
  </defs>

  {bg_block}

  {clip_open}
    <rect x="0" y="0" width="1024" height="1024" fill="url(#midBlueGlow)"/>
    <rect x="0" y="0" width="1024" height="1024" fill="url(#topCyanGlow)"/>
    <rect x="0" y="0" width="1024" height="1024" fill="url(#bottomPurpleGlow)"/>

    <g transform="translate(512,516) scale({emblem_scale:.3f}) translate(-512,-516)">
      <!-- Subtle dark glass fill behind book pages -->
      <path d="{outer_book_d}" fill="#0B1438" fill-opacity="0.46"/>

      <g filter="url(#neonGlow)" mask="url(#boltCutoutMask)">
        <!-- Upper subtle halo arcs -->
        <path d="{spark_arc_left}" fill="none" stroke="url(#neonVertGrad)" stroke-width="7" stroke-linecap="round" opacity="0.58"/>
        <path d="{spark_arc_right}" fill="none" stroke="url(#neonVertGrad)" stroke-width="7" stroke-linecap="round" opacity="0.58"/>

        <!-- Outer book cover frame -->
        <path d="{outer_book_d}" fill="none" stroke="url(#neonVertGrad)" stroke-width="{book_stroke:.1f}" stroke-linejoin="round" stroke-linecap="round"/>
        <path d="{outer_book_d}" fill="none" stroke="url(#neonCoreGrad)" stroke-width="{max(2.2, book_stroke * 0.27):.1f}" stroke-linejoin="round" opacity="0.48"/>

        <!-- Elevated fanned inner pages -->
        <path d="{left_page_arch_d}" fill="none" stroke="url(#neonVertGrad)" stroke-width="{page_stroke:.1f}" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="{right_page_arch_d}" fill="none" stroke="url(#neonVertGrad)" stroke-width="{page_stroke:.1f}" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="{left_inner_arch_d}" fill="none" stroke="url(#neonVertGrad)" stroke-width="{page_stroke:.1f}" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="{right_inner_arch_d}" fill="none" stroke="url(#neonVertGrad)" stroke-width="{page_stroke:.1f}" stroke-linecap="round" stroke-linejoin="round"/>

        <!-- Center spine crease -->
        <path d="{spine_d}" fill="none" stroke="url(#neonVertGrad)" stroke-width="{page_stroke:.1f}" stroke-linecap="round"/>
        <path d="{spine_d}" fill="none" stroke="url(#neonCoreGrad)" stroke-width="{max(2.0, page_stroke * 0.30):.1f}" stroke-linecap="round" opacity="0.55"/>

        {lines_svg}

        <!-- Floating bookmark ribbon -->
        <path d="{ribbon_d}" fill="#0B1438" fill-opacity="0.70" stroke="url(#neonVertGrad)" stroke-width="{ribbon_stroke:.1f}" stroke-linejoin="round" stroke-linecap="round"/>
        <path d="{ribbon_d}" fill="none" stroke="url(#neonCoreGrad)" stroke-width="{max(2.0, ribbon_stroke * 0.26):.1f}" stroke-linejoin="round" opacity="0.48"/>
      </g>

      <!-- Glowing central Electric Cyan STORM lightning bolt -->
      <g transform="translate(512,424) scale({bolt_scale:.3f}) translate(-512,-424)">
        <g filter="url(#boltGlow)">
          <polygon points="{bolt_points}" fill="#00E5FF"/>
          <polygon points="{bolt_points}" fill="url(#boltCyanGrad)"/>
        </g>
        <polygon points="{bolt_points}" fill="none" stroke="#C8FFFF" stroke-width="2.6" stroke-linejoin="round" opacity="0.86"/>
      </g>
    </g>
    {rim_block}
  {clip_close}
</svg>
"""


def render_svg(page, svg: str) -> Image.Image:
    html = (
        "<!DOCTYPE html><html><head><meta charset='utf-8'>"
        "<style>html,body{margin:0;padding:0;background:transparent;overflow:hidden;}"
        "svg{display:block;width:2048px;height:2048px;}</style></head>"
        f"<body>{svg}</body></html>"
    )
    page.set_content(html)
    png_bytes = page.screenshot(type="png", omit_background=True)
    return Image.open(BytesIO(png_bytes)).convert("RGBA")


def build_ico(hi_res: Image.Image, tray_hi_res: Image.Image, out_ico: Path) -> None:
    """Pack crisp multi-layer ICO containing all 9 standard sizes (16..256 px)."""
    sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
    entries = []
    payloads = []
    offset = 6 + 16 * len(sizes)

    for s in sizes:
        src = tray_hi_res if s <= 24 else hi_res
        layer = src.resize((s, s), Image.Resampling.LANCZOS)
        if s <= 48:
            layer = layer.filter(ImageFilter.UnsharpMask(radius=0.8, percent=120, threshold=2))
        buf = BytesIO()
        layer.save(buf, format="PNG", optimize=True)
        data = buf.getvalue()
        w_byte = 0 if s >= 256 else s
        h_byte = 0 if s >= 256 else s
        entry = struct.pack(
            "<BBBBHHII",
            w_byte,
            h_byte,
            0,
            0,
            1,
            32,
            len(data),
            offset,
        )
        entries.append(entry)
        payloads.append(data)
        offset += len(data)

    header = struct.pack("<HHH", 0, 1, len(sizes))
    out_ico.write_bytes(header + b"".join(entries) + b"".join(payloads))


def main() -> None:
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    icon_svg = build_svg(rounded=True, tray=False)
    tray_svg = build_svg(rounded=True, tray=True)
    logo_svg = build_svg(rounded=False, tray=False)

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch(channel="msedge")
        except Exception:
            browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 2048, "height": 2048}, device_scale_factor=1)
        hi_res = render_svg(page, icon_svg)
        tray_hi_res = render_svg(page, tray_svg)
        logo_hi_res = render_svg(page, logo_svg)
        browser.close()

    icon_1024 = hi_res.resize((1024, 1024), Image.Resampling.LANCZOS)
    icon_128 = hi_res.resize((128, 128), Image.Resampling.LANCZOS)
    logo_512 = logo_hi_res.resize((512, 512), Image.Resampling.LANCZOS)

    out_1024 = ASSETS_DIR / "icon.png"
    out_128 = ASSETS_DIR / "icon_128.png"
    out_ico = ASSETS_DIR / "AppIcon.ico"
    out_logo = ROOT / "logo.png"

    icon_1024.save(out_1024, format="PNG", optimize=True)
    icon_128.save(out_128, format="PNG", optimize=True)
    logo_512.save(out_logo, format="PNG", optimize=True)
    build_ico(hi_res, tray_hi_res, out_ico)

    print(f"Generated: {out_1024} ({out_1024.stat().st_size} bytes)")
    print(f"Generated: {out_128} ({out_128.stat().st_size} bytes)")
    print(f"Generated: {out_ico} ({out_ico.stat().st_size} bytes)")
    print(f"Generated: {out_logo} ({out_logo.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
