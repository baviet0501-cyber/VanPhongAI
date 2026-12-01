import { CHARACTER_PROFILE_VERSION, type CharacterProfile } from './characterProfiles.js';

/**
 * The six characters a new office starts with: the original bundled cast, rebuilt
 * from wardrobe parts (part ids and colourways are the wardrobe manifest's).
 */
const CAST: readonly Omit<CharacterProfile, 'v'>[] = [
  {
    name: 'Suit',
    body: 'flat',
    eyeShape: 'plain',
    under: 'basic',
    hair: 'mop',
    pants: 'shorts',
    shoes: 'boots',
    full: 'business_suit',
    colors: {
      hair: { h: 29, s: 42, b: -18, c: 6, colorize: true },
      shoes: { h: 0, s: 0, b: 0, c: 0, palette: 'Black' },
      pants: { h: 207, s: 75, b: -19, c: -4, colorize: true },
    },
  },
  {
    name: 'Dress',
    body: 'bust',
    eyeShape: 'lashes',
    utop: 'basic',
    under: 'basic',
    hair: 'long',
    full: 'dress',
    colors: {
      full: { h: 0, s: 0, b: 0, c: 0, palette: 'Black' },
      hair: { h: 28, s: 55, b: 8, c: 15, colorize: true },
    },
  },
  {
    name: 'Spike',
    body: 'flat',
    eyeShape: 'plain',
    under: 'basic',
    hair: 'spiky',
    top: 'long_sleeved_shirt',
    pants: 'shorts',
    shoes: 'boots',
    colors: {
      hair: { h: 24, s: 54, b: -57, c: -57, colorize: true },
      shoes: { h: 0, s: 0, b: 0, c: 0, palette: 'Black' },
      top: { h: 347, s: 0, b: 93, c: 93, colorize: true },
      pants: { h: 207, s: 75, b: -19, c: -4, colorize: true },
    },
  },
  {
    name: 'Aura',
    body: 'bust',
    eyeShape: 'plain',
    utop: 'basic',
    under: 'basic',
    hair: 'parted',
    top: 'long_sleeved_shirt',
    pants: 'shorts',
    colors: {
      pants: { h: 16, s: 17, b: 36, c: 40, colorize: true },
      hair: { h: 12, s: 12, b: 72, c: -25, colorize: true },
      top: { h: 347, s: 0, b: 93, c: 93, colorize: true },
      skin: { h: 0, s: 0, b: 0, c: 0, palette: 'Tan' },
    },
  },
  {
    name: 'Tidy',
    body: 'bust',
    eyeShape: 'lashes',
    utop: 'basic',
    under: 'basic',
    hair: 'bob',
    top: 'long_sleeved_shirt',
    pants: 'shorts',
    colors: {
      top: { h: 4, s: 55, b: 6, c: 1, colorize: true },
      hair: { h: 9, s: 5, b: -72, c: -79, colorize: true },
      pants: { h: 7, s: 2, b: -70, c: -69, colorize: true },
      skin: { h: 0, s: 0, b: 0, c: 0, palette: 'Pale' },
    },
  },
  {
    name: 'Bob',
    body: 'flat',
    eyeShape: 'plain',
    under: 'basic',
    hair: 'parted',
    top: 'tshirt',
    jacket: 'vest',
    pants: 'low_cut_jeans',
    shoes: 'sneakers',
    colors: {
      top: { h: 2, s: 75, b: -28, c: -10, colorize: true },
      jacket: { h: 0, s: 0, b: 0, c: 0, palette: 'Original' },
      hair: { h: 9, s: 5, b: -72, c: -79, colorize: true },
      shoes: { h: 0, s: 0, b: 0, c: 0, palette: 'White' },
      pants: { h: 227, s: 29, b: -34, c: -24, colorize: true },
      skin: { h: 0, s: 0, b: 0, c: 0, palette: 'Dark' },
    },
  },
];

/** The ids are the ones a list saved without ids reads with (parseCharacterProfiles). */
export const DEFAULT_CHARACTER_PROFILES: readonly CharacterProfile[] = CAST.map((p, i) => ({
  id: `char-${i}`,
  ...p,
  v: CHARACTER_PROFILE_VERSION,
}));

