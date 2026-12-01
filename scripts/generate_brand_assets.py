#!/usr/bin/env python3
"""
Zero-Cost Programmatic Brand Asset & Vietnamese Typography QA Pipeline
Tested on Ubuntu 24.04 Headless Linux VM (Playwright + Google Chrome + Local TTF).
"""

import json
import os
import time
import unicodedata
from pathlib import Path
from playwright.sync_api import sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
BASE_DIR = REPO_ROOT / "departments" / "creative"
TOKENS_PATH = BASE_DIR / "BRAND_DESIGN_TOKENS.json"
OUT_DIR = REPO_ROOT / "campaigns" / "2026-12-mau-chien-dich" / "rendered"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def srgb_channel_to_linear(c: int) -> float:
    v = c / 255.0
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


def relative_luminance(hex_color: str) -> float:
    h = hex_color.lstrip("#")
    r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    return (
        0.2126 * srgb_channel_to_linear(r)
        + 0.7152 * srgb_channel_to_linear(g)
        + 0.0722 * srgb_channel_to_linear(b)
    )


def wcag_contrast(hex1: str, hex2: str) -> float:
    l1, l2 = relative_luminance(hex1), relative_luminance(hex2)
    lighter, darker = max(l1, l2), min(l1, l2)
    return (lighter + 0.05) / (darker + 0.05)


def normalize_vn_text(text: str) -> tuple[str, bool]:
    """Enforce Unicode NFC normalization so decomposed NFD combining marks never break glyph shaping."""
    nfc = unicodedata.normalize("NFC", text)
    return nfc, (nfc != text)


import base64

def build_font_face_css(tokens: dict, embed_base64: bool = True) -> str:
    """
    CRITICAL HEADLESS CHROMIUM LESSON:
    Using `src: url('file:///...')` inside `page.set_content()` fails silently in Chromium
    because `about:blank` blocks `file://` cross-origin font requests!
    Always Base64-inline local `.ttf`/`.woff2` or serve via `file://` HTML / local HTTP.
    """
    family = tokens["typography"]["fontFamily"]["heading"]
    rules = []
    for weight, rel_path in tokens["typography"]["localFontFiles"].items():
        font_path = BASE_DIR / rel_path
        if embed_base64:
            b64 = base64.b64encode(font_path.read_bytes()).decode("ascii")
            src_url = f"data:font/ttf;base64,{b64}"
        else:
            src_url = font_path.as_uri()
        rules.append(
            f"""
            @font-face {{
                font-family: '{family}';
                src: url('{src_url}') format('truetype');
                font-weight: {weight};
                font-style: normal;
                font-display: block;
            }}
            """
        )
    return "\n".join(rules)


def build_css_variables(tokens: dict) -> str:
    c = tokens["color"]
    t = tokens["typography"]
    return f"""
    :root {{
        --brand-primary: {c['brand']['primary']['$value']};
        --brand-accent: {c['brand']['accent']['$value']};
        --brand-secondary: {c['brand']['secondary']['$value']};
        --brand-emerald: {c['brand']['emerald']['$value']};
        --text-primary: {c['text']['onDarkPrimary']['$value']};
        --text-muted: {c['text']['onDarkMuted']['$value']};
        --text-on-accent: {c['text']['onAccent']['$value']};
        --card-border: {c['surface']['cardBorder']['$value']};
        --font-brand: {t['fontFamily']['fallbackChain']};
        --lh-heading: {t['vietnameseRules']['minHeadingLineHeight']};
        --lh-body: {t['vietnameseRules']['minBodyLineHeight']};
    }}
    * {{ box-sizing: border-box; margin: 0; padding: 0; }}
    body {{
        font-family: var(--font-brand);
        background: var(--brand-primary);
        color: var(--text-primary);
        -webkit-font-smoothing: antialiased;
        text-rendering: geometricPrecision;
    }}
    """


