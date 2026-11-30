#!/usr/bin/env python3
"""
Empirical Benchmark: 2D Run-Length & Greedy Voxel Meshing vs Naive 1-Cube-Per-Pixel
on Real `pixel-agents` Sprites (Characters, Furniture, Walls, Carpets, Floors, Pets, Bubbles).

Simulates both:
1. Per-category sprite meshing metrics across all real `pixel-agents` assets.
2. Full 8-Agent + 40-Furniture + 2-Pet + 52-Wall + 166-Floor Office (live frame + full animation geometry cache).
"""

import colorsys
import json
import os
import time
from pathlib import Path
from typing import Dict, List, Tuple
from PIL import Image

REPO_ROOT = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/"
    "13804d33-b9bc-43a4-8c0d-0847a4088100/scratch/repos/pixel/pixel-agents"
)
WEBVIEW_DIR = REPO_ROOT / "webview-ui"
ASSETS_DIR = WEBVIEW_DIR / "public" / "assets"
SPRITES_DIR = WEBVIEW_DIR / "src" / "office" / "sprites"
CHAR_ART_DIR = WEBVIEW_DIR / "src" / "characters" / "art"

SpriteData = List[List[str]]  # [row][col] -> '' | '#rrggbb' | '#rrggbbaa'


# ── PNG & JSON Sprite Decoders (matching core/src/assets/pngDecoder.ts) ──────

def rgba_to_hex(r: int, g: int, b: int, a: int) -> str:
    if a < 16:  # transparent threshold (pixel-agents alpha=0 is '')
        return ""
    if a == 255:
        return f"#{r:02x}{g:02x}{b:02x}"
    return f"#{r:02x}{g:02x}{b:02x}{a:02x}"


def load_png_rgba(path: Path) -> Tuple[int, int, List[Tuple[int, int, int, int]]]:
    img = Image.open(path).convert("RGBA")
    w, h = img.size
    raw = img.tobytes()
    return w, h, [(raw[i], raw[i + 1], raw[i + 2], raw[i + 3]) for i in range(0, len(raw), 4)]


def png_to_sprite(path: Path) -> SpriteData:
    w, h, data = load_png_rgba(path)
    sprite: SpriteData = []
    for y in range(h):
        row = [rgba_to_hex(*data[y * w + x]) for x in range(w)]
        sprite.append(row)
    return sprite


def flip_horizontal(sprite: SpriteData) -> SpriteData:
    return [list(reversed(row)) for row in sprite]


def load_bubble_json(path: Path) -> SpriteData:
    raw = json.loads(path.read_text())
    palette = raw["palette"]
    return [[palette.get(px, px) for px in row] for row in raw["pixels"]]


# ── Character Sheet Compositor (matching defaultCharacterProfiles.ts) ────────

def colorize_rgba_buffer(
    buf: List[Tuple[int, int, int, int]],
    h_deg: float,
    s_pct: float,
    b_val: float,
    c_val: float,
) -> List[Tuple[int, int, int, int]]:
    out = []
    h_norm = (h_deg % 360) / 360.0
    s_norm = max(0.0, min(1.0, s_pct / 100.0))
    c_factor = (100.0 + c_val) / 100.0
    for r, g, b, a in buf:
        if a == 0:
            out.append((0, 0, 0, 0))
            continue
        lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
        if c_val != 0:
            lum = 0.5 + (lum - 0.5) * c_factor
        if b_val != 0:
            lum = lum + b_val / 200.0
        lum = max(0.0, min(1.0, lum))
        rf, gf, bf = colorsys.hls_to_rgb(h_norm, lum, s_norm)
        out.append((int(round(rf * 255)), int(round(gf * 255)), int(round(bf * 255)), a))
    return out


def apply_palette_swap(
    buf: List[Tuple[int, int, int, int]], swap_map: Dict[str, str]
) -> List[Tuple[int, int, int, int]]:
    if not swap_map:
        return buf
    norm_map = {k.lower(): v.lower() for k, v in swap_map.items()}
    out = []
    for r, g, b, a in buf:
        if a == 0:
            out.append((0, 0, 0, 0))
            continue
        hx = f"#{r:02x}{g:02x}{b:02x}"
        if hx in norm_map:
            nh = norm_map[hx]
            out.append((int(nh[1:3], 16), int(nh[3:5], 16), int(nh[5:7], 16), a))
        else:
            out.append((r, g, b, a))
    return out


def alpha_composite_sheet(
    dst: List[Tuple[int, int, int, int]], src: List[Tuple[int, int, int, int]]
) -> None:
    for i, (sr, sg, sb, sa) in enumerate(src):
        if sa == 0:
            continue
        if sa == 255:
            dst[i] = (sr, sg, sb, 255)
        else:
            dr, dg, db, da = dst[i]
            fa = sa / 255.0
            out_a = sa + int(da * (1.0 - fa))
            if out_a > 0:
                nr = int(sr * fa + dr * (1.0 - fa))
                ng = int(sg * fa + dg * (1.0 - fa))
                nb = int(sb * fa + db * (1.0 - fa))
                dst[i] = (nr, ng, nb, out_a)