/**
 * Ten additional role-matched wardrobe profiles (indices 6..15) paired with the
 * original 6 cast profiles to provide 16 visually distinct 2D/Voxel avatars for
 * every canonical VN AI Office modular role. Every part id and swap palette name
 * comes strictly from `webview-ui/src/characters/art/wardrobe.json`.
 */
const MODULAR_EXTRA_CAST: readonly Omit<CharacterProfile, 'v'>[] = [
  // Index 6 — sale-cskh / sales-cskh-specialist (Chốt Sale & CSKH, crimson accent)
  {
    name: 'Sale',
    body: 'bust',
    eyeShape: 'lashes',
    utop: 'basic',
    under: 'basic',
    hair: 'low_ponytail',
    full: 'fitted_dress',
    shoes: 'boots',
    earrings: 'earrings',
    colors: {
      hair: { h: 18, s: 52, b: -24, c: 8, colorize: true },
      full: { h: 0, s: 0, b: 0, c: 0, palette: 'Red' },
      shoes: { h: 0, s: 0, b: 0, c: 0, palette: 'Black' },
      earrings: { h: 0, s: 0, b: 0, c: 0, palette: 'Rose gold' },
      skin: { h: 0, s: 0, b: 0, c: 0, palette: 'Tan' },
    },
  },
  // Index 7 — so-lieu / finance-roi-auditor (Kế Toán & ROI, royal navy + gold tie)
  {
    name: 'Ledger',
    body: 'flat',
    eyeShape: 'stern',
    under: 'basic',
    hair: 'slicked_back',
    full: 'suit_and_tie',
    shoes: 'boots',
    shades: 'glasses',
    watch: 'watch',
    colors: {
      hair: { h: 215, s: 12, b: -54, c: -36, colorize: true },
      full: { h: 214, s: 58, b: -26, c: 6, colorize: true },
      tie: { h: 42, s: 82, b: 4, c: 12, colorize: true },
      shoes: { h: 0, s: 0, b: 0, c: 0, palette: 'Black' },
      shades: { h: 0, s: 0, b: 0, c: 0, palette: 'Tortoise' },
      watch: { h: 0, s: 0, b: 0, c: 0, palette: 'Silver' },
    },
  },
  // Index 8 — tech / tech-payment-guardian (Kỹ Thuật & Thanh Toán, sky cyan)
  {
    name: 'Cyber',
    body: 'bust',
    eyeShape: 'plain',
    utop: 'basic',
    under: 'basic',
    hair: 'long_bangs',
    top: 'turtleneck',
    jacket: 'bomber',
    pants: 'jeans',
    shoes: 'sneakers',
    lanyard: 'lanyard',
    colors: {
      hair: { h: 204, s: 38, b: -44, c: -18, colorize: true },
      top: { h: 199, s: 84, b: 6, c: 10, colorize: true },
      jacket: { h: 218, s: 28, b: -42, c: -12, colorize: true },
      pants: { h: 0, s: 0, b: 0, c: 0, palette: 'Navy' },
      shoes: { h: 0, s: 0, b: 0, c: 0, palette: 'White' },
      lanyard: { h: 196, s: 90, b: 14, c: 16, colorize: true },
      skin: { h: 0, s: 0, b: 0, c: 0, palette: 'Pale' },
    },
  },
  // Index 9 — leader (Trưởng Phòng Chiến Lược, royal purple blazer)
  {
    name: 'Strategist',
    body: 'bust',
    eyeShape: 'lashes',
    utop: 'basic',
    under: 'basic',
    hair: 'long_waves',
    top: 'turtleneck',
    jacket: 'blazer',
    pants: 'skirt',
    shoes: 'boots',
    necklace: 'necklace',
    colors: {
      hair: { h: 32, s: 36, b: -32, c: 4, colorize: true },
      top: { h: 271, s: 72, b: 6, c: 12, colorize: true },
      jacket: { h: 274, s: 46, b: -34, c: -8, colorize: true },
      pants: { h: 268, s: 24, b: -48, c: -16, colorize: true },
      shoes: { h: 0, s: 0, b: 0, c: 0, palette: 'Black' },
      necklace: { h: 0, s: 0, b: 0, c: 0, palette: 'Silver' },
    },
  },
  // Index 10 — social (Chăm Sóc Mạng Xã Hội, teal overshirt)
  {
    name: 'Social',
    body: 'flat',
    eyeShape: 'plain',
    under: 'basic',
    hair: 'side_swept',
    top: 'tshirt',
    jacket: 'open_shirt',
    pants: 'jeans',
    shoes: 'sneakers',
    watch: 'watch_right',
    colors: {
      hair: { h: 26, s: 44, b: -26, c: 4, colorize: true },
      top: { h: 173, s: 78, b: 4, c: 12, colorize: true },
      jacket: { h: 178, s: 36, b: 22, c: 8, colorize: true },
      pants: { h: 0, s: 0, b: 0, c: 0, palette: 'Original' },
      shoes: { h: 0, s: 0, b: 0, c: 0, palette: 'White' },
      watch: { h: 0, s: 0, b: 0, c: 0, palette: 'Black' },
    },
  },
  // Index 11 — seeding (Seeding & Cộng Đồng, lime cap + open shirt)
  {
    name: 'Scout',
    body: 'flat',
    eyeShape: 'lidded',
    under: 'basic',
    hair: 'bowl_cut',
    top: 'tank_top',
    jacket: 'open_shirt',
    pants: 'fitted_shorts',
    shoes: 'sneakers',
    hat: 'plain_cap',
    colors: {
      hair: { h: 35, s: 58, b: -14, c: 6, colorize: true },
      top: { h: 0, s: 0, b: 0, c: 0, palette: 'White' },
      jacket: { h: 84, s: 76, b: 6, c: 14, colorize: true },
      pants: { h: 0, s: 0, b: 0, c: 0, palette: 'Black' },
      shoes: { h: 0, s: 0, b: 0, c: 0, palette: 'Original' },
      hat: { h: 86, s: 70, b: -12, c: 10, colorize: true },
      skin: { h: 0, s: 0, b: 0, c: 0, palette: 'Tan' },
    },
  },
  // Index 12 — tiktok-ads (Quảng Cáo TikTok, magenta bomber + hairshades)
  {
    name: 'Trend',
    body: 'bust',
    eyeShape: 'lashes',
    utop: 'basic',
    under: 'basic',
    hair: 'high_ponytail',
    top: 'tank_long',
    jacket: 'bomber',
    pants: 'short_skirt',
    shoes: 'sneakers',
    hairshades: 'hairshades',
    colors: {
      hair: { h: 332, s: 68, b: -10, c: 12, colorize: true },
      top: { h: 0, s: 0, b: 0, c: 0, palette: 'White' },
      jacket: { h: 330, s: 82, b: 8, c: 14, colorize: true },
      pants: { h: 0, s: 0, b: 0, c: 0, palette: 'Black' },
      shoes: { h: 0, s: 0, b: 0, c: 0, palette: 'White' },
      hairshades: { h: 0, s: 0, b: 0, c: 0, palette: 'Pink' },
    },
  },
  // Index 13 — google-ads (Quảng Cáo Google, emerald blazer + aviator glasses)
  {
    name: 'Search',
    body: 'flat',
    eyeShape: 'plain',
    under: 'basic',
    hair: 'short',
    top: 'long_sleeved_shirt',
    jacket: 'blazer',
    pants: 'jeans',
    shoes: 'boots',
    shades: 'glasses',
    beard: 'stubble',
    colors: {
      hair: { h: 24, s: 24, b: -48, c: -28, colorize: true },
      top: { h: 0, s: 0, b: 0, c: 0, palette: 'White' },
      jacket: { h: 158, s: 74, b: -14, c: 12, colorize: true },
      pants: { h: 0, s: 0, b: 0, c: 0, palette: 'Navy' },
      shoes: { h: 0, s: 0, b: 0, c: 0, palette: 'Black' },
      shades: { h: 0, s: 0, b: 0, c: 0, palette: 'Aviator' },
      beard: { h: 0, s: 0, b: 0, c: 0, palette: 'Black' },
    },
  },
  // Index 14 — web-seo (Web & SEO Địa Phương, aqua turtleneck + long coat)
  {
    name: 'WebSeo',
    body: 'flat',
    eyeShape: 'plain',
    under: 'basic',
    hair: 'shoulder_length',
    top: 'turtleneck',
    jacket: 'long_coat',
    pants: 'low_cut_jeans',
    shoes: 'sneakers',
    lanyard: 'lanyard',
    colors: {
      hair: { h: 192, s: 26, b: -38, c: -16, colorize: true },
      top: { h: 189, s: 86, b: 4, c: 14, colorize: true },
      jacket: { h: 205, s: 32, b: -24, c: 4, colorize: true },
      pants: { h: 0, s: 0, b: 0, c: 0, palette: 'Navy' },
      shoes: { h: 0, s: 0, b: 0, c: 0, palette: 'Black' },
      lanyard: { h: 186, s: 90, b: 12, c: 16, colorize: true },
      skin: { h: 0, s: 0, b: 0, c: 0, palette: 'Pale' },
    },
  },
  // Index 15 — san-xuat (Sản Xuất Video MP4, amber director vest + badge cap)
  {
    name: 'Studio',
    body: 'flat',
    eyeShape: 'stern',
    under: 'basic',
    hair: 'spiky',
    top: 'tshirt',
    jacket: 'vest',
    pants: 'jeans',
    shoes: 'boots',
    hat: 'badge_cap',
    shades: 'shades',
    colors: {
      hair: { h: 38, s: 64, b: -18, c: 8, colorize: true },
      top: { h: 38, s: 90, b: 8, c: 14, colorize: true },
      jacket: { h: 28, s: 22, b: -44, c: -12, colorize: true },
      pants: { h: 0, s: 0, b: 0, c: 0, palette: 'Navy' },
      shoes: { h: 0, s: 0, b: 0, c: 0, palette: 'Black' },
      hat: { h: 36, s: 84, b: -6, c: 12, colorize: true },
      shades: { h: 0, s: 0, b: 0, c: 0, palette: 'Tortoise' },
      skin: { h: 0, s: 0, b: 0, c: 0, palette: 'Dark' },
    },
  },
];

