import type { DioramaMoodId } from '../../constants.js';
import { VN_BADGE_COLORS } from '../../constants.js';

export interface Cozy3DLabelTheme {
  pillBg: string;
  cardBg: string;
  border: string;
  selectedBorder: string;
  shadow: string;
  caretColor: string;
  primaryText: string;
  secondaryText: string;
  mutedText: string;
  leadText: string;
  roleText: string;
  idleDot: string;
  barTrackBg: string;
  isLight: boolean;
}

/**
 * Formats verbose VN role labels (e.g. "03. Content & Đa Kênh", "01. Trợ Lý Điều Hành · LEAD")
 * into a concise nameplate string ("03 · Content", "01 · Trợ Lý") that fits cleanly inside a
 * single desk width without overlapping neighboring workstations.
 */
export function formatCompactAgentName(
  agentName: string | undefined,
  isTeamLead: boolean,
): string | null {
  const raw = agentName?.trim();
  if (!raw) {
    return isTeamLead ? 'LEAD' : null;
  }

  // Strip trailing "· LEAD" if caller passed an already-decorated label
  const stripped = raw.replace(/\s*[·-]\s*LEAD$/i, '').trim();

  // Match canonical numbered VN staff labels: "03. Content & Đa Kênh"
  const numMatch = /^(\d{2})\.\s*(.+)$/.exec(stripped);
  if (numMatch) {
    const code = numMatch[1]!;
    let role = numMatch[2]!.trim();
    // Remove parenthetical suffixes like "(Tech)"
    role = role.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    // Keep the most recognizable part around "&"
    if (role.includes('&')) {
      const parts = role
        .split('&')
        .map((p) => p.trim())
        .filter(Boolean);
      const first = parts[0] ?? role;
      const second = parts[1];
      // Prefer meaningful full word when the first part is a 2-letter abbreviation like "SP"
      role = first.length <= 3 && second ? second : first;
    }
    // Trim 4+ word executive titles like "Trợ Lý Điều Hành" -> "Trợ Lý"
    const words = role.split(/\s+/);
    if (words.length >= 4) {
      role = words.slice(0, 2).join(' ');
    }
    return `${code}·${role}`;
  }

  // Non-numbered custom agent names: keep concise
  if (stripped.length > 14) {
    return `${stripped.slice(0, 13).trimEnd()}…`;
  }
  return stripped;
}

/**
 * Determines whether an agent's overlay should expand into a rich detail card
 * (instead of staying as a compact single-line pill/nameplate).
 */
export function shouldExpandAgentCard(params: {
  isSelected: boolean;
  isHovered: boolean;
  isActive: boolean;
  hasActiveTools: boolean;
  hasPermission: boolean;
  waitingAwaitingInput: boolean;
  isSubagent: boolean;
}): boolean {
  return (
    params.isSelected ||
    params.isHovered ||
    params.hasPermission ||
    params.waitingAwaitingInput ||
    (params.isActive && params.hasActiveTools) ||
    params.isSubagent
  );
}

/**
 * Caps compact 2D Pixel nameplate width to ~2.7 tiles on screen so neighboring desks
 * spaced 3 tiles apart (e.g. staff 06–07, 08–09) always maintain a visible gap.
 */
export function computeCompact2DMaxWidthPx(tileScreenPx: number): number {
  const safeTilePx = Number.isFinite(tileScreenPx) && tileScreenPx > 0 ? tileScreenPx : 32;
  return Math.max(76, Math.min(138, Math.floor(safeTilePx * 2.85)));
}

/**
 * Smooth perspective scale for 3D Diorama pills so distant characters don't wear
 * oversized billboards while close-up characters remain crisp and legible.
 */
export function compute3DLabelDepthScale(cameraDistanceTiles: number): number {
  if (!Number.isFinite(cameraDistanceTiles) || cameraDistanceTiles <= 0) return 1;
  const raw = 22 / Math.max(10, cameraDistanceTiles);
  return Math.max(0.78, Math.min(1.04, Math.round(raw * 100) / 100));
}

/**
 * Contrast-tuned Trust Lv pill colors for both light frosted clay (Chiều Nắng)
 * and dark glass / pixel surfaces.
 */
