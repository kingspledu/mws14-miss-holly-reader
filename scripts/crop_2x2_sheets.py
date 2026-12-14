"""
Pillow 2x2 Auto-Crop & Right 14% Watermark Margin Trimmer
Based on kingspledu reading-illustration-pipeline-meta.

Usage:
  python scripts/crop_2x2_sheets.py --raw-dir raw_sheets
"""
import argparse
import json
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PROMPTS_JSON = ROOT / "data" / "sheets_2x2_prompts.json"
OUT_ILLUS = ROOT / "assets" / "illustrations"
MANIFEST_JS = ROOT / "js" / "illustrations_manifest.js"


def is_white_row(px, y, x0, x1, thresh=240):
    step = max(1, (x1 - x0) // 120)
    white = sum(1 for x in range(x0, x1, step) if all(c >= thresh for c in px[x, y][:3]))
    total = len(range(x0, x1, step))
    return (white / max(1, total)) > 0.90


def is_white_col(px, x, y0, y1, thresh=240):
    step = max(1, (y1 - y0) // 120)
    white = sum(1 for y in range(y0, y1, step) if all(c >= thresh for c in px[x, y][:3]))
    total = len(range(y0, y1, step))
    return (white / max(1, total)) > 0.90


def trim_white_edges(im, inset=3):
    w, h = im.size
    px = im.load()
    x0, y0, x1, y1 = 0, 0, w, h
    while x0 < x1 - 10 and is_white_col(px, x0, y0, y1):
        x0 += 1
    while x1 > x0 + 10 and is_white_col(px, x1 - 1, y0, y1):
        x1 -= 1
    while y0 < y1 - 10 and is_white_row(px, y0, x0, x1):
        y0 += 1
    while y1 > y0 + 10 and is_white_row(px, y1 - 1, x0, x1):
        y1 -= 1
    return im.crop((min(x0 + inset, x1 - 1), min(y0 + inset, y1 - 1), max(x1 - inset, x0 + 1), max(y1 - inset, y0 + 1)))


def enforce_square_1x1(im):
    """Center-crop minimally so every final scene image is an exact 1:1 square."""
    w, h = im.size
    if w == h:
        return im
    side = min(w, h)
    left = (w - side) // 2
    top = (h - side) // 2
    return im.crop((left, top, left + side, top + side))


def split_2x2_right_margin(im):
    w, h = im.size
    px = im.load()
    # Strip right ~20% pure white watermark margin automatically (reverse-scan from 89% per v2)
    gx1 = int(w * 0.89)
    while gx1 > int(w * 0.62) and is_white_col(px, gx1 - 1, int(h * 0.08), int(h * 0.92)):
        gx1 -= 1
    gx0 = 0
    while gx0 < int(w * 0.15) and is_white_col(px, gx0, int(h * 0.08), int(h * 0.92)):
        gx0 += 1
    gy0 = 0
    while gy0 < int(h * 0.15) and is_white_row(px, gy0, gx0, gx1):
        gy0 += 1
    gy1 = h
    while gy1 > int(h * 0.85) and is_white_row(px, gy1 - 1, gx0, gx1):
        gy1 -= 1

    grid = im.crop((gx0, gy0, gx1, gy1))
    gw, gh = grid.size
    gpx = grid.load()
    vx = [x for x in range(int(gw * 0.43), int(gw * 0.57)) if is_white_col(gpx, x, 5, gh - 5)]
    hy = [y for y in range(int(gh * 0.43), int(gh * 0.57)) if is_white_row(gpx, y, 5, gw - 5)]
    sx = (vx[0] + vx[-1]) // 2 if vx else gw // 2
    sy = (hy[0] + hy[-1]) // 2 if hy else gh // 2
    boxes = [(0, 0, sx, sy), (sx, 0, gw, sy), (0, sy, sx, gh), (sx, sy, gw, gh)]
    return [enforce_square_1x1(trim_white_edges(grid.crop(b), inset=3)) for b in boxes]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw-dir", default=str(ROOT / "raw_sheets"), help="Folder containing sheet_001.png .. sheet_097.png")
    args = ap.parse_args()

    raw_dir = Path(args.raw_dir)
    OUT_ILLUS.mkdir(parents=True, exist_ok=True)
    sheet_map = {}
    for pfile in [PROMPTS_JSON, ROOT / "data" / "extra_sheets_2x2_prompts.json"]:
        if pfile.exists():
            meta = json.loads(pfile.read_text(encoding="utf-8"))
            for s in meta["sheets"]:
                sheet_map[s["sheet_id"]] = s["scene_ids"]

    cropped_count = 0
    for sheet_id, scene_ids in sheet_map.items():
        src = raw_dir / f"{sheet_id}.png"
        if not src.exists():
            continue
        # Skip if all 4 panels already exist and are newer than src
        src_mtime = src.stat().st_mtime
        if all((OUT_ILLUS / f"{sid}.png").exists() and (OUT_ILLUS / f"{sid}.png").stat().st_mtime >= src_mtime for sid in scene_ids):
            continue
        im = Image.open(src).convert("RGB")
        panels = split_2x2_right_margin(im)
        for idx, sid in enumerate(scene_ids):
            panels[idx].save(OUT_ILLUS / f"{sid}.png", "PNG", optimize=True)
            cropped_count += 1

    # Rebuild progressive manifest from actual PNGs on disk
    existing = sorted(p.stem for p in OUT_ILLUS.glob("s*.png"))
    manifest_obj = {sid: True for sid in existing}
    MANIFEST_JS.write_text(
        "// Auto-updated by scripts/crop_2x2_sheets.py\nwindow.GENERATED_SCENES = "
        + json.dumps(manifest_obj, ensure_ascii=False)
        + ";\n",
        encoding="utf-8",
    )
    print(f"Cropped {cropped_count} panels; manifest now lists {len(existing)} scenes.")


if __name__ == "__main__":
    main()