def build_eight_agent_cast() -> List[Tuple[str, Dict[str, List[SpriteData]]]]:
    """Composite 8 authentic character sheets (128x96 -> 32 SpriteData frames of 16x32 each)."""
    wardrobe = json.loads((CHAR_ART_DIR / "wardrobe.json").read_text())
    parts_meta = wardrobe["parts"]

    def find_swaps(category: str, part_id: str, palette_name: str) -> Dict[str, str]:
        for item in parts_meta.get(category, []):
            if item["id"] == part_id:
                return item.get("swaps", {}).get(palette_name, {})
        return {}

    profiles = [
        {
            "name": "Suit (Agent 1 - Lead)",
            "body": "flat", "eyes": "plain", "hair": "mop", "pants": "shorts",
            "shoes": "boots", "full": "business_suit",
            "colors": {
                "hair": ("colorize", 29, 42, -18, 6),
                "shoes": ("swap", "Black"),
                "pants": ("colorize", 207, 75, -19, -4),
            },
        },
        {
            "name": "Dress (Agent 2)",
            "body": "bust", "eyes": "lashes", "hair": "long", "full": "dress",
            "colors": {
                "full": ("swap", "Black"),
                "hair": ("colorize", 28, 55, 8, 15),
            },
        },
        {
            "name": "Spike (Agent 3)",
            "body": "flat", "eyes": "plain", "hair": "spiky",
            "top": "long_sleeved_shirt", "pants": "shorts", "shoes": "boots",
            "colors": {
                "hair": ("colorize", 24, 54, -57, -57),
                "shoes": ("swap", "Black"),
                "top": ("colorize", 347, 0, 93, 93),
                "pants": ("colorize", 207, 75, -19, -4),
            },
        },
        {
            "name": "Aura (Agent 4)",
            "body": "bust", "eyes": "plain", "hair": "parted",
            "top": "long_sleeved_shirt", "pants": "shorts",
            "colors": {
                "skin": ("swap", "Tan"),
                "pants": ("colorize", 16, 17, 36, 40),
                "hair": ("colorize", 12, 12, 72, -25),
                "top": ("colorize", 347, 0, 93, 93),
            },
        },
        {
            "name": "Tidy (Agent 5)",
            "body": "bust", "eyes": "lashes", "hair": "bob",
            "top": "long_sleeved_shirt", "pants": "shorts",
            "colors": {
                "skin": ("swap", "Pale"),
                "top": ("colorize", 4, 55, 6, 1),
                "hair": ("colorize", 9, 5, -72, -79),
                "pants": ("colorize", 7, 2, -70, -69),
            },
        },
        {
            "name": "Bob (Agent 6)",
            "body": "flat", "eyes": "plain", "hair": "parted",
            "top": "tshirt", "jacket": "vest", "pants": "low_cut_jeans", "shoes": "sneakers",
            "colors": {
                "skin": ("swap", "Dark"),
                "top": ("colorize", 2, 75, -28, -10),
                "hair": ("colorize", 9, 5, -72, -79),
                "shoes": ("swap", "White"),
                "pants": ("colorize", 227, 29, -34, -24),
            },
        },
        {
            "name": "CEO Liaison (Agent 7)",
            "body": "flat", "eyes": "plain", "hair": "slicked_back",
            "full": "suit_and_tie", "shoes": "boots", "shades": "glasses", "watch": "watch",
            "colors": {
                "hair": ("colorize", 210, 15, -45, 10),
                "full": ("colorize", 220, 45, -30, 10),
                "shoes": ("swap", "Black"),
            },
        },
        {
            "name": "Memory Librarian (Agent 8)",
            "body": "bust", "eyes": "lashes", "hair": "side_swept",
            "top": "turtleneck", "jacket": "blazer", "pants": "jeans",
            "shoes": "sneakers", "lanyard": "lanyard",
            "colors": {
                "top": ("colorize", 38, 60, 10, 5),
                "jacket": ("colorize", 25, 45, -25, 5),
                "pants": ("colorize", 215, 50, -20, 0),
                "hair": ("colorize", 18, 50, -30, 10),
            },
        },
    ]

    sheet_w, sheet_h = 128, 96
    results = []

    for prof in profiles:
        canvas = [(0, 0, 0, 0)] * (sheet_w * sheet_h)
        colors = prof.get("colors", {})

        # 1. Body
        body_id = prof["body"]
        _, _, body_buf = load_png_rgba(CHAR_ART_DIR / "body" / f"{body_id}.png")
        if "skin" in colors and colors["skin"][0] == "swap":
            body_buf = apply_palette_swap(body_buf, find_swaps("body", body_id, colors["skin"][1]))
        alpha_composite_sheet(canvas, body_buf)

        # 2. Eyes
        eye_shape = prof["eyes"]
        for eye_file in ["whites.png", "iris.both.png", "lashes.png"]:
            ep = CHAR_ART_DIR / "eyes" / eye_shape / eye_file
            if ep.exists():
                _, _, ebuf = load_png_rgba(ep)
                alpha_composite_sheet(canvas, ebuf)

        # 3. Wardrobe layers in draw order
        layer_order = [
            ("pants", "pants"),
            ("top", "top"),
            ("full", "full"),
            ("tie", "full"),
            ("jacket", "jacket"),
            ("lanyard", "lanyard"),
            ("watch", "watch"),
            ("shoes", "shoes"),
            ("hair", "hair"),
            ("shades", "shades"),
        ]
        for folder, slot_key in layer_order:
            part_id = prof.get(slot_key)
            if not part_id:
                continue
            pp = CHAR_ART_DIR / folder / f"{part_id}.png"
            if not pp.exists():
                continue
            _, _, pbuf = load_png_rgba(pp)
            cspec = colors.get(folder) or colors.get(slot_key)
            if cspec:
                if cspec[0] == "colorize":
                    pbuf = colorize_rgba_buffer(pbuf, cspec[1], cspec[2], cspec[3], cspec[4])
                elif cspec[0] == "swap":
                    pbuf = apply_palette_swap(pbuf, find_swaps(folder, part_id, cspec[1]))
            alpha_composite_sheet(canvas, pbuf)

        # Props on reading frames (paper.png & reading-glasses.png)
        for prop_name in ["paper.png", "reading-glasses.png"]:
            pp = CHAR_ART_DIR / "props" / prop_name
            if pp.exists():
                _, _, prop_buf = load_png_rgba(pp)
                alpha_composite_sheet(canvas, prop_buf)

        # Slice into 3 rows (down, up, right) x 8 frames (16x32) + flip right -> left (total 32 frames)
        dirs = {}
        for row_idx, dname in enumerate(["down", "up", "right"]):
            frames: List[SpriteData] = []
            for f_idx in range(8):
                frame: SpriteData = []
                for y in range(32):
                    line = []
                    for x in range(16):
                        px = canvas[(row_idx * 32 + y) * sheet_w + (f_idx * 16 + x)]
                        line.append(rgba_to_hex(*px))
                    frame.append(line)
                frames.append(frame)
            dirs[dname] = frames
        dirs["left"] = [flip_horizontal(f) for f in dirs["right"]]
        results.append((prof["name"], dirs))

    return results