/**
 * Expanded 16-profile modular cast: indices 0..5 match `DEFAULT_CHARACTER_PROFILES[0..5]`
 * verbatim; indices 6..15 cover the remaining canonical roles without % 6 collisions.
 */
export const MODULAR_16_CHARACTER_PROFILES: readonly CharacterProfile[] = [
  ...DEFAULT_CHARACTER_PROFILES,
  ...MODULAR_EXTRA_CAST.map((p, i) => ({
    id: `char-${i + DEFAULT_CHARACTER_PROFILES.length}`,
    ...p,
    v: CHARACTER_PROFILE_VERSION,
  })),
];

/**
 * Maps all 16 canonical v5 role slugs and all 9 v4.1 legacy aliases to their exact
 * `MODULAR_16_CHARACTER_PROFILES` index (`avatar_2d_id` in `src/ai_office/roster_catalog.py`).
 */
export const ROLE_SLUG_TO_AVATAR_2D_ID: Readonly<Record<string, number>> = {
  // Canonical v5 slugs
  ceo: 0,
  'nghien-cuu': 1,
  content: 2,
  media: 3,
  'facebook-ads': 4,
  'san-pham-dao-tao': 5,
  'sale-cskh': 6,
  'so-lieu': 7,
  tech: 8,
  leader: 9,
  social: 10,
  seeding: 11,
  'tiktok-ads': 12,
  'google-ads': 13,
  'web-seo': 14,
  'san-xuat': 15,
  // Legacy v4.1 aliases
  'chief-of-staff': 0,
  'market-researcher': 1,
  'content-studio-writer': 2,
  'creative-media-producer': 3,
  'ads-growth-optimizer': 4,
  'offer-sales-copywriter': 5,
  'sales-cskh-specialist': 6,
  'finance-roi-auditor': 7,
  'tech-payment-guardian': 8,
};

