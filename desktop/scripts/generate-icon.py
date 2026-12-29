"""Generate multi-size Bangumi Manager app.ico & PNG assets from SVG master icon.

Canonical source: desktop/resources/app-icon.svg (embedded transparent TV portrait).
Legacy v1 icon archive:  desktop/resources/legacy/v1-crt-tv/
Alternative concepts:    desktop/resources/icon-concepts/

Usage:
    python -X utf8 desktop/scripts/generate-icon.py
    python -X utf8 desktop/scripts/generate-icon.py --force
    python -X utf8 desktop/scripts/generate-icon.py --svg desktop/resources/icon-concepts/cel-frame-sky-coral.svg
"""

import argparse
import glob
import os
import struct
from io import BytesIO
from PIL import Image, ImageDraw, ImageFilter

SIZES = [16, 24, 32, 48, 64, 128, 256]
SOLID_TILE_BG = (255, 244, 246, 255)


def encode_bmp_dib_for_ico(im):
    """Encode an RGBA Pillow image as 32-bit BGRA bottom-up DIB + 1-bit AND mask."""
    im = im.convert("RGBA")
    w, h = im.size
    bih = struct.pack(
        "<IIIHHIIIIII",
        40,
        w,
        h * 2,
        1,
        32,
        0,
        0,
        0,
        0,
        0,
        0,
    )
    px = im.load()
    xor_rows = bytearray()
    for y in range(h - 1, -1, -1):
        for x in range(w):
            r, g, b, a = px[x, y]
            xor_rows.extend((b, g, r, a))

    row_bytes_and = ((w + 31) // 32) * 4
    and_rows = bytearray()
    for y in range(h - 1, -1, -1):
        row = bytearray(row_bytes_and)
        for x in range(w):
            if px[x, y][3] == 0:
                row[x >> 3] |= 1 << (7 - (x & 7))
        and_rows.extend(row)

    return bih + bytes(xor_rows) + bytes(and_rows)


def build_ico_bytes(images_by_size):
    """Encode multi-size ICO: DIB BMP for 16..128px (legacy+modern Win32) and PNG for 256px."""
    entries = []
    payloads = []
    for sz in SIZES:
        im = images_by_size[sz]
        if sz >= 256:
            buf = BytesIO()
            im.save(buf, format="PNG", optimize=True)
            data = buf.getvalue()
        else:
            data = encode_bmp_dib_for_ico(im)
        entries.append((sz, len(data)))
        payloads.append(data)

    header = struct.pack("<HHH", 0, 1, len(entries))
    offset = 6 + 16 * len(entries)
    dir_bytes = bytearray()
    for sz, length in entries:
        w_byte = 0 if sz >= 256 else sz
        h_byte = 0 if sz >= 256 else sz
        dir_bytes.extend(struct.pack("<BBBBHHII", w_byte, h_byte, 0, 0, 1, 32, length, offset))
        offset += length

    return header + bytes(dir_bytes) + b"".join(payloads)


def resize_for_icon(master, sz):
    """High-clarity downscale with gentle crispness boost for tiny taskbar/titlebar sizes."""
    img = master.resize((sz, sz), Image.Resampling.LANCZOS)
    if sz <= 32:
        r, g, b, a = img.split()
        rgb = Image.merge("RGB", (r, g, b)).filter(
            ImageFilter.UnsharpMask(radius=0.5, percent=52, threshold=4)
        )
        r2, g2, b2 = rgb.split()
        img = Image.merge("RGBA", (r2, g2, b2, a))
    return img


def find_headless_chromium():
    patterns = [
        r"%LOCALAPPDATA%\ms-playwright\chromium_headless_shell-*\chrome-headless-shell-win64\chrome-headless-shell.exe",
        r"%LOCALAPPDATA%\ms-playwright\chromium-*\chrome-win*\chrome.exe",
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    ]
    for pat in patterns:
        expanded = os.path.expandvars(pat)
        hits = sorted(glob.glob(expanded), reverse=True)
        for h in hits:
            if os.path.isfile(h):
                return h
    return None


def rasterize_svg_to_png(svg_path, out_png_path, size=1024):
    """Render SVG with exact alpha transparency using Playwright Chromium."""
    from playwright.sync_api import sync_playwright

    with open(svg_path, "r", encoding="utf-8") as f:
        svg_markup = f.read()

    html = (
        "<!DOCTYPE html><html><head><meta charset='utf-8'><style>"
        f"html,body{{margin:0;padding:0;background:transparent;width:{size}px;height:{size}px;overflow:hidden;}}"
        f"svg{{width:{size}px;height:{size}px;display:block;}}"
        f"</style></head><body>{svg_markup}</body></html>"
    )
    exec_path = find_headless_chromium()
    with sync_playwright() as p:
        launch_kwargs = {"headless": True}
        if exec_path:
            launch_kwargs["executable_path"] = exec_path
        browser = p.chromium.launch(**launch_kwargs)
        try:
            page = browser.new_page(viewport={"width": size, "height": size}, device_scale_factor=1)
            page.set_content(html)
            page.screenshot(path=out_png_path, omit_background=True)
        finally:
            browser.close()


def build_solid_tile_png(master_rgba, out_path, size=256):
    """Generate opaque-backed Store/Tile PNG (for platforms such as MSIX tiles)."""
    canvas = Image.new("RGBA", (size, size), SOLID_TILE_BG)
    inner_sz = int(round(size * 0.78))
    fg = master_rgba.resize((inner_sz, inner_sz), Image.Resampling.LANCZOS)
    offset = (size - inner_sz) // 2
    canvas.paste(fg, (offset, offset), fg)
    canvas.convert("RGB").save(out_path, format="PNG", optimize=True)


def main():
    parser = argparse.ArgumentParser(description="Build Bangumi Manager icon assets from SVG.")
    parser.add_argument("--svg", default="", help="Override input SVG path.")
    parser.add_argument("--force", action="store_true", help="Force SVG re-rasterization.")
    parser.add_argument("--no-browser", action="store_true", help="Skip Playwright SVG render; use existing master PNG.")
    args = parser.parse_args()

    script_dir = os.path.dirname(os.path.abspath(__file__))
    desktop_dir = os.path.dirname(script_dir)
    res_dir = os.path.join(desktop_dir, "resources")
    os.makedirs(res_dir, exist_ok=True)

    default_svg = os.path.join(res_dir, "app-icon.svg")
    svg_path = os.path.abspath(args.svg) if args.svg else default_svg
    master_png = os.path.join(res_dir, "app-icon-master.png")
    out_ico = os.path.join(res_dir, "app.ico")
    out_png256 = os.path.join(res_dir, "app-icon-256.png")
    out_solid256 = os.path.join(res_dir, "app-icon-solid-256.png")

    should_render_svg = (
        not args.no_browser
        and os.path.exists(svg_path)
        and (
            args.force
            or bool(args.svg)
            or not os.path.exists(master_png)
            or os.path.getmtime(svg_path) > os.path.getmtime(master_png)
        )
    )

    if should_render_svg:
        try:
            rasterize_svg_to_png(svg_path, master_png, size=1024)
            print(f"Rasterized {svg_path} -> {master_png} (1024x1024 transparent PNG)")
            if args.svg and os.path.abspath(svg_path) != os.path.abspath(default_svg):
                with open(svg_path, "r", encoding="utf-8") as sf, open(default_svg, "w", encoding="utf-8") as df:
                    df.write(sf.read())
                print(f"Updated canonical {default_svg}")
        except Exception as err:
            if not os.path.exists(master_png):
                raise
            print(f"[generate-icon] SVG rasterizer unavailable ({err}); reusing {master_png}")

    if not os.path.exists(master_png):
        raise FileNotFoundError(f"Missing master icon PNG: {master_png}")

    master = Image.open(master_png).convert("RGBA")
    if master.size != (1024, 1024):
        master = master.resize((1024, 1024), Image.Resampling.LANCZOS)

    images = {sz: resize_for_icon(master, sz) for sz in SIZES}
    ico_bytes = build_ico_bytes(images)
    with open(out_ico, "wb") as f:
        f.write(ico_bytes)

    images[256].save(out_png256, format="PNG", optimize=True)
    build_solid_tile_png(master, out_solid256, size=256)
    print(
        f"Generated {out_ico} ({len(ico_bytes)} bytes), {out_png256} & {out_solid256}, sizes={SIZES}"
    )

    preview_path = os.environ.get("BM_ICON_PREVIEW_PATH", "").strip()
    if preview_path:
        os.makedirs(os.path.dirname(preview_path), exist_ok=True)
        canvas = Image.new("RGBA", (820, 420), (28, 30, 36, 255))
        d = ImageDraw.Draw(canvas)
        d.rectangle((0, 210, 820, 420), fill=(236, 240, 246, 255))
        for row_y in (0, 210):
            x = 28
            for sz in [128, 64, 48, 32, 24, 16]:
                tile = images[sz]
                y = row_y + (210 - sz) // 2
                canvas.paste(tile, (x, y), tile)
                x += sz + 36
        canvas.save(preview_path, "PNG")
        print(f"Preview saved to {preview_path}")


if __name__ == "__main__":
    main()
