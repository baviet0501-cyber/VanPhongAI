import fs from "node:fs/promises";
import path from "node:path";
import type { BrandContext } from "../schemas/brand-context.schema.js";

export type AntiPptViolationCode =
  | "PPT_SECTION_FADE_DECK"
  | "TEXT_HIERARCHY_OVERLOAD"
  | "MISSING_CONTINUOUS_CAMERA_RIG";

export interface MotionHtmlLintResult {
  passed: boolean;
  violations: AntiPptViolationCode[];
}

/**
 * Distilled from bangtutorial/bang-motion v1.19:
 * Mechanically checks HTML code to reject "PowerPoint fade slide-decks" masquerading as motion videos.
 */
export function lintMotionHtmlAntiPpt(html: string): MotionHtmlLintResult {
  const violations: AntiPptViolationCode[] = [];

  // Law 1: >= 3 <section> or class="slide" faded via opacity/autoAlpha = Slide Deck!
  const sectionCount = (html.match(/<section\b/gi) ?? []).length;
  const usesOpacityFade = /\b(?:opacity\s*:\s*0|autoAlpha)\b/i.test(html);
  if (sectionCount >= 3 && usesOpacityFade) {
    violations.push("PPT_SECTION_FADE_DECK");
  }

  // Law 2: Max 2 text hierarchy levels per beat (e.g., h1 + h2 + p inside one beat = PPT overload)
  const beatBlocks = html.split(/class=["'][^"']*beat-node[^"']*["']/i).slice(1);
  const blocksToInspect =
    beatBlocks.length > 0 ? beatBlocks : html.split(/<section\b/gi).slice(1);
  for (const blk of blocksToInspect) {
    const hasH1 = /<h1\b/i.test(blk);
    const hasH2 = /<h2\b/i.test(blk);
    const hasP = /<p\b/i.test(blk);
    if (hasH1 && hasH2 && hasP) {
      violations.push("TEXT_HIERARCHY_OVERLOAD");
      break;
    }
  }

  // Law 3: Must move through a continuous camera stage (data-camera-rig or translate3d)
  if (!/data-camera-rig=|translate3d\(/i.test(html)) {
    violations.push("MISSING_CONTINUOUS_CAMERA_RIG");
  }

  return {
    passed: violations.length === 0,
    violations
  };
}

function escapeHtmlText(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Generates a self-contained, zero-install 9:16 playable HTML Motion Promo derived directly
 * from the active brand's SSOT palette, SKU pricing, and USP (includes ?debug=1 scrub bar).
 */
export async function generateBrandMotionPromoHtml(
  brandRoot: string,
  brandContext: BrandContext
): Promise<{ filePath: string; html: string }> {
  const primaryHex = brandContext.voiceAndVisuals.hexColors.primary;
  const accentHex = brandContext.voiceAndVisuals.hexColors.accent;
  const mainProduct = brandContext.products[0]!;
  const priceText = `${mainProduct.sellingPriceVnd.toLocaleString("vi-VN")}Đ`;

  const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtmlText(brandContext.brandName)} — 9:16 Motion Promo</title>
  <style>
    :root {
      --primary: ${primaryHex};
      --accent: ${accentHex};
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%; height: 100%; overflow: hidden;
      background: #070b14; color: #f8fafc;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      display: flex; align-items: center; justify-content: center;
    }
    .viewport-9x16 {
      position: relative;
      width: min(100vw, 56.25vh);
      height: min(100vh, 177.78vw);
      background: radial-gradient(circle at 30% 20%, rgba(255,255,255,0.08), #070b14 72%);
      overflow: hidden;
      border-radius: 18px;
      box-shadow: 0 20px 60px rgba(0,0,0,0.6);
    }
    /* Continuous Moving World & Persistent Guiding Brand Orb */
    .continuous-world {
      position: absolute;
      width: 300%; height: 100%;
      display: flex;
      will-change: transform;
    }
    .persistent-orb {
      position: absolute;
      width: 180px; height: 180px;
      border-radius: 50%;
      background: radial-gradient(circle, var(--primary), transparent 70%);
      filter: blur(18px);
      opacity: 0.78;
      pointer-events: none;
      will-change: transform;
    }
    .beat-node {
      width: 33.3333%; height: 100%;
      padding: 150px 120px 320px 28px; /* 9:16 TikTok/Reels Safe-Zone */
      display: flex; flex-direction: column; justify-content: center; gap: 16px;
    }
    .world-pill {
      display: inline-block; align-self: flex-start;
      padding: 6px 14px; border-radius: 99px;
      background: var(--primary); color: #fff;
      font-size: 13px; font-weight: 800; letter-spacing: 0.06em;
    }
    .kinetic-claim {
      font-size: clamp(26px, 4.4vh, 42px);
      font-weight: 900; line-height: 1.12;
      letter-spacing: -0.02em;
    }
    .sku-card {
      margin-top: 10px; padding: 16px;
      border-radius: 16px;
      background: rgba(255,255,255,0.08);
      border: 1px solid rgba(255,255,255,0.18);
      backdrop-filter: blur(12px);
    }
    /* ?debug=1 Timeline Scrubber */
    .debug-bar {
      position: absolute; left: 12px; right: 12px; bottom: 14px;
      padding: 8px 12px; border-radius: 10px;
      background: rgba(15,23,42,0.88); border: 1px solid rgba(255,255,255,0.2);
      display: none; align-items: center; gap: 8px; font-size: 11px;
    }
    .debug-bar.visible { display: flex; }
    .debug-bar input { flex: 1; }
  </style>
</head>
<body>
  <div class="viewport-9x16">
    <div id="orb" class="persistent-orb"></div>
    <div id="world" class="continuous-world" data-camera-rig="continuous-world">
      <div class="beat-node">
        <span class="world-pill">${escapeHtmlText(brandContext.brandName.toUpperCase())}</span>
        <h1 class="kinetic-claim">${escapeHtmlText(brandContext.uspStatement.slice(0, 88))}</h1>
      </div>
      <div class="beat-node">
        <span class="world-pill">${escapeHtmlText(mainProduct.sku)}</span>
        <h1 class="kinetic-claim">${escapeHtmlText(mainProduct.name)} · ${escapeHtmlText(priceText)}</h1>
      </div>
      <div class="beat-node">
        <span class="world-pill">ƯU ĐÃI MINH BẠCH SSOT</span>
        <div class="sku-card">
          <h1 class="kinetic-claim" style="font-size:28px">Nhắn tin nhận tư vấn ngay hôm nay</h1>
        </div>
      </div>
    </div>

    <div id="debug-panel" class="debug-bar">
      <span id="time-readout">0.0s</span>
      <input id="scrubber" type="range" min="0" max="9000" value="0" />
    </div>
  </div>

  <script>
    const DURATION_MS = 9000;
    const world = document.getElementById('world');
    const orb = document.getElementById('orb');
    const debugPanel = document.getElementById('debug-panel');
    const scrubber = document.getElementById('scrubber');
    const readout = document.getElementById('time-readout');

    if (window.location.search.includes('?debug=1') || window.location.search.includes('&debug=1')) {
      debugPanel.classList.add('visible');
    }

    let paused = window.location.search.includes('clean=1');
    let startTs = performance.now();
    let currentMs = 0;

    function easeInOutCubic(x) {
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    }

    function renderAt(ms) {
      const p = (ms % DURATION_MS) / DURATION_MS;
      let camX = 0;
      if (p < 0.33) {
        const local = Math.max(0, (p - 0.24) / 0.09);
        camX = -33.3333 * easeInOutCubic(local);
      } else if (p < 0.66) {
        const local = Math.max(0, (p - 0.57) / 0.09);
        camX = -33.3333 - 33.3333 * easeInOutCubic(local);
      } else {
        const local = Math.max(0, (p - 0.91) / 0.09);
        camX = -66.6666 + 66.6666 * easeInOutCubic(local);
      }
      world.style.transform = 'translate3d(' + camX.toFixed(3) + '%, 0, 0)';

      const orbX = 40 + Math.sin(p * Math.PI * 2) * 95;
      const orbY = 180 + Math.cos(p * Math.PI * 4) * 110;
      orb.style.transform = 'translate3d(' + orbX.toFixed(1) + 'px, ' + orbY.toFixed(1) + 'px, 0)';

      scrubber.value = String(Math.floor(ms % DURATION_MS));
      readout.textContent = ((ms % DURATION_MS) / 1000).toFixed(1) + 's';
    }

    scrubber.addEventListener('input', (e) => {
      paused = true;
      currentMs = Number(e.target.value);
      renderAt(currentMs);
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space') paused = !paused;
      if (e.key === 'r' || e.key === 'R') { startTs = performance.now(); currentMs = 0; paused = false; }
    });

    function tick(now) {
      if (!paused) {
        currentMs = now - startTs;
        renderAt(currentMs);
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  </script>
</body>
</html>
`;

  const check = lintMotionHtmlAntiPpt(html);
  if (!check.passed) {
    throw new Error(`Generated motion HTML failed Anti-PPT lint: ${check.violations.join(", ")}`);
  }

  const outDir = path.join(brandRoot, "dist", "motion-promos");
  await fs.mkdir(outDir, { recursive: true });
  const filePath = path.join(outDir, "promo-motion-9x16.html");
  await fs.writeFile(filePath, html, "utf8");

  return { filePath, html };
}