export function getTrustBadgeStyle(
  level: number,
  isLightSurface: boolean,
): { color: string; bg: string; border: string } {
  if (isLightSurface) {
    if (level <= 1) {
      return { color: '#475569', bg: 'rgba(100, 116, 139, 0.14)', border: 'rgba(100, 116, 139, 0.34)' };
    }
    if (level === 2) {
      return { color: '#1d4ed8', bg: 'rgba(59, 130, 246, 0.13)', border: 'rgba(59, 130, 246, 0.32)' };
    }
    if (level === 3) {
      return { color: '#b45309', bg: 'rgba(245, 158, 11, 0.16)', border: 'rgba(217, 119, 6, 0.36)' };
    }
    if (level === 4) {
      return { color: '#047857', bg: 'rgba(16, 185, 129, 0.14)', border: 'rgba(5, 150, 105, 0.34)' };
    }
    return { color: '#a21caf', bg: 'rgba(217, 70, 239, 0.14)', border: 'rgba(192, 38, 211, 0.34)' };
  }

  const base =
    level <= 1
      ? VN_BADGE_COLORS.trustLv1
      : level === 2
        ? VN_BADGE_COLORS.trustLv2
        : level === 3
          ? VN_BADGE_COLORS.trustLv3
          : level === 4
            ? VN_BADGE_COLORS.trustLv4
            : VN_BADGE_COLORS.trustLv5;
  return {
    color: base,
    bg: `${base}22`,
    border: `${base}66`,
  };
}

/**
 * Mood-harmonized Cozy Soft Clay floating UI palette for 3D Diorama pills & cards.
 */
export function getCozy3DLabelTheme(mood: DioramaMoodId): Cozy3DLabelTheme {
  if (mood === 'sunny_afternoon') {
    return {
      pillBg: 'rgba(255, 250, 242, 0.95)',
      cardBg: 'rgba(255, 251, 245, 0.97)',
      border: 'rgba(176, 147, 118, 0.48)',
      selectedBorder: 'rgba(180, 106, 48, 0.85)',
      shadow: '0 4px 12px rgba(74, 52, 34, 0.16), 0 1px 2px rgba(74, 52, 34, 0.08)',
      caretColor: 'rgba(255, 250, 242, 0.95)',
      primaryText: '#35271e',
      secondaryText: '#624f41',
      mutedText: '#877262',
      leadText: '#a14b0b',
      roleText: '#35271e',
      idleDot: '#a39182',
      barTrackBg: 'rgba(120, 96, 76, 0.18)',
      isLight: true,
    };
  }

  if (mood === 'golden_sunset') {
    return {
      pillBg: 'rgba(43, 29, 48, 0.93)',
      cardBg: 'rgba(40, 26, 46, 0.96)',
      border: 'rgba(255, 190, 142, 0.34)',
      selectedBorder: 'rgba(255, 184, 108, 0.86)',
      shadow: '0 5px 16px rgba(18, 10, 24, 0.36)',
      caretColor: 'rgba(43, 29, 48, 0.93)',
      primaryText: '#fff5eb',
      secondaryText: '#e6c8b6',
      mutedText: '#b8968b',
      leadText: '#ffd166',
      roleText: '#fff2e6',
      idleDot: '#b698a0',
      barTrackBg: 'rgba(255, 224, 196, 0.16)',
      isLight: false,
    };
  }

  return {
    pillBg: 'rgba(18, 25, 42, 0.93)',
    cardBg: 'rgba(16, 22, 38, 0.96)',
    border: 'rgba(148, 184, 236, 0.3)',
    selectedBorder: 'rgba(125, 211, 252, 0.84)',
    shadow: '0 6px 18px rgba(4, 8, 18, 0.44)',
    caretColor: 'rgba(18, 25, 42, 0.93)',
    primaryText: '#f1f5f9',
    secondaryText: '#cbd5e1',
    mutedText: '#94a3b8',
    leadText: '#facc15',
    roleText: '#e2e8f0',
    idleDot: '#64748b',
    barTrackBg: 'rgba(148, 163, 184, 0.2)',
    isLight: false,
  };
}