def render_and_audit_html(page, html: str, width: int, height: int, out_path: Path, check_brand_font: bool = True) -> dict:
    t0 = time.perf_counter()
    page.set_viewport_size({"width": width, "height": height})
    page.set_content(html, wait_until="networkidle")
    page.evaluate("() => document.fonts.ready")

    audit = page.evaluate(
        """(checkBrandFont) => {
            const loadedFonts = Array.from(document.fonts).map(f => ({
                family: f.family,
                weight: f.weight,
                status: f.status
            }));
            const brandFontReady = checkBrandFont
                ? document.fonts.check("700 48px 'Be Vietnam Pro'")
                : true;

            const overflows = [];
            document.querySelectorAll('[data-audit-box]').forEach((el) => {
                if (el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2) {
                    overflows.push({
                        id: el.getAttribute('data-audit-box'),
                        scrollH: el.scrollHeight,
                        clientH: el.clientHeight,
                        scrollW: el.scrollWidth,
                        clientW: el.clientWidth
                    });
                }
            });
            return { loadedFonts, brandFontReady, overflows };
        }""",
        check_brand_font,
    )
    page.screenshot(path=str(out_path), full_page=False)
    elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
    audit["renderTimeMs"] = elapsed_ms
    audit["fileSizeKb"] = round(out_path.stat().st_size / 1024, 1)
    return audit