# ── Load Furniture, Walls, Carpets, Floors, Pets ─────────────────────────────

def load_all_furniture_sprites() -> Dict[str, dict]:
    """Load every furniture asset manifest + PNG sprite."""
    catalog: Dict[str, dict] = {}
    furn_root = ASSETS_DIR / "furniture"

    def walk_manifest(node: dict, folder: Path, inherited: dict):
        merged = {**inherited, **{k: v for k, v in node.items() if k != "members"}}
        if node.get("type") == "asset":
            asset_id = node["id"]
            png_path = folder / node.get("file", f"{asset_id}.png")
            if png_path.exists():
                sp = png_to_sprite(png_path)
                catalog[asset_id] = {
                    "id": asset_id,
                    "category": merged.get("category", "misc"),
                    "footprintW": merged.get("footprintW", 1),
                    "footprintH": merged.get("footprintH", 1),
                    "sprite": sp,
                    "mirrorSide": merged.get("mirrorSide", False),
                    "orientation": merged.get("orientation"),
                }
                if merged.get("mirrorSide") and merged.get("orientation") == "side":
                    catalog[f"{asset_id}:left"] = {
                        **catalog[asset_id],
                        "id": f"{asset_id}:left",
                        "sprite": flip_horizontal(sp),
                        "orientation": "left",
                    }
        else:
            for child in node.get("members", []):
                walk_manifest(child, folder, merged)

    for mf in sorted(furn_root.glob("*/manifest.json")):
        data = json.loads(mf.read_text())
        walk_manifest(data, mf.parent, {})
    return catalog