const CUSTOM_HAIR_POOL = [
  'long_waves',
  'side_swept',
  'high_ponytail',
  'low_ponytail',
  'slicked_back',
  'shoulder_length',
  'long_bangs',
  'short',
  'bowl_cut',
  'bob',
  'spiky',
  'mop',
] as const;

const CUSTOM_TOP_POOL = [
  'turtleneck',
  'tshirt',
  'long_sleeved_shirt',
  'tank_top',
  'tank_long',
] as const;

const CUSTOM_JACKET_POOL = ['blazer', 'bomber', 'open_shirt', 'vest', 'long_coat'] as const;

const CUSTOM_PANTS_POOL = [
  'jeans',
  'low_cut_jeans',
  'shorts',
  'fitted_shorts',
  'skirt',
  'short_skirt',
  'long_skirt',
] as const;

const CUSTOM_EYE_POOL = ['plain', 'lashes', 'lidded', 'stern'] as const;
const CUSTOM_SKIN_SWAPS = [undefined, 'Pale', 'Tan', 'Dark'] as const;
const CUSTOM_SHOE_SWAPS = ['Black', 'White', 'Original'] as const;

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function profileSignature(p: CharacterProfile): string {
  return JSON.stringify([p.body, p.hair, p.top ?? p.full, p.colors]);
}

