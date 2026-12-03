import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(__dirname, '../src');

describe('Portal v2 CSS isolation vs 2D Pixel canvas', () => {
  it('keeps :root pixel defaults while allowing dynamic --spacing override in .vn-v2-portal', () => {
    const indexCss = fs.readFileSync(path.join(srcDir, 'index.css'), 'utf8');
    // :root must preserve 1px spacing and pixel font face so existing pixel-office stays intact
    expect(indexCss).toContain("font-family: 'FS Pixel Sans'");
    expect(indexCss).toContain('--spacing: 1px;');
    expect(indexCss).toContain('@custom-variant dark');

    // @theme inline must NOT contain `--spacing: 1px;` (which would inline 1px into p-4/gap-4)
    const themeInlineBlocks = [...indexCss.matchAll(/@theme\s+inline\s*\{([\s\S]*?)\}/g)].map(
      (m) => m[1],
    );
    for (const block of themeInlineBlocks) {
      expect(block).not.toContain('--spacing: 1px');
    }

    const portalCssPath = path.join(srcDir, 'portal-v2/styles/portal-v2.css');
    expect(fs.existsSync(portalCssPath)).toBe(true);
    const portalCss = fs.readFileSync(portalCssPath, 'utf8');
    expect(portalCss).toContain('.vn-v2-portal');
    expect(portalCss).toContain("html[data-vn-v2='true']");
    expect(portalCss).toContain('font-size: 16px');
    expect(portalCss).toContain('--spacing: 0.25rem');
    expect(portalCss).toContain('--text-xs: 0.8125rem');
    expect(portalCss).toContain('line-height: 1.58');
    expect(portalCss).toContain('.pixel-2d-stage');
    expect(portalCss).toContain("'FS Pixel Sans'");
  });
});