def load_wall_pieces() -> List[SpriteData]:
    w, h, data = load_png_rgba(ASSETS_DIR / "walls" / "wall_0.png")
    pieces: List[SpriteData] = []
    for mask in range(16):
        ox = (mask % 4) * 16
        oy = (mask // 4) * 32
        sp = [[rgba_to_hex(*data[(oy + r) * w + (ox + c)]) for c in range(16)] for r in range(32)]
        pieces.append(sp)
    return pieces


def load_carpet_pieces() -> List[SpriteData]:
    pieces: List[SpriteData] = []
    for cp in sorted((ASSETS_DIR / "carpets").glob("carpet_*.png")):
        w, h, data = load_png_rgba(cp)
        for ms in range(1, 16):  # skip 0 (empty)
            ox = (ms % 4) * 16
            oy = (ms // 4) * 16
            sp = [[rgba_to_hex(*data[(oy + r) * w + (ox + c)]) for c in range(16)] for r in range(16)]
            pieces.append(sp)
    return pieces


def load_pet_sprites() -> Dict[str, List[SpriteData]]:
    pets: Dict[str, List[SpriteData]] = {}
    for pet_dir in sorted((ASSETS_DIR / "pets").glob("*")):
        png_path = pet_dir / "pet.png"
        if not png_path.exists():
            continue
        w, h, data = load_png_rgba(png_path)
        frames: List[SpriteData] = []
        # Row 0 & Row 1: 6 frames x 16x32
        for ry in [0, 32]:
            for fx in range(6):
                ox = fx * 16
                sp = [[rgba_to_hex(*data[(ry + r) * w + (ox + c)]) for c in range(16)] for r in range(32)]
                frames.append(sp)
        # Row 2: 3 frames x 32x32 + flipped walkLeft (3 frames)
        for fx in range(3):
            ox = fx * 32
            sp = [[rgba_to_hex(*data[(64 + r) * w + (ox + c)]) for c in range(32)] for r in range(32)]
            frames.append(sp)
            frames.append(flip_horizontal(sp))
        pets[pet_dir.name] = frames
    return pets


# ── Meshing Algorithms on SpriteData = string[][] ────────────────────────────

def mesh_naive_cubes(sprite: SpriteData) -> dict:
    """Algo 1: 1 BoxGeometry(1,1,D) per non-transparent pixel."""
    h = len(sprite)
    w = len(sprite[0]) if h else 0
    boxes = sum(1 for r in range(h) for c in range(w) if sprite[r][c] != "")
    quads = boxes * 6
    tris = boxes * 12
    verts = boxes * 24
    indices = boxes * 36
    # Float32 pos(12) + norm(12) + color(12) = 36 B/vert + Uint16 index(2 B/idx)
    bytes_f32 = verts * 36 + indices * 2
    return {"boxes": boxes, "quads": quads, "tris": tris, "verts": verts, "bytes": bytes_f32}


def mesh_rle_1d_boxes(sprite: SpriteData) -> dict:
    """Algo 2: 1D Horizontal Run-Length Same-Color Box Merging."""
    h = len(sprite)
    w = len(sprite[0]) if h else 0
    boxes = 0
    for r in range(h):
        c = 0
        row = sprite[r]
        while c < w:
            col_hex = row[c]
            if col_hex == "":
                c += 1
                continue
            end = c + 1
            while end < w and row[end] == col_hex:
                end += 1
            boxes += 1
            c = end
    quads = boxes * 6
    tris = boxes * 12
    verts = boxes * 24
    indices = boxes * 36
    bytes_f32 = verts * 36 + indices * 2
    return {"boxes": boxes, "quads": quads, "tris": tris, "verts": verts, "bytes": bytes_f32}


def greedy_2d_rects(grid: List[List[str]]) -> List[Tuple[int, int, int, int, str]]:
    """Maximal 2D rectangle greedy decomposition over identical non-empty cell tokens."""
    h = len(grid)
    w = len(grid[0]) if h else 0
    visited = [[False] * w for _ in range(h)]
    rects: List[Tuple[int, int, int, int, str]] = []
    for r in range(h):
        for c in range(w):
            token = grid[r][c]
            if token == "" or visited[r][c]:
                continue
            # Expand width
            rw = 1
            while c + rw < w and not visited[r][c + rw] and grid[r][c + rw] == token:
                rw += 1
            # Expand height
            rh = 1
            while r + rh < h:
                if all(not visited[r + rh][c + k] and grid[r + rh][c + k] == token for k in range(rw)):
                    rh += 1
                else:
                    break
            for dr in range(rh):
                for dc in range(rw):
                    visited[r + dr][c + dc] = True
            rects.append((c, r, rw, rh, token))
    return rects


def mesh_greedy_2d_boxes(sprite: SpriteData) -> dict:
    """Algo 3: 2D Greedy Same-Color Box Merging (each merged rect = 1 BoxGeometry(rw, rh, D))."""
    rects = greedy_2d_rects(sprite)
    boxes = len(rects)
    quads = boxes * 6
    tris = boxes * 12
    verts = boxes * 24
    indices = boxes * 36
    bytes_f32 = verts * 36 + indices * 2
    return {"boxes": boxes, "quads": quads, "tris": tris, "verts": verts, "bytes": bytes_f32}


def mesh_culled_greedy_surface(sprite: SpriteData) -> dict:
    """
    Algo 4: True Voxel Surface Meshing (Interior Face Culling + 2D Greedy Front/Back + 1D RLE Rim).
    - Front (+Z) & Back (-Z): 2 quads per 2D greedy same-color rectangle (zero hidden interior faces!).
    - Rim (-X, +X, +Y, -Y): emitted ONLY where neighbor is transparent (''), merged via 1D RLE of same color!
    """
    h = len(sprite)
    w = len(sprite[0]) if h else 0
    fb_rects = greedy_2d_rects(sprite)
    fb_quads = len(fb_rects) * 2  # +Z and -Z

    rim_quads = 0
    # Top (+Y) and Bottom (-Y) boundary edges along rows
    for r in range(h):
        # Top edge: pixel (r,c) opaque and (r-1,c) empty
        c = 0
        while c < w:
            px = sprite[r][c]
            above_empty = (r == 0) or (sprite[r - 1][c] == "")
            if px != "" and above_empty:
                end = c + 1
                while end < w and sprite[r][end] == px and ((r == 0) or (sprite[r - 1][end] == "")):
                    end += 1
                rim_quads += 1
                c = end
            else:
                c += 1
        # Bottom edge: pixel (r,c) opaque and (r+1,c) empty
        c = 0
        while c < w:
            px = sprite[r][c]
            below_empty = (r == h - 1) or (sprite[r + 1][c] == "")
            if px != "" and below_empty:
                end = c + 1
                while end < w and sprite[r][end] == px and ((r == h - 1) or (sprite[r + 1][end] == "")):
                    end += 1
                rim_quads += 1
                c = end
            else:
                c += 1

    # Left (-X) and Right (+X) boundary edges along cols
    for c in range(w):
        # Left edge: pixel (r,c) opaque and (r,c-1) empty
        r = 0
        while r < h:
            px = sprite[r][c]
            left_empty = (c == 0) or (sprite[r][c - 1] == "")
            if px != "" and left_empty:
                end = r + 1
                while end < h and sprite[end][c] == px and ((c == 0) or (sprite[end][c - 1] == "")):
                    end += 1
                rim_quads += 1
                r = end
            else:
                r += 1
        # Right edge: pixel (r,c) opaque and (r,c+1) empty
        r = 0
        while r < h:
            px = sprite[r][c]
            right_empty = (c == w - 1) or (sprite[r][c + 1] == "")
            if px != "" and right_empty:
                end = r + 1
                while end < h and sprite[end][c] == px and ((c == w - 1) or (sprite[end][c + 1] == "")):
                    end += 1
                rim_quads += 1
                r = end
            else:
                r += 1

    quads = fb_quads + rim_quads
    tris = quads * 2
    verts = quads * 4
    indices = quads * 6
    bytes_f32 = verts * 36 + indices * 2
    return {"boxes": len(fb_rects), "quads": quads, "tris": tris, "verts": verts, "bytes": bytes_f32}


def mesh_textured_silhouette_greedy(sprite: SpriteData) -> dict:
    """
    Algo 5: Pixel-Textured Silhouette Greedy Meshing (NearestFilter Sprite Texture + Opaque Mask Greedy).
    - Front (+Z) & Back (-Z): 2D Greedy Quads over opaque mask ('1' vs '') regardless of color (UV-mapped to crisp NearestFilter texture).
    - Rim (-X, +X, +Y, -Y): 1D RLE over opaque mask boundary (UV-mapped to edge pixel texels!).
    """
    h = len(sprite)
    w = len(sprite[0]) if h else 0
    mask = [["1" if sprite[r][c] != "" else "" for c in range(w)] for r in range(h)]
    # Reuse culled greedy surface on binary opaque mask!
    res = mesh_culled_greedy_surface(mask)
    # Vertex layout uses UV (Float32x2 = 8B) instead of Color (Float32x3 = 12B): 32 B/vert + 2 B/idx
    verts = res["verts"]
    indices = res["quads"] * 6
    res["bytes"] = verts * 32 + indices * 2
    return res


def aggregate_sprites(sprites: List[SpriteData]) -> Dict[str, dict]:
    algos = {
        "naive": mesh_naive_cubes,
        "rle_1d": mesh_rle_1d_boxes,
        "greedy_2d_box": mesh_greedy_2d_boxes,
        "culled_greedy_surf": mesh_culled_greedy_surface,
        "textured_silhouette": mesh_textured_silhouette_greedy,
    }
    totals = {k: {"boxes": 0, "quads": 0, "tris": 0, "verts": 0, "bytes": 0, "ms": 0.0} for k in algos}
    for sp in sprites:
        for k, fn in algos.items():
            t0 = time.perf_counter()
            r = fn(sp)
            dt_ms = (time.perf_counter() - t0) * 1000.0
            for field in ("boxes", "quads", "tris", "verts", "bytes"):
                totals[k][field] += r[field]
            totals[k]["ms"] += dt_ms
    return totals


def pct_reduction(new_val: int, base_val: int) -> float:
    if base_val == 0:
        return 0.0
    return (1.0 - new_val / base_val) * 100.0


def main():
    print("=" * 92)
    print("PIXEL-AGENTS 2D -> 3D VOXEL DIORAMA MESHING BENCHMARK (REAL REPOSITORY SPRITES)")
    print("=" * 92)

    cast = build_eight_agent_cast()
    furniture_catalog = load_all_furniture_sprites()
    wall_pieces = load_wall_pieces()
    carpet_pieces = load_carpet_pieces()
    pet_map = load_pet_sprites()
    bubbles = [
        load_bubble_json(SPRITES_DIR / "bubble-permission.json"),
        load_bubble_json(SPRITES_DIR / "bubble-waiting.json"),
        load_bubble_json(SPRITES_DIR / "bubble-pet.json"),
    ]
    floor_sprites = [png_to_sprite(p) for p in sorted((ASSETS_DIR / "floors").glob("floor_*.png"))]

    # Flatten character frames (8 characters x 32 frames = 256 frames)
    all_char_frames: List[SpriteData] = []
    sample_live_char_frames: List[SpriteData] = []
    for idx, (name, dirs) in enumerate(cast):
        for d in ["down", "up", "right", "left"]:
            all_char_frames.extend(dirs[d])
        # Live pose in office: 5 typing/seated, 2 walking, 1 reading
        if idx < 5:
            sample_live_char_frames.append(dirs["down" if idx % 2 == 0 else "up"][3])  # type1
        elif idx < 7:
            sample_live_char_frames.append(dirs["right"][0])  # walk1
        else:
            sample_live_char_frames.append(dirs["down"][5])  # read1

    unique_furn_sprites = [v["sprite"] for k, v in furniture_catalog.items() if not k.endswith(":left")]
    all_pet_frames = [sp for frames in pet_map.values() for sp in frames]

    categories = [
        (f"Characters (8 Cast x 32 frames = {len(all_char_frames)} frames)", all_char_frames),
        (f"Furniture Catalog ({len(unique_furn_sprites)} unique PNG sprites)", unique_furn_sprites),
        (f"Wall Auto-Tiles ({len(wall_pieces)} bitmask pieces, 16x32)", wall_pieces),
        (f"Carpet Marching-Squares ({len(carpet_pieces)} pieces, 16x16)", carpet_pieces),
        (f"Floor Patterns ({len(floor_sprites)} tiles, 16x16)", floor_sprites),
        (f"Pets: Claudio + Gitcat ({len(all_pet_frames)} frames)", all_pet_frames),
        (f"Speech Bubbles ({len(bubbles)} JSON sprites, 11x13)", bubbles),
    ]

    summary_json = {"categories": {}, "office_8_agents_40_furniture": {}}

    for title, sp_list in categories:
        res = aggregate_sprites(sp_list)
        base = res["naive"]
        print(f"\n--- {title} ---")
        print(
            f"{'Algorithm':<28} | {'Boxes/Rects':>11} | {'Triangles':>11} | {'Vertices':>11} | "
            f"{'Tri Red %':>9} | {'Buffer KB':>10} | {'CPU ms':>7}"
        )
        print("-" * 102)
        for key, label in [
            ("naive", "1. Naive 1-Cube/Pixel"),
            ("rle_1d", "2. 1D RLE Same-Color Box"),
            ("greedy_2d_box", "3. 2D Greedy Same-Color Box"),
            ("culled_greedy_surf", "4. Culled + 2D Greedy Surf"),
            ("textured_silhouette", "5. Textured Silhouette Grd"),
        ]:
            r = res[key]
            t_red = pct_reduction(r["tris"], base["tris"])
            kb = r["bytes"] / 1024.0
            print(
                f"{label:<28} | {r['boxes']:>11,d} | {r['tris']:>11,d} | {r['verts']:>11,d} | "
                f"{t_red:>8.2f}% | {kb:>9.2f}K | {r['ms']:>6.2f}"
            )
        summary_json["categories"][title] = res

    # ── Full Office Benchmark: 8 Agents + 40 Placed Furniture + 2 Pets + Layout ──
    default_layout = json.loads((ASSETS_DIR / "default-layout-1.json").read_text())
    placed_furn = list(default_layout["furniture"])  # 36 items in default-layout-1.json
    # Add 4 executive items to reach exact 40-furniture office (CEO Red-Lane Desk, Memory Cabinet, Whiteboard, Large Plant)
    extra_4 = [
        {"uid": "ceo-redlane-desk", "type": "DESK_FRONT", "col": 12, "row": 11},
        {"uid": "memory-cabinet", "type": "DOUBLE_BOOKSHELF", "col": 15, "row": 9},
        {"uid": "arch-whiteboard", "type": "WHITEBOARD", "col": 10, "row": 9},
        {"uid": "exec-large-plant", "type": "LARGE_PLANT", "col": 18, "row": 19},
    ]
    placed_furn.extend(extra_4)
    assert len(placed_furn) == 40, f"Expected 40 furniture items, got {len(placed_furn)}"

    # Replace 5 PCs with ON frames to reflect 5 actively typing agents
    pc_replaced = 0
    live_furn_sprites: List[SpriteData] = []
    for item in placed_furn:
        ftype = item["type"]
        if ftype == "PC_FRONT_OFF" and pc_replaced < 2:
            ftype = "PC_FRONT_ON_1"
            pc_replaced += 1
        entry = furniture_catalog[ftype]
        live_furn_sprites.append(entry["sprite"])

    live_pet_sprites = [pet_map["claudio"][0], pet_map["gitcat"][0]]
    live_bubble_sprites = [bubbles[0], bubbles[1]]  # 1 permission, 1 waiting

    # Count walls and floors in default-layout-1.json
    tiles = default_layout["tiles"]
    cols, rows = default_layout["cols"], default_layout["rows"]
    wall_count = sum(1 for t in tiles if t == 0)
    floor_count = sum(1 for t in tiles if 1 <= t <= 9)

    # Build 2D greedy floor & wall slab counts for architectural comparison
    wall_grid = [
        ["W" if tiles[r * cols + c] == 0 else "" for c in range(cols)]
        for r in range(rows)
    ]
    floor_grid = [
        [str(tiles[r * cols + c]) if 1 <= tiles[r * cols + c] <= 9 else "" for c in range(cols)]
        for r in range(rows)
    ]
    greedy_wall_slabs = len(greedy_2d_rects(wall_grid))
    greedy_floor_slabs = len(greedy_2d_rects(floor_grid))

    # Live Rendered Scene: 8 Agents + 40 Furniture + 2 Pets + 2 Bubbles
    live_dynamic_and_props = sample_live_char_frames + live_furn_sprites + live_pet_sprites + live_bubble_sprites
    live_scene_res = aggregate_sprites(live_dynamic_and_props)

    # Add walls (52 wall tiles) & floors (166 floor tiles):
    # Naive per-voxel wall (16x32x16? Even as 16x32 1-layer sprite vs 3D block: let's measure both sprite-extruded walls and greedy 3D architectural slabs!)
    wall_sprite_instances = [wall_pieces[5]] * wall_count  # representative wall piece
    floor_sprite_instances = [floor_sprites[0]] * floor_count
    live_walls_floors_naive = aggregate_sprites(wall_sprite_instances + floor_sprite_instances)

    print("\n" + "=" * 92)
    print(f"FULL 8-AGENT + 40-FURNITURE + 2-PET OFFICE SCENE BENCHMARK")
    print(f"(Layout: {cols}x{rows} grid, {wall_count} wall tiles, {floor_count} floor tiles, 40 furniture, 8 agents, 2 pets)")
    print("=" * 92)

    print("\n[A] LIVE RENDERED PROPS & CHARACTERS (8 Active Agents + 40 Placed Furniture + 2 Pets + 2 Bubbles):")
    base_live = live_scene_res["naive"]
    print(
        f"{'Algorithm':<28} | {'Boxes/Rects':>11} | {'Triangles':>11} | {'Vertices':>11} | "
        f"{'Tri Red %':>9} | {'VRAM KB':>10}"
    )
    print("-" * 92)
    for key, label in [
        ("naive", "1. Naive 1-Cube/Pixel"),
        ("rle_1d", "2. 1D RLE Same-Color Box"),
        ("greedy_2d_box", "3. 2D Greedy Same-Color Box"),
        ("culled_greedy_surf", "4. Culled + 2D Greedy Surf"),
        ("textured_silhouette", "5. Textured Silhouette Grd"),
    ]:
        r = live_scene_res[key]
        t_red = pct_reduction(r["tris"], base_live["tris"])
        print(
            f"{label:<28} | {r['boxes']:>11,d} | {r['tris']:>11,d} | {r['verts']:>11,d} | "
            f"{t_red:>8.2f}% | {r['bytes']/1024.0:>9.2f}K"
        )

    print(
        f"\n[B] ARCHITECTURAL SHELL (Walls: {wall_count} tiles -> {greedy_wall_slabs} greedy slabs | "
        f"Floors: {floor_count} tiles -> {greedy_floor_slabs} greedy slabs):"
    )
    naive_shell_tris = live_walls_floors_naive["naive"]["tris"]
    naive_shell_verts = live_walls_floors_naive["naive"]["verts"]
    naive_shell_bytes = live_walls_floors_naive["naive"]["bytes"]
    greedy_shell_boxes = greedy_wall_slabs + greedy_floor_slabs
    greedy_shell_tris = greedy_shell_boxes * 12
    greedy_shell_verts = greedy_shell_boxes * 24
    greedy_shell_bytes = greedy_shell_verts * 32 + greedy_shell_boxes * 36 * 2
    print(
        f"  - Naive 1-Cube/Pixel Walls+Floors : {live_walls_floors_naive['naive']['boxes']:,d} boxes | "
        f"{naive_shell_tris:,d} tris | {naive_shell_verts:,d} verts | {naive_shell_bytes/1024.0:,.1f} KB"
    )
    print(
        f"  - Greedy Textured Architectural   : {greedy_shell_boxes:,d} slabs | "
        f"{greedy_shell_tris:,d} tris | {greedy_shell_verts:,d} verts | {greedy_shell_bytes/1024.0:,.2f} KB "
        f"(-{pct_reduction(greedy_shell_tris, naive_shell_tris):.2f}% tris!)"
    )

    # [C] Complete Geometry Cache Memory (All 256 frames for 8 agents + Blink 192 frames + All 54 Furniture + 30 Pet frames + Shell)
    # Note: Unique geometries cached by sprite cacheKey!
    cache_sprites = all_char_frames + list(v["sprite"] for v in furniture_catalog.values()) + all_pet_frames + bubbles
    cache_res = aggregate_sprites(cache_sprites)
    print(
        f"\n[C] COMPLETE GEOMETRY CACHE MEMORY ({len(cache_sprites)} total cached animation/orientation sprites "
        f"= 256 agent frames + {len(furniture_catalog)} furniture variants + {len(all_pet_frames)} pet frames + 3 bubbles):"
    )
    base_cache = cache_res["naive"]
    for key, label in [
        ("naive", "1. Naive 1-Cube/Pixel Cache"),
        ("rle_1d", "2. 1D RLE Box Cache"),
        ("greedy_2d_box", "3. 2D Greedy Box Cache"),
        ("culled_greedy_surf", "4. Culled + Greedy Surf Cache"),
        ("textured_silhouette", "5. Textured Silhouette Cache"),
    ]:
        r = cache_res[key]
        mb = r["bytes"] / (1024.0 * 1024.0)
        # Also compute quantized Int16 pos + Int8 norm + Uint8 RGBA color = 16 B/vert + 2 B/idx
        q_indices = (r["tris"] // 2) * 6
        q_bytes = r["verts"] * 16 + q_indices * 2
        print(
            f"  {label:<30}: {r['tris']:>10,d} tris | {r['verts']:>10,d} verts | "
            f"Float32={mb:>6.2f} MB | Quantized16={q_bytes/(1024*1024):>5.2f} MB "
            f"(-{pct_reduction(r['bytes'], base_cache['bytes']):.2f}% vs Naive, build={r['ms']:.1f} ms)"
        )

    # Per-individual sprite breakdown for representative items
    print("\n[D] REPRESENTATIVE SINGLE-SPRITE MICRO-BENCHMARK:")
    rep_items = [
        ("Agent 'Suit' Down Walk0 (16x32)", cast[0][1]["down"][0]),
        ("Agent 'Dress' Down Type0 (16x32)", cast[1][1]["down"][3]),
        ("DESK_FRONT (32x32, 2x2 tiles)", furniture_catalog["DESK_FRONT"]["sprite"]),
        ("TABLE_FRONT Meeting (48x64, 3x4)", furniture_catalog["TABLE_FRONT"]["sprite"]),
        ("DOUBLE_BOOKSHELF Memory (32x32)", furniture_catalog["DOUBLE_BOOKSHELF"]["sprite"]),
        ("PC_FRONT_ON_1 (16x32)", furniture_catalog["PC_FRONT_ON_1"]["sprite"]),
        ("SOFA_FRONT (32x24)", furniture_catalog["SOFA_FRONT"]["sprite"]),
        ("LARGE_PLANT (32x48)", furniture_catalog["LARGE_PLANT"]["sprite"]),
        ("WHITEBOARD (32x32)", furniture_catalog["WHITEBOARD"]["sprite"]),
        ("Pet 'Claudio' WalkRight0 (32x32)", pet_map["claudio"][12]),
        ("Bubble Permission (11x13)", bubbles[0]),
    ]
    print(
        f"{'Sprite Asset':<34} | {'OpaquePx':>8} | {'NaiveTri':>8} | {'GreedyBoxTri':>12} | "
        f"{'CulledSurfTri':>13} | {'TexSilTri':>9} | {'Surf Red%':>9}"
    )
    print("-" * 108)
    rep_json = []
    for label, sp in rep_items:
        n = mesh_naive_cubes(sp)
        g = mesh_greedy_2d_boxes(sp)
        c = mesh_culled_greedy_surface(sp)
        t = mesh_textured_silhouette_greedy(sp)
        red_s = pct_reduction(c["tris"], n["tris"])
        print(
            f"{label:<34} | {n['boxes']:>8,d} | {n['tris']:>8,d} | {g['tris']:>12,d} | "
            f"{c['tris']:>13,d} | {t['tris']:>9,d} | {red_s:>8.2f}%"
        )
        rep_json.append({
            "asset": label,
            "opaque_px": n["boxes"],
            "naive_tris": n["tris"],
            "greedy_box_tris": g["tris"],
            "culled_surf_tris": c["tris"],
            "tex_sil_tris": t["tris"],
            "culled_surf_reduction_pct": round(red_s, 2),
        })

    summary_json["office_8_agents_40_furniture"] = {
        "live_props_and_agents": live_scene_res,
        "architectural_shell": {
            "wall_tiles": wall_count,
            "floor_tiles": floor_count,
            "greedy_wall_slabs": greedy_wall_slabs,
            "greedy_floor_slabs": greedy_floor_slabs,
            "naive_tris": naive_shell_tris,
            "greedy_tris": greedy_shell_tris,
            "naive_bytes": naive_shell_bytes,
            "greedy_bytes": greedy_shell_bytes,
        },
        "full_geometry_cache": cache_res,
        "representative_sprites": rep_json,
    }
    out_json = Path(
        "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/"
        "13804d33-b9bc-43a4-8c0d-0847a4088100/scratch/bench_voxel_meshing_results.json"
    )
    out_json.write_text(json.dumps(summary_json, indent=2))
    print(f"\nSaved structured JSON benchmark results to: {out_json}")


if __name__ == "__main__":
    main()