const MODULAR_16_SIGNATURES = new Set(MODULAR_16_CHARACTER_PROFILES.map(profileSignature));

function formatCustomRoleName(slug: string, safeAvatarId: number): string {
  if (!slug) {
    return `Custom #${safeAvatarId + 1}`;
  }
  const words = slug
    .split(/[-_\s]+/)
    .filter((w) => w.length > 0)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1));
  return words.length > 0 ? words.join(' ') : `Custom #${safeAvatarId + 1}`;
}

function buildCustomCharacterId(slug: string, safeAvatarId: number): string {
  const sanitized = slug
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 44);
  const suffix = `-${safeAvatarId}`;
  return `custom-${sanitized || 'role'}${suffix}`.slice(0, 64);
}

function synthesizeCustom2DProfile(slug: string, safeAvatarId: number): CharacterProfile {
  const id = buildCustomCharacterId(slug, safeAvatarId);
  const name = formatCustomRoleName(slug, safeAvatarId);

  for (let salt = 0; salt < 16; salt++) {
    const h1 = fnv1a32(`${slug || 'custom'}|${safeAvatarId}|a|${salt}`);
    const h2 = fnv1a32(`${slug || 'custom'}|${safeAvatarId}|b|${salt}`);

    const isBust = (h1 & 1) === 1;
    const body = isBust ? 'bust' : 'flat';
    const eyeShape = CUSTOM_EYE_POOL[(h1 >>> 1) % CUSTOM_EYE_POOL.length];
    const hair = CUSTOM_HAIR_POOL[(h1 >>> 3) % CUSTOM_HAIR_POOL.length];
    const top = CUSTOM_TOP_POOL[(h1 >>> 8) % CUSTOM_TOP_POOL.length];
    const jacket = CUSTOM_JACKET_POOL[(h1 >>> 12) % CUSTOM_JACKET_POOL.length];
    const pants = CUSTOM_PANTS_POOL[(h1 >>> 16) % CUSTOM_PANTS_POOL.length];
    const shoes = ((h1 >>> 20) & 1) === 0 ? 'sneakers' : 'boots';
    const skinSwap = CUSTOM_SKIN_SWAPS[(h1 >>> 21) % CUSTOM_SKIN_SWAPS.length];
    const shoeSwap = CUSTOM_SHOE_SWAPS[(h1 >>> 23) % CUSTOM_SHOE_SWAPS.length];

    // Golden-angle offset by avatar2dId + hash guarantees wide hue separation across #17+ roles.
    const topHue = (h2 + safeAvatarId * 137) % 360;
    const jacketHue = (topHue + 28 + ((h2 >>> 9) % 80)) % 360;
    const pantsHue = (topHue + 180 + ((h2 >>> 16) % 45)) % 360;
    const hairHue = (h2 >>> 22) % 360;

    const colors: NonNullable<CharacterProfile['colors']> = {
      hair: {
        h: hairHue,
        s: 28 + ((h1 >>> 25) % 40),
        b: -36 + ((h2 >>> 3) % 28),
        c: -10 + ((h2 >>> 8) % 22),
        colorize: true,
      },
      top: {
        h: topHue,
        s: 66 + ((h2 >>> 13) % 24),
        b: -8 + ((h2 >>> 18) % 18),
        c: 8 + ((h2 >>> 23) % 12),
        colorize: true,
      },
      jacket: {
        h: jacketHue,
        s: 42 + ((h1 >>> 10) % 32),
        b: -32 + ((h1 >>> 14) % 22),
        c: -4 + ((h1 >>> 18) % 16),
        colorize: true,
      },
      pants: {
        h: pantsHue,
        s: 24 + ((h2 >>> 5) % 26),
        b: -42 + ((h2 >>> 11) % 18),
        c: -12 + ((h2 >>> 15) % 16),
        colorize: true,
      },
      shoes: { h: 0, s: 0, b: 0, c: 0, palette: shoeSwap },
    };
    if (skinSwap) {
      colors.skin = { h: 0, s: 0, b: 0, c: 0, palette: skinSwap };
    }

    const candidate: CharacterProfile = {
      id,
      name,
      body,
      eyeShape,
      ...(isBust ? { utop: 'basic' } : {}),
      under: 'basic',
      hair,
      top,
      jacket,
      pants,
      shoes,
      colors,
      v: CHARACTER_PROFILE_VERSION,
    };

    if (!MODULAR_16_SIGNATURES.has(profileSignature(candidate))) {
      return candidate;
    }
  }

  // Unreachable in practice, but returns a valid non-colliding fallback profile.
  return {
    id,
    name,
    body: 'flat',
    eyeShape: 'plain',
    under: 'basic',
    hair: 'side_swept',
    top: 'turtleneck',
    jacket: 'blazer',
    pants: 'jeans',
    shoes: 'sneakers',
    colors: {
      hair: { h: (safeAvatarId * 53) % 360, s: 40, b: -20, c: 5, colorize: true },
      top: { h: (safeAvatarId * 137 + 19) % 360, s: 75, b: 4, c: 12, colorize: true },
      jacket: { h: (safeAvatarId * 137 + 61) % 360, s: 45, b: -28, c: 4, colorize: true },
      pants: { h: 215, s: 30, b: -38, c: -6, colorize: true },
      shoes: { h: 0, s: 0, b: 0, c: 0, palette: 'White' },
    },
    v: CHARACTER_PROFILE_VERSION,
  };
}

