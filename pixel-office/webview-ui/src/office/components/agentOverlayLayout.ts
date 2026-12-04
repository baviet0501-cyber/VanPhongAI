import type { DioramaMoodId } from '../../constants.js';
import {
  COZY_3D_LABEL_THEMES,
  LIGHT_TRUST_BADGE_STYLES,
  VN_BADGE_COLORS,
} from '../../constants.js';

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
      return LIGHT_TRUST_BADGE_STYLES.lv1;
    }
    if (level === 2) {
      return LIGHT_TRUST_BADGE_STYLES.lv2;
    }
    if (level === 3) {
      return LIGHT_TRUST_BADGE_STYLES.lv3;
    }
    if (level === 4) {
      return LIGHT_TRUST_BADGE_STYLES.lv4;
    }
    return LIGHT_TRUST_BADGE_STYLES.lv5;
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
    return COZY_3D_LABEL_THEMES.sunny_afternoon;
  }
  if (mood === 'golden_sunset') {
    return COZY_3D_LABEL_THEMES.golden_sunset;
  }
  return COZY_3D_LABEL_THEMES.night_shift;
}
