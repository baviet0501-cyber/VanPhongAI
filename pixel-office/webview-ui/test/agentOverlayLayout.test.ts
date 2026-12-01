import { describe, expect, it } from 'vitest';

import {
  compute3DLabelDepthScale,
  computeCompact2DMaxWidthPx,
  formatCompactAgentName,
  getCozy3DLabelTheme,
  getTrustBadgeStyle,
  shouldExpandAgentCard,
} from '../src/office/components/agentOverlayLayout.js';

describe('agentOverlayLayout', () => {
  it('formats all 9 canonical VN staff labels cleanly for compact nameplates', () => {
    expect(formatCompactAgentName('01. Trợ Lý Điều Hành', true)).toBe('01·Trợ Lý');
    expect(formatCompactAgentName('02. Nghiên Cứu', false)).toBe('02·Nghiên Cứu');
    expect(formatCompactAgentName('03. Content & Đa Kênh', false)).toBe('03·Content');
    expect(formatCompactAgentName('04. Thiết Kế & Media', false)).toBe('04·Thiết Kế');
    expect(formatCompactAgentName('05. Quảng Cáo', false)).toBe('05·Quảng Cáo');
    expect(formatCompactAgentName('06. SP & Copywriter', false)).toBe('06·Copywriter');
    expect(formatCompactAgentName('07. Chốt Sale', false)).toBe('07·Chốt Sale');
    expect(formatCompactAgentName('08. Kế Toán & ROI', false)).toBe('08·Kế Toán');
    expect(formatCompactAgentName('09. Kỹ Thuật (Tech)', false)).toBe('09·Kỹ Thuật');
    expect(formatCompactAgentName(undefined, true)).toBe('LEAD');
    expect(formatCompactAgentName('A Very Long Custom Agent Title', false)).toMatch(/…$/);
  });

  it('keeps idle agents compact and expands only on interaction or active status', () => {
    const idleBase = {
      isSelected: false,
      isHovered: false,
      isActive: false,
      hasActiveTools: false,
      hasPermission: false,
      waitingAwaitingInput: false,
      isSubagent: false,
    };

    expect(shouldExpandAgentCard(idleBase)).toBe(false);
    expect(shouldExpandAgentCard({ ...idleBase, isHovered: true })).toBe(true);
    expect(shouldExpandAgentCard({ ...idleBase, isSelected: true })).toBe(true);
    expect(shouldExpandAgentCard({ ...idleBase, isActive: true, hasActiveTools: true })).toBe(true);
    expect(shouldExpandAgentCard({ ...idleBase, hasPermission: true })).toBe(true);
    expect(shouldExpandAgentCard({ ...idleBase, waitingAwaitingInput: true })).toBe(true);
    expect(shouldExpandAgentCard({ ...idleBase, isSubagent: true })).toBe(true);
  });

  it('caps 2D compact nameplate width below 3-tile desk spacing so neighbors never overlap', () => {
    for (const tilePx of [28, 32, 40, 48, 64]) {
      const maxW = computeCompact2DMaxWidthPx(tilePx);
      expect(maxW).toBeLessThan(tilePx * 3);
      expect(maxW).toBeGreaterThanOrEqual(76);
      expect(maxW).toBeLessThanOrEqual(138);
    }
  });

  it('computes bounded 3D depth scaling and mood-appropriate Cozy Soft Clay palettes', () => {
    expect(compute3DLabelDepthScale(14)).toBeGreaterThan(compute3DLabelDepthScale(32));
    expect(compute3DLabelDepthScale(5)).toBeLessThanOrEqual(1.04);
    expect(compute3DLabelDepthScale(80)).toBeGreaterThanOrEqual(0.78);

    const sunny = getCozy3DLabelTheme('sunny_afternoon');
    const sunset = getCozy3DLabelTheme('golden_sunset');
    const night = getCozy3DLabelTheme('night_shift');
    expect(sunny.isLight).toBe(true);
    expect(sunset.isLight).toBe(false);
    expect(night.isLight).toBe(false);

    // Ensure Lv.3 badge switches to high-contrast amber on light cream pill
    expect(getTrustBadgeStyle(3, true).color).not.toBe(getTrustBadgeStyle(3, false).color);
  });
});