/**
 * Resolve a 2D wardrobe `CharacterProfile` for any canonical v5 slug, legacy v4.1 alias,
 * canonical numeric `avatar2dId` (0..15), or custom `#17+` role.
 */
export function resolve2DProfileForRole(
  roleSlug: string | undefined,
  avatar2dId: number,
): CharacterProfile {
  const normalizedSlug = typeof roleSlug === 'string' ? roleSlug.trim().toLowerCase() : '';
  if (normalizedSlug.length > 0) {
    const canonicalIdx = ROLE_SLUG_TO_AVATAR_2D_ID[normalizedSlug];
    if (canonicalIdx !== undefined) {
      return MODULAR_16_CHARACTER_PROFILES[canonicalIdx];
    }
    const safeId =
      Number.isInteger(avatar2dId) && avatar2dId >= 0
        ? avatar2dId
        : MODULAR_16_CHARACTER_PROFILES.length;
    return synthesizeCustom2DProfile(normalizedSlug, safeId);
  }

  if (
    Number.isInteger(avatar2dId) &&
    avatar2dId >= 0 &&
    avatar2dId < MODULAR_16_CHARACTER_PROFILES.length
  ) {
    return MODULAR_16_CHARACTER_PROFILES[avatar2dId];
  }

  const safeOverflowId =
    Number.isInteger(avatar2dId) && avatar2dId >= 0
      ? avatar2dId
      : MODULAR_16_CHARACTER_PROFILES.length;
  return synthesizeCustom2DProfile('', safeOverflowId);
}