def main():
    tokens = json.loads(TOKENS_PATH.read_text(encoding="utf-8"))

    # Pre-flight deterministic WCAG contrast gate
    bg_hex = tokens["color"]["brand"]["primary"]["$value"]
    fg_hex = tokens["color"]["text"]["onDarkPrimary"]["$value"]
    accent_hex = tokens["color"]["brand"]["accent"]["$value"]
    contrast_primary = wcag_contrast(bg_hex, fg_hex)
    contrast_accent = wcag_contrast(bg_hex, accent_hex)
    assert contrast_primary >= 4.5, f"Contrast fail: {contrast_primary:.2f}"

    # Test NFD -> NFC automatic sanitization
    nfd_sample = unicodedata.normalize(
        "NFD",
        "Hệ Thống Thiết Kế Tự Động — Chặn Đứng Lỗi Phông Tiếng Việt: Ệ Ữ Ắ Đ Ư Ơ",
    )
    nfc_sample, was_repaired = normalize_vn_text(nfd_sample)

    font_css = build_font_face_css(tokens)
    var_css = build_css_variables(tokens)
    logo_svg = tokens["logo"]["svgMarkup"]
    brand_name = tokens["meta"]["brandName"]

    # 1. Diagnostic Comparison Graphic (1200x800): Broken Fallback & Clipping vs Locked Token Pipeline
    bold_b64 = base64.b64encode((BASE_DIR / tokens["typography"]["localFontFiles"]["800"]).read_bytes()).decode("ascii")
    bold_uri = f"data:font/ttf;base64,{bold_b64}"
    diagnostic_html = f"""<!DOCTYPE html>
    <html lang="vi">
    <head>
    <meta charset="utf-8"/>
    <style>
        {font_css}
        /* Simulate a common Western/Latin-only display font subset (ASCII only!) */
        @font-face {{
            font-family: 'BrokenLatinOnlyFont';
            src: url('{bold_uri}') format('truetype');
            font-weight: 800;
            unicode-range: U+0000-007F;
        }}
        {var_css}
        .canvas {{
            width: 1200px; height: 800px; padding: 48px;
            display: grid; grid-template-columns: 1fr 1fr; gap: 36px;
            background: #0B1221;
        }}
        .panel {{
            border-radius: 24px; padding: 36px; display: flex; flex-direction: column; justify-content: space-between;
        }}
        .panel-bad {{
            background: #1A1118; border: 2px solid #EF4444;
        }}
        .panel-good {{
            background: #0F1D2E; border: 2px solid #10B981;
        }}
        .badge {{
            display: inline-block; padding: 8px 16px; border-radius: 999px;
            font-size: 15px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase;
            width: fit-content;
        }}
        .badge-bad {{ background: rgba(239,68,68,0.18); color: #FCA5A5; border: 1px solid #EF4444; }}
        .badge-good {{ background: rgba(16,185,129,0.18); color: #6EE7B7; border: 1px solid #10B981; }}
        /* Broken style: Latin-only subset falls back to thin system serif/sans on Vietnamese glyphs + tight leading clips stacked accents */
        .headline-bad {{
            font-family: 'BrokenLatinOnlyFont', 'Liberation Serif', serif;
            font-size: 44px;
            line-height: 0.94;
            overflow: hidden;
            padding-top: 0px;
            color: #F8FAFC;
            background: rgba(239,68,68,0.08);
            border: 1px dashed rgba(239,68,68,0.5);
            margin: 20px 0;
        }}
        /* Fixed style: Full Vietnamese Be Vietnam Pro + NFC + safe line-height 1.28 */
        .headline-good {{
            font-family: 'Be Vietnam Pro', sans-serif;
            font-weight: 800;
            font-size: 44px;
            line-height: 1.28;
            color: #F8FAFC;
            margin: 20px 0;
        }}
        .specimen {{
            padding: 18px 20px; border-radius: 16px; background: rgba(255,255,255,0.04);
            font-size: 28px; letter-spacing: 0.06em;
        }}
        .specimen-bad {{ font-family: 'BrokenLatinOnlyFont', 'Liberation Serif', serif; color: #FCA5A5; }}
        .specimen-good {{ font-family: 'Be Vietnam Pro', sans-serif; font-weight: 700; color: #6EE7B7; }}
        .notes {{ font-size: 16px; line-height: 1.55; color: #CBD5E1; list-style: none; }}
        .notes li {{ margin-bottom: 10px; }}
    </style>
    </head>
    <body>
        <div class="canvas">
            <div class="panel panel-bad">
                <div>
                    <span class="badge badge-bad">❌ Pipeline Lỗi (Linux Mặc Định / Subset Latin)</span>
                    <div class="headline-bad">
                        ỨNG DỤNG THIẾT KẾ TỰ ĐỘNG CHO ĐỘI NGŨ VIỆT
                    </div>
                    <div class="specimen specimen-bad">
                        Chữ nhảy cóc: TỰ ĐỘNG HÓA — Ệ Ữ Ắ Đ Ư Ơ Ẫ
                    </div>
                </div>
                <ul class="notes">
                    <li>• <b>Lỗi Fallback ("Chữ nhảy cóc"):</b> Chữ cái ASCII nhận font đậm, nhưng ký tự <b>Ự, Ế, Đ, Ữ, Ắ</b> bị rơi về <code>Liberation Serif</code> mảnh khảnh trên Linux server.</li>
                    <li>• <b>Cắt dấu tầng (Clipped Diacritics):</b> <code>line-height: 0.94</code> + <code>overflow: hidden</code> chém mất dấu mũ/móc phía trên và dấu nặng phía dưới.</li>
                    <li>• <b>Rủi ro NFD:</b> Chuỗi copy từ macOS/Docs tách rời dấu tổ hợp làm xô lệch kerning.</li>
                </ul>
            </div>
            <div class="panel panel-good">
                <div>
                    <span class="badge badge-good">✅ Pipeline Chuẩn Hóa (BRAND_DESIGN_TOKENS.json)</span>
                    <div class="headline-good" data-audit-box="good-headline">
                        ỨNG DỤNG THIẾT KẾ TỰ ĐỘNG CHO ĐỘI NGŨ VIỆT
                    </div>
                    <div class="specimen specimen-good">
                        Đồng nhất 100%: TỰ ĐỘNG HÓA — Ệ Ữ Ắ Đ Ư Ơ Ẫ
                    </div>
                </div>
                <ul class="notes">
                    <li>• <b>Nhúng cứng <code>@font-face</code> nội bộ:</b> Nạp trực tiếp <code>BeVietnamPro-*.ttf</code> + khóa chờ <code>document.fonts.ready</code> trước khi chụp.</li>
                    <li>• <b>Khoảng thở dấu tiếng Việt:</b> Khóa <code>line-height >= 1.26</code> cho tiêu đề và cấm <code>overflow: hidden</code> cắt khung chữ.</li>
                    <li>• <b>Tiền xử lý <code>NFC</code>:</b> Tự động gộp mã Unicode tổ hợp (<code>len {len(nfd_sample)} → {len(nfc_sample)}</code> ký tự).</li>
                </ul>
            </div>
        </div>
    </body>
    </html>"""

    # 2. Instagram / Facebook Carousel Cover (1080x1350, 4:5)
    carousel_fmt = tokens["formats"]["ig_carousel_4_5"]
    sz_c = carousel_fmt["safeZone"]
    carousel_html = f"""<!DOCTYPE html>
    <html lang="vi">
    <head>
    <meta charset="utf-8"/>
    <style>
        {font_css}
        {var_css}
        .artboard {{
            width: 1080px; height: 1350px;
            padding: {sz_c['top']}px {sz_c['right']}px {sz_c['bottom']}px {sz_c['left']}px;
            background:
                radial-gradient(circle at 88% 14%, rgba(255, 90, 31, 0.24), transparent 42%),
                radial-gradient(circle at 12% 88%, rgba(16, 185, 129, 0.16), transparent 40%),
                var(--brand-primary);
            display: flex; flex-direction: column; justify-content: space-between;
            position: relative;
        }}
        .header {{ display: flex; align-items: center; justify-content: space-between; }}
        .brand {{ display: flex; align-items: center; gap: 16px; font-weight: 800; font-size: 28px; letter-spacing: -0.01em; }}
        .slide-pill {{
            padding: 10px 22px; border-radius: 999px; background: var(--brand-secondary);
            border: 1px solid var(--card-border); font-weight: 600; font-size: 20px; color: var(--text-muted);
        }}
        .kicker {{
            display: inline-block; padding: 10px 20px; border-radius: 12px;
            background: rgba(255, 90, 31, 0.15); border: 1px solid rgba(255, 90, 31, 0.45);
            color: #FF8A5C; font-weight: 700; font-size: 22px; margin-bottom: 28px;
        }}
        h1 {{
            font-size: 68px; font-weight: 800; line-height: 1.28; letter-spacing: -0.02em;
            margin-bottom: 32px; color: var(--text-primary);
        }}
        .accent {{ color: var(--brand-accent); }}
        .subtitle {{
            font-size: 30px; font-weight: 400; line-height: 1.55; color: var(--text-muted);
            max-width: 880px;
        }}
        .metrics-grid {{
            display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; margin: 40px 0;
        }}
        .metric-card {{
            background: rgba(30, 41, 59, 0.78); border: 1px solid var(--card-border);
            border-radius: 24px; padding: 28px;
        }}
        .metric-val {{ font-size: 46px; font-weight: 800; color: var(--brand-emerald); margin-bottom: 8px; }}
        .metric-lbl {{ font-size: 20px; line-height: 1.45; color: var(--text-primary); font-weight: 600; }}
        .footer {{
            display: flex; align-items: center; justify-content: space-between;
            padding-top: 28px; border-top: 1px solid var(--card-border);
        }}
        .cta {{
            background: var(--brand-accent); color: var(--text-on-accent);
            padding: 18px 34px; border-radius: 999px; font-size: 24px; font-weight: 700;
        }}
        .url {{ font-size: 22px; color: var(--text-muted); font-weight: 600; }}
    </style>
    </head>
    <body>
        <div class="artboard" data-audit-box="carousel-artboard">
            <div class="header">
                <div class="brand">{logo_svg}<span>{brand_name}</span></div>
                <div class="slide-pill">Cẩm Nang AI 2026 • 01/07</div>
            </div>

            <div data-audit-box="carousel-main">
                <div class="kicker">KIẾN TRÚC MEDIA STUDIO TỰ HÀNH</div>
                <h1>Làm Sao Để AI Thiết Kế <span class="accent">100 Ấn Phẩm/Tuần</span> Mà Không Lệch Phông Tiếng Việt?</h1>
                <p class="subtitle">
                    Tách bạch hoàn toàn tầng sinh nền AI (Clean Plate) và tầng đóng chữ bằng mã nguồn tất định (Programmatic Tokens) giúp khóa chặt nhận diện thương hiệu.
                </p>

                <div class="metrics-grid">
                    <div class="metric-card">
                        <div class="metric-val">0đ</div>
                        <div class="metric-lbl">Chi phí xuất ảnh tĩnh qua Playwright / Takumi</div>
                    </div>
                    <div class="metric-card">
                        <div class="metric-val">100%</div>
                        <div class="metric-lbl">Chuẩn dấu tiếng Việt (Ệ, Ữ, Ắ, Đ, Ư, Ơ)</div>
                    </div>
                    <div class="metric-card">
                        <div class="metric-val">&lt; 0.4s</div>
                        <div class="metric-lbl">Tốc độ kết xuất mỗi slide chuẩn Retina</div>
                    </div>
                </div>
            </div>

            <div class="footer">
                <div class="url">vietflow.vn/playbooks</div>
                <div class="cta">Vuốt xem quy trình 5 bước →</div>
            </div>
        </div>
    </body>
    </html>"""

    # 3. Social Square Post (1080x1080, 1:1)
    sq_fmt = tokens["formats"]["social_square_1_1"]
    sz_s = sq_fmt["safeZone"]
    square_html = f"""<!DOCTYPE html>
    <html lang="vi">
    <head>
    <meta charset="utf-8"/>
    <style>
        {font_css}
        {var_css}
        .artboard {{
            width: 1080px; height: 1080px;
            padding: {sz_s['top']}px {sz_s['right']}px {sz_s['bottom']}px {sz_s['left']}px;
            background: linear-gradient(155deg, #0B1221 0%, #13203B 100%);
            display: flex; flex-direction: column; justify-content: space-between;
        }}
        .top {{ display: flex; justify-content: space-between; align-items: center; }}
        .brand {{ display: flex; align-items: center; gap: 14px; font-size: 26px; font-weight: 800; }}
        .tag {{ color: #6EE7B7; background: rgba(16,185,129,0.14); border: 1px solid #10B981; padding: 8px 18px; border-radius: 999px; font-weight: 700; font-size: 18px; }}
        .quote-box {{
            background: rgba(15, 23, 42, 0.72); border-left: 8px solid var(--brand-accent);
            border-radius: 0 28px 28px 0; padding: 48px;
            box-shadow: 0 24px 48px rgba(0,0,0,0.35);
        }}
        h2 {{ font-size: 54px; font-weight: 800; line-height: 1.3; margin-bottom: 24px; }}
        p {{ font-size: 27px; line-height: 1.55; color: var(--text-muted); }}
        .bottom {{ display: flex; justify-content: space-between; align-items: center; font-size: 21px; color: var(--text-muted); font-weight: 600; }}
    </style>
    </head>
    <body>
        <div class="artboard" data-audit-box="square-artboard">
            <div class="top">
                <div class="brand">{logo_svg}<span>{brand_name}</span></div>
                <span class="tag">QUY TẮC VÀNG SỐ #1</span>
            </div>
            <div class="quote-box" data-audit-box="square-quote">
                <h2>Đừng bao giờ bắt mô hình Diffusion tự vẽ chữ tiếng Việt dài lên ảnh quảng cáo.</h2>
                <p>Hãy dùng Flux / Nano Banana / Recraft tạo ảnh nền sạch (Clean Plate), sau đó để Claude Code đóng tiêu đề, giá bán và logo từ <code>BRAND_DESIGN_TOKENS.json</code>.</p>
            </div>
            <div class="bottom">
                <span>Bộ phận Thiết Kế &amp; Media Tự Hành</span>
                <span style="color: var(--brand-accent);">Chuẩn tương phản WCAG {contrast_primary:.1f}:1 ✓</span>
            </div>
        </div>
    </body>
    </html>"""

    # 4. Open Graph Blog Banner (1200x630)
    og_fmt = tokens["formats"]["og_banner_1200_630"]
    sz_o = og_fmt["safeZone"]
    og_html = f"""<!DOCTYPE html>
    <html lang="vi">
    <head>
    <meta charset="utf-8"/>
    <style>
        {font_css}
        {var_css}
        .artboard {{
            width: 1200px; height: 630px;
            padding: {sz_o['top']}px {sz_o['right']}px {sz_o['bottom']}px {sz_o['left']}px;
            background:
                radial-gradient(circle at 92% 50%, rgba(255, 90, 31, 0.28), transparent 48%),
                var(--brand-primary);
            display: grid; grid-template-columns: 1.25fr 0.95fr; gap: 36px; align-items: center;
            border-bottom: 10px solid var(--brand-accent);
        }}
        .left {{ display: flex; flex-direction: column; gap: 22px; }}
        .brand {{ display: flex; align-items: center; gap: 14px; font-size: 24px; font-weight: 800; }}
        h1 {{ font-size: 44px; font-weight: 800; line-height: 1.28; }}
        .meta {{ font-size: 20px; color: var(--text-muted); font-weight: 600; }}
        .right-card {{
            background: var(--brand-secondary); border: 1px solid var(--card-border);
            border-radius: 24px; padding: 26px; display: flex; flex-direction: column; gap: 14px;
        }}
        .pill-row {{ display: flex; align-items: center; justify-content: space-between; gap: 12px; white-space: nowrap; padding: 12px 16px; border-radius: 14px; background: rgba(11,18,33,0.7); font-size: 17px; font-weight: 700; }}
        .ok {{ color: var(--brand-emerald); }}
    </style>
    </head>
    <body>
        <div class="artboard" data-audit-box="og-artboard">
            <div class="left" data-audit-box="og-left">
                <div class="brand">{logo_svg}<span>{brand_name} Engineering</span></div>
                <h1>Xây Dựng Phòng Thiết Kế &amp; Video Ngắn Tự Động Trên Claude 20x</h1>
                <div class="meta">Playwright • Takumi (Rust) • Remotion • VieNeu-TTS 48kHz</div>
            </div>
            <div class="right-card">
                <div class="pill-row"><span>Màu thương hiệu</span><span class="ok">#0B1221 / #FF5A1F ✓</span></div>
                <div class="pill-row"><span>Font tiếng Việt</span><span class="ok">Be Vietnam Pro ✓</span></div>
                <div class="pill-row"><span>Chuẩn mã hóa</span><span class="ok">Unicode NFC ✓</span></div>
                <div class="pill-row"><span>Kiểm định tràn lề</span><span class="ok">0 Overflow ✓</span></div>
            </div>
        </div>
    </body>
    </html>"""

    report = {
        "wcagPrimaryContrast": round(contrast_primary, 2),
        "wcagAccentContrast": round(contrast_accent, 2),
        "nfdToNfcRepairVerified": was_repaired,
        "nfdLength": len(nfd_sample),
        "nfcLength": len(nfc_sample),
        "renders": {},
    }

    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path="/usr/bin/google-chrome",
            headless=True,
            args=["--no-sandbox", "--disable-gpu", "--font-render-hinting=none"],
        )
        context = browser.new_context(device_scale_factor=1)
        page = context.new_page()

        jobs = [
            ("diagnostic_vietnamese_pitfalls", diagnostic_html, 1200, 800, OUT_DIR / "diagnostic_vietnamese_pitfalls.png"),
            ("ig_carousel_1080x1350", carousel_html, 1080, 1350, OUT_DIR / "carousel_slide_01_1080x1350.png"),
            ("social_square_1080x1080", square_html, 1080, 1080, OUT_DIR / "social_square_1080x1080.png"),
            ("og_banner_1200x630", og_html, 1200, 630, OUT_DIR / "blog_og_banner_1200x630.png"),
        ]

        for name, html, w, h, out_file in jobs:
            audit = render_and_audit_html(page, html, w, h, out_file)
            assert audit["brandFontReady"], f"Brand font failed to load in {name}"
            assert len(audit["overflows"]) == 0, f"Layout overflow detected in {name}: {audit['overflows']}"
            report["renders"][name] = audit

        browser.close()

    report_path = OUT_DIR / "qa_audit_report.json"
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
