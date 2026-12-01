import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';

import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';

import { agentCreatedMessage } from '../src/agentMessages.js';
import { createAgentState } from '../src/agentState.js';
import { AgentStateStore } from '../src/agentStateStore.js';
import { handleClientMessage } from '../src/clientMessageHandler.js';
import { FileStateAdapter } from '../src/fileStateAdapter.js';
import { createHttpServer } from '../src/httpServer.js';
import {
  ALL_16_SEAT_UIDS,
  applyRosterSnapshotToStore,
  normalizePythonVisualProfile,
  type PythonRosterEntry,
  registerVnOfficeBridgeRoutes,
  syncActiveRosterFromPython,
} from '../src/vnOfficeBridge.js';

/* eslint-disable pixel-agents/no-inline-colors -- Python roster test fixtures carry hex accent color strings */
const SIX_CORE_PY_PAYLOAD: PythonRosterEntry[] = [
  {
    slug: 'ceo',
    legacy_alias: 'chief-of-staff',
    display_name: '01. CEO / Trợ Lý Điều Hành',
    tier: 'core',
    department_name: 'Ban Điều Hành',
    is_department_head: true,
    active: true,
    visual_profile: {
      avatar_2d_id: 0,
      glb_file: 'character-male-d.glb',
      outfit_tint_hex: null,
      accessory_preset: 'ceo-lead',
      accent_color: '#eab308',
      seat_uid: 'seat-staff-01',
    },
  },
  {
    slug: 'leader',
    legacy_alias: null,
    display_name: '02. Trưởng Phòng Chiến Lược',
    tier: 'core',
    department_name: 'Chiến lược & Nội dung',
    is_department_head: true,
    active: true,
    visual_profile: {
      avatar_2d_id: 9,
      glb_file: 'character-female-a.glb',
      outfit_tint_hex: null,
      accessory_preset: 'leader-strategist',
      accent_color: '#a855f7',
      seat_uid: 'seat-module-10',
    },
  },
  {
    slug: 'nghien-cuu',
    legacy_alias: 'market-researcher',
    display_name: '03. Nghiên Cứu Thị Trường',
    tier: 'core',
    department_name: 'Chiến lược & Nội dung',
    is_department_head: false,
    active: true,
    visual_profile: {
      avatar_2d_id: 1,
      glb_file: 'character-male-e.glb',
      outfit_tint_hex: null,
      accessory_preset: 'researcher',
      accent_color: '#3b82f6',
      seat_uid: 'seat-staff-02',
    },
  },
  {
    slug: 'content',
    legacy_alias: 'content-studio-writer',
    display_name: '04. Content & Kịch Bản',
    tier: 'core',
    department_name: 'Chiến lược & Nội dung',
    is_department_head: false,
    active: true,
    visual_profile: {
      avatar_2d_id: 2,
      glb_file: 'character-female-c.glb',
      outfit_tint_hex: null,
      accessory_preset: 'content-writer',
      accent_color: '#e57c66',
      seat_uid: 'seat-staff-03',
    },
  },
  {
    slug: 'media',
    legacy_alias: 'creative-media-producer',
    display_name: '05. Thiết Kế & Media',
    tier: 'core',
    department_name: 'Hình ảnh & Video',
    is_department_head: true,
    active: true,
    visual_profile: {
      avatar_2d_id: 3,
      glb_file: 'character-female-b.glb',
      outfit_tint_hex: null,
      accessory_preset: 'media-designer',
      accent_color: '#c84b6b',
      seat_uid: 'seat-staff-04',
    },
  },
  {
    slug: 'social',
    legacy_alias: null,
    display_name: '06. Chăm Sóc Mạng Xã Hội',
    tier: 'core',
    department_name: 'Chiến lược & Nội dung',
    is_department_head: false,
    active: true,
    visual_profile: {
      avatar_2d_id: 10,
      glb_file: 'character-male-b.glb',
      outfit_tint_hex: null,
      accessory_preset: 'social-channel',
      accent_color: '#14b8a6',
      seat_uid: 'seat-module-11',
    },
  },
];

const WEB_SEO_PY_PAYLOAD: PythonRosterEntry = {
  slug: 'web-seo',
  legacy_alias: null,
  display_name: '15. Web & SEO Địa Phương',
  tier: 'module',
  department_name: 'Kỹ thuật',
  is_department_head: false,
  active: true,
  visual_profile: {
    avatar_2d_id: 14,
    glb_file: 'character-male-e.glb',
    outfit_tint_hex: '#06B6D4',
    accessory_preset: 'web-seo',
    accent_color: '#06b6d4',
    seat_uid: 'seat-module-15',
  },
};

function buildSixteenCanonicalPayload(): PythonRosterEntry[] {
  const extraTen: PythonRosterEntry[] = [
    {
      slug: 'seeding',
      display_name: '07. Seeding & Cộng Đồng',
      department_name: 'Chiến lược & Nội dung',
      visual_profile: {
        avatar_2d_id: 11,
        glb_file: 'character-male-c.glb',
        outfit_tint_hex: null,
        accessory_preset: 'seeding-community',
        accent_color: '#84cc16',
        seat_uid: 'seat-module-12',
      },
    },
    {
      slug: 'facebook-ads',
      display_name: '08. Quảng Cáo Facebook',
      department_name: 'Quảng cáo & Số liệu',
      visual_profile: {
        avatar_2d_id: 4,
        glb_file: 'character-male-f.glb',
        outfit_tint_hex: null,
        accessory_preset: 'facebook-ads',
        accent_color: '#2563eb',
        seat_uid: 'seat-staff-05',
      },
    },
    {
      slug: 'tiktok-ads',
      display_name: '09. Quảng Cáo TikTok',
      department_name: 'Quảng cáo & Số liệu',
      visual_profile: {
        avatar_2d_id: 12,
        glb_file: 'character-female-b.glb',
        outfit_tint_hex: 0xec4899,
        accessory_preset: 'tiktok-ads',
        accent_color: '#ec4899',
        seat_uid: 'seat-module-13',
      },
    },
    {
      slug: 'google-ads',
      display_name: '10. Quảng Cáo Google',
      department_name: 'Quảng cáo & Số liệu',
      visual_profile: {
        avatar_2d_id: 13,
        glb_file: 'character-male-a.glb',
        outfit_tint_hex: 0x10b981,
        accessory_preset: 'google-ads',
        accent_color: '#10b981',
        seat_uid: 'seat-module-14',
      },
    },
    {
      slug: 'san-pham-dao-tao',
      display_name: '11. Sản Phẩm & Đào Tạo',
      department_name: 'Kinh doanh',
      is_department_head: true,
      visual_profile: {
        avatar_2d_id: 5,
        glb_file: 'character-female-d.glb',
        outfit_tint_hex: null,
        accessory_preset: 'product-offer',
        accent_color: '#f97316',
        seat_uid: 'seat-staff-06',
      },
    },
    {
      slug: 'sale-cskh',
      display_name: '12. Chốt Sale & CSKH',
      department_name: 'Kinh doanh',
      visual_profile: {
        avatar_2d_id: 6,
        glb_file: 'character-female-f.glb',
        outfit_tint_hex: null,
        accessory_preset: 'sales-cskh',
        accent_color: '#ef4444',
        seat_uid: 'seat-staff-07',
      },
    },
    {
      slug: 'so-lieu',
      display_name: '13. Kế Toán & Số Liệu ROI',
      department_name: 'Quảng cáo & Số liệu',
      is_department_head: true,
      visual_profile: {
        avatar_2d_id: 7,
        glb_file: 'character-male-a.glb',
        outfit_tint_hex: null,
        accessory_preset: 'finance-roi',
        accent_color: '#2b6cb0',
        seat_uid: 'seat-staff-08',
      },
    },
    {
      slug: 'tech',
      display_name: '14. Kỹ Thuật & Thanh Toán',
      department_name: 'Kỹ thuật',
      is_department_head: true,
      visual_profile: {
        avatar_2d_id: 8,
        glb_file: 'character-female-e.glb',
        outfit_tint_hex: null,
        accessory_preset: 'tech-guardian',
        accent_color: '#38bdf8',
        seat_uid: 'seat-staff-09',
      },
    },
    WEB_SEO_PY_PAYLOAD,
    {
      slug: 'san-xuat',
      display_name: '16. Sản Xuất Video (MP4)',
      department_name: 'Hình ảnh & Video',
      visual_profile: {
        avatar_2d_id: 15,
        glb_file: 'character-male-d.glb',
        outfit_tint_hex: 0xf59e0b,
        accessory_preset: 'video-producer',
        accent_color: '#f59e0b',
        seat_uid: 'seat-module-16',
      },
    },
  ];
  return [...SIX_CORE_PY_PAYLOAD, ...extraTen];
}
/* eslint-enable pixel-agents/no-inline-colors */

describe('vnOfficeBridge: dynamic active roster sync & visualProfile plumbing', () => {
  let tmpDir: string;
  let store: AgentStateStore;
  let originalSeedEnv: string | undefined;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-roster-sync-'));
    store = new AgentStateStore();
    originalSeedEnv = process.env['AI_OFFICE_SEED_ROSTER'];
    delete process.env['AI_OFFICE_SEED_ROSTER'];
  });

  afterEach(() => {
    if (originalSeedEnv === undefined) {
      delete process.env['AI_OFFICE_SEED_ROSTER'];
    } else {
      process.env['AI_OFFICE_SEED_ROSTER'] = originalSeedEnv;
    }
    store.dispose();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  describe('normalizePythonVisualProfile', () => {
    it('normalizes snake_case and camelCase visual profiles including hex string tints', () => {
      /* eslint-disable pixel-agents/no-inline-colors -- hex fixture strings */
      const fromSnake = normalizePythonVisualProfile(
        {
          avatar_2d_id: 14,
          glb_file: 'character-male-e.glb',
          outfit_tint_hex: '#8B5CF6',
          accessory_preset: 'web-seo',
          accent_color: '#06b6d4',
          seat_uid: 'seat-module-15',
        },
        14,
      );
      expect(fromSnake).toEqual({
        avatar2dId: 14,
        glbFile: 'character-male-e.glb',
        outfitTintHex: 0x8b5cf6,
        accessoryPreset: 'web-seo',
        accentColor: '#06b6d4',
        seatUid: 'seat-module-15',
      });

      const fromPrefixedHex = normalizePythonVisualProfile(
        {
          avatar2dId: 12,
          glbFile: 'character-female-b.glb',
          outfitTintHex: '0xEC4899',
          accessoryPreset: 'tiktok-ads',
          accentColor: '#ec4899',
          seatUid: 'seat-module-13',
        },
        12,
      );
      expect(fromPrefixedHex.outfitTintHex).toBe(0xec4899);
      expect(fromPrefixedHex.seatUid).toBe('seat-module-13');

      const fromNullTint = normalizePythonVisualProfile(
        {
          avatar_2d_id: 0,
          glb_file: 'character-male-d.glb',
          outfit_tint_hex: null,
          accessory_preset: 'ceo-lead',
          accent_color: '#eab308',
          seat_uid: 'seat-staff-01',
        },
        0,
      );
      expect(fromNullTint.outfitTintHex).toBeNull();
      /* eslint-enable pixel-agents/no-inline-colors */

      // Partial/missing payload gets clean defaults and distinct overflow tint for index >= 16
      const partialOverflow = normalizePythonVisualProfile({}, 16);
      expect(partialOverflow.avatar2dId).toBe(16);
      expect(partialOverflow.glbFile).toMatch(/\.glb$/);
      expect(typeof partialOverflow.outfitTintHex).toBe('number');
      expect(partialOverflow.accessoryPreset).toBe('custom-role');
      expect(partialOverflow.accentColor).toMatch(/^#[0-9a-f]{6}$/i);
      expect(partialOverflow.seatUid).toBe('seat-overflow-17');
    });
  });

  describe('POST /api/internal/roster-sync', () => {
    it('roster-sync replaces active agents cleanly on company switch and normalizes snake_case visual_profile', async () => {
      const app = Fastify();
      registerVnOfficeBridgeRoutes(app, store, 'test-token', { workspaceRoot: tmpDir });
      const broadcasts: Array<Record<string, unknown>> = [];
      const added: number[] = [];
      const removed: number[] = [];
      store.on('broadcast', (m) => broadcasts.push(m));
      store.on('agentAdded', (id) => added.push(id));
      store.on('agentRemoved', (id) => removed.push(id));

      try {
        // 1. Sync initial 6 core roles (Company A)
        const res1 = await app.inject({
          method: 'POST',
          url: '/api/internal/roster-sync',
          payload: { roster_preset: 'modular_v5', roster: SIX_CORE_PY_PAYLOAD },
        });
        expect(res1.statusCode).toBe(200);
        const body1 = res1.json() as {
          ok: boolean;
          count: number;
          activeSlugs: string[];
          seatAssignments: Record<string, string>;
        };
        expect(body1.ok).toBe(true);
        expect(body1.count).toBe(6);
        expect(store.size).toBe(6);
        expect(added).toHaveLength(6);
        expect(body1.seatAssignments['ceo']).toBe('seat-staff-01');
        expect(body1.seatAssignments['leader']).toBe('seat-module-10');

        // 2. Enable web-seo (6 -> 7 roles)
        const res2 = await app.inject({
          method: 'POST',
          url: '/api/internal/roster-sync',
          payload: {
            roster_preset: 'modular_v5',
            action: 'enable',
            slug: 'web-seo',
            roster: [...SIX_CORE_PY_PAYLOAD, WEB_SEO_PY_PAYLOAD],
          },
        });
        expect(res2.statusCode).toBe(200);
        expect(store.size).toBe(7);
        const webSeo = [...store.values()].find((a) => a.roleSlug === 'web-seo');
        expect(webSeo).toBeDefined();
        expect(webSeo?.seatId).toBe('seat-module-15');
        expect(webSeo?.visualProfile).toMatchObject({
          avatar2dId: 14,
          glbFile: 'character-male-e.glb',
          outfitTintHex: 0x06b6d4,
          accessoryPreset: 'web-seo',
          seatUid: 'seat-module-15',
        });
        expect(webSeo?.palette).toBe(14 % 6);
        expect(webSeo?.repeat).toBe(Math.floor(14 / 6));

        // 3. Hot-swap to Company B (6 core roles only, web-seo removed, updated Company B names)
        const companyBRoster = SIX_CORE_PY_PAYLOAD.map((r) => ({
          ...r,
          display_name: `${r.display_name} (Công Ty B)`,
        }));
        const res3 = await app.inject({
          method: 'POST',
          url: '/api/internal/roster-sync',
          payload: {
            roster_preset: 'modular_v5',
            action: 'company_switch',
            roster: companyBRoster,
          },
        });
        expect(res3.statusCode).toBe(200);
        expect(store.size).toBe(6);
        expect([...store.values()].find((a) => a.roleSlug === 'web-seo')).toBeUndefined();
        expect(removed.length).toBeGreaterThanOrEqual(1);
        expect(
          [...store.values()].every((a) => (a.agentName ?? '').includes('(Công Ty B)')),
        ).toBe(true);
        const lastSyncBroadcast = [...broadcasts]
          .reverse()
          .find((m) => m.type === 'vnRosterSynced');
        expect(lastSyncBroadcast).toMatchObject({
          type: 'vnRosterSynced',
          count: 6,
          action: 'company_switch',
        });
      } finally {
        await app.close();
      }
    });

    it('test_overflow_role_17_gets_distinct_visual_profile_and_no_seat_collision', async () => {
      const app = Fastify();
      registerVnOfficeBridgeRoutes(app, store, 'test-token', { workspaceRoot: tmpDir });

      try {
        // Role #17 deliberately collides on seat_uid ('seat-staff-01') and omits tint to test guard
        const collidingRole17: PythonRosterEntry = {
          slug: 'livestream-host',
          display_name: '17. Host Livestream',
          tier: 'custom',
          department_name: 'Kinh doanh',
          visual_profile: {
            avatar_2d_id: 0, // deliberate collision with ceo's 0
            glb_file: 'character-female-a.glb',
            accessory_preset: 'custom-role',
            seat_uid: 'seat-staff-01', // deliberate collision with ceo's seat
          },
        };
        const seventeenRoles = [...buildSixteenCanonicalPayload(), collidingRole17];

        const res = await app.inject({
          method: 'POST',
          url: '/api/internal/roster-sync',
          payload: { roster: seventeenRoles },
        });
        expect(res.statusCode).toBe(200);
        expect(store.size).toBe(17);

        const agents = [...store.values()];
        const seats = agents.map((a) => a.seatId).filter((s): s is string => Boolean(s));
        expect(seats).toHaveLength(17);
        expect(new Set(seats).size).toBe(seats.length);

        const role17 = agents.find((a) => a.roleSlug === 'livestream-host');
        expect(role17).toBeDefined();
        expect(role17?.seatId).toBe('seat-overflow-17');
        expect(role17?.visualProfile?.seatUid).toBe('seat-overflow-17');
        expect(role17?.visualProfile?.avatar2dId).toBeGreaterThanOrEqual(16);
        expect(role17?.visualProfile?.outfitTintHex).not.toBeNull();

        // All 16 canonical seats still belong to the 16 canonical roles
        for (const seatUid of ALL_16_SEAT_UIDS) {
          expect(seats).toContain(seatUid);
        }

        // All 17 avatar2dIds are distinct
        const avatarIds = agents.map((a) => a.visualProfile?.avatar2dId);
        expect(new Set(avatarIds).size).toBe(17);
      } finally {
        await app.close();
      }
    });

    it('preserves live non-virtual terminal agents during roster-sync', async () => {
      const app = Fastify();
      registerVnOfficeBridgeRoutes(app, store, 'test-token', { workspaceRoot: tmpDir });

      try {
        // Seed a live PTY terminal agent occupying seat-staff-01 AND an external watched agent occupying seat-staff-02
        const liveTerminalAgent = createAgentState({
          id: 1,
          sessionId: 'claude-terminal-live-1',
          projectDir: tmpDir,
          jsonlFile: path.join(tmpDir, 'live.jsonl'),
          isExternal: false,
          hooksOnly: false,
          seatId: 'seat-staff-01',
          agentName: 'Live Terminal Agent',
        });
        const externalAgent = createAgentState({
          id: 2,
          sessionId: 'claude-external-2',
          projectDir: tmpDir,
          jsonlFile: path.join(tmpDir, 'ext.jsonl'),
          isExternal: true,
          hooksOnly: false,
          seatId: 'seat-staff-02',
          agentName: 'External Watched Agent',
        });
        store.set(1, liveTerminalAgent);
        store.set(2, externalAgent);

        const res = await app.inject({
          method: 'POST',
          url: '/api/internal/roster-sync',
          payload: { roster: SIX_CORE_PY_PAYLOAD, action: 'company_switch' },
        });
        expect(res.statusCode).toBe(200);

        // Both live non-virtual agents must survive untouched
        expect(store.get(1)?.sessionId).toBe('claude-terminal-live-1');
        expect(store.get(1)?.seatId).toBe('seat-staff-01');
        expect(store.get(2)?.sessionId).toBe('claude-external-2');
        expect(store.get(2)?.seatId).toBe('seat-staff-02');
        expect(store.size).toBe(8);

        // Zero seat collisions across live + virtual agents
        const allSeats = [...store.values()]
          .map((a) => a.seatId)
          .filter((s): s is string => Boolean(s));
        expect(new Set(allSeats).size).toBe(allSeats.length);
        const ceo = [...store.values()].find((a) => a.roleSlug === 'ceo');
        expect(ceo?.seatId).not.toBe('seat-staff-01');
        expect(ceo?.seatId).not.toBe('seat-staff-02');
      } finally {
        await app.close();
      }
    });

    it('rejects non-loopback requests to /api/internal/roster-sync with 403', async () => {
      const app = Fastify();
      registerVnOfficeBridgeRoutes(app, store, 'test-token', { workspaceRoot: tmpDir });

      try {
        const res = await app.inject({
          method: 'POST',
          url: '/api/internal/roster-sync',
          remoteAddress: '198.51.100.42',
          payload: { roster: SIX_CORE_PY_PAYLOAD },
        });
        expect(res.statusCode).toBe(403);
        expect(store.size).toBe(0);
      } finally {
        await app.close();
      }
    });

    it('pulls active roster from Python Core when roster array is omitted and cleanly replaces legacy 9-staff seeds', async () => {
      const mockPy = http.createServer((req, res) => {
        if (req.url === '/api/v4/roster?active_only=true') {
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
          res.end(
            JSON.stringify({
              ok: true,
              roster_preset: 'modular_v5',
              roster: SIX_CORE_PY_PAYLOAD,
            }),
          );
          return;
        }
        res.writeHead(404).end();
      });

      await new Promise<void>((resolve) => mockPy.listen(0, '127.0.0.1', resolve));
      const addr = mockPy.address();
      if (!addr || typeof addr === 'string') {
        mockPy.close();
        throw new Error('Failed to bind mock Python server');
      }
      const pythonBaseUrl = `http://127.0.0.1:${addr.port}`;

      // Start with offline 9-staff fallback already seeded
      const fallbackCount = await syncActiveRosterFromPython(
        store,
        tmpDir,
        'http://127.0.0.1:59998',
      );
      expect(fallbackCount).toBe(9);
      expect(store.size).toBe(9);

      const app = Fastify();
      registerVnOfficeBridgeRoutes(app, store, 'test-token', {
        workspaceRoot: tmpDir,
        pythonBaseUrl,
      });

      try {
        const res = await app.inject({
          method: 'POST',
          url: '/api/internal/roster-sync',
          payload: {},
        });
        expect(res.statusCode).toBe(200);
        const body = res.json() as {
          ok: boolean;
          count: number;
          activeSlugs: string[];
          seatAssignments: Record<string, string>;
        };
        expect(body.ok).toBe(true);
        expect(body.count).toBe(6);
        expect(store.size).toBe(6);
        expect(body.activeSlugs).toEqual(['ceo', 'leader', 'nghien-cuu', 'content', 'media', 'social']);
        expect(body.seatAssignments['leader']).toBe('seat-module-10');
      } finally {
        await app.close();
        await new Promise<void>((resolve) => mockPy.close(() => resolve()));
      }
    });
  });

  describe('syncActiveRosterFromPython', () => {
    it('falls back to NINE_ELITE_VN_STAFF_SEEDS when Python Core is unavailable', async () => {
      const count = await syncActiveRosterFromPython(store, tmpDir, 'http://127.0.0.1:59998');
      expect(count).toBe(9);
      expect(store.size).toBe(9);

      const chief = store.get(1);
      expect(chief?.roleSlug).toBe('chief-of-staff');
      expect(chief?.seatId).toBe('seat-staff-01');
      expect(chief?.visualProfile?.seatUid).toBe('seat-staff-01');
      expect(chief?.visualProfile?.glbFile).toMatch(/\.glb$/);
    });

    it('respects AI_OFFICE_SEED_ROSTER=0 and skips seeding/syncing', async () => {
      process.env['AI_OFFICE_SEED_ROSTER'] = '0';
      const count = await syncActiveRosterFromPython(store, tmpDir, 'http://127.0.0.1:59998');
      expect(count).toBe(0);
      expect(store.size).toBe(0);
    });

    it('loads active modular roster from mock HTTP server', async () => {
      const server = http.createServer((req, res) => {
        if (req.url === '/api/v4/roster?active_only=true') {
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
          res.end(
            JSON.stringify({
              ok: true,
              roster_preset: 'modular_v5',
              roster: SIX_CORE_PY_PAYLOAD,
            }),
          );
          return;
        }
        res.writeHead(404).end();
      });

      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close();
        throw new Error('Failed to bind mock Python server');
      }
      const baseUrl = `http://127.0.0.1:${addr.port}`;

      try {
        const count = await syncActiveRosterFromPython(store, tmpDir, baseUrl);
        expect(count).toBe(6);
        expect(store.size).toBe(6);

        const leader = [...store.values()].find((a) => a.roleSlug === 'leader');
        expect(leader).toBeDefined();
        expect(leader?.seatId).toBe('seat-module-10');
        expect(leader?.visualProfile?.avatar2dId).toBe(9);
        expect(leader?.visualProfile?.glbFile).toBe('character-female-a.glb');
        expect(leader?.isTeamLead).toBe(true);
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });
  });

  describe('WebSocket serialization & live broadcast plumbing', () => {
    it('carries roleSlug and visualProfile in agentCreatedMessage and existingAgents handshake', () => {
      const tempHome = fs.mkdtempSync(path.join(os.tmpdir(), 'pxl-roster-home-'));
      const prevHome = process.env['HOME'];
      const prevUserProfile = process.env['USERPROFILE'];
      process.env['HOME'] = tempHome;
      process.env['USERPROFILE'] = tempHome;
      try {
        store.setAdapter(new FileStateAdapter({ namespace: 'standalone' }));
        // Persist a stale seat for agent id 1 to verify vn-staff-* ignores stale persisted seats
        store.getAdapter()?.saveSeats({ '1': { palette: 0, repeat: 0, seatId: 'seat-stale-99' } });

        const events: Array<Record<string, unknown>> = [];
        applyRosterSnapshotToStore(
          store,
          tmpDir,
          [SIX_CORE_PY_PAYLOAD[0], WEB_SEO_PY_PAYLOAD],
          (m) => events.push(m),
        );

        const webSeo = [...store.values()].find((a) => a.roleSlug === 'web-seo')!;
        const createdMsg = agentCreatedMessage(webSeo.id, webSeo);
        expect(createdMsg.type).toBe('agentCreated');
        expect(createdMsg.roleSlug).toBe('web-seo');
        expect(createdMsg.seatId).toBe('seat-module-15');
        expect(createdMsg.visualProfile).toMatchObject({
          avatar2dId: 14,
          glbFile: 'character-male-e.glb',
          outfitTintHex: 0x06b6d4,
          seatUid: 'seat-module-15',
        });

        // Verify broadcastFn received agentCreated + vnRosterSynced
        expect(events.some((e) => e.type === 'agentCreated' && e.roleSlug === 'web-seo')).toBe(
          true,
        );
        expect(events.some((e) => e.type === 'vnRosterSynced' && e.count === 2)).toBe(true);

        // Verify webviewReady -> existingAgents carries roleSlug & visualProfile & authoritative seatId
        const sent: Array<Record<string, unknown>> = [];
        handleClientMessage(
          { type: 'webviewReady' },
          (m) => sent.push(m),
          { store, cache: null, privileged: true },
        );
        const existingMsg = sent.find((m) => m.type === 'existingAgents') as {
          agentMeta?: Record<
            number,
            { seatId?: string; roleSlug?: string; visualProfile?: { seatUid: string } }
          >;
        };
        expect(existingMsg).toBeDefined();
        const ceo = [...store.values()].find((a) => a.roleSlug === 'ceo')!;
        expect(existingMsg.agentMeta?.[ceo.id]?.seatId).toBe('seat-staff-01');
        expect(existingMsg.agentMeta?.[ceo.id]?.roleSlug).toBe('ceo');
        expect(existingMsg.agentMeta?.[webSeo.id]?.roleSlug).toBe('web-seo');
        expect(existingMsg.agentMeta?.[webSeo.id]?.visualProfile?.seatUid).toBe('seat-module-15');
      } finally {
        if (prevHome === undefined) {
          delete process.env['HOME'];
        } else {
          process.env['HOME'] = prevHome;
        }
        if (prevUserProfile === undefined) {
          delete process.env['USERPROFILE'];
        } else {
          process.env['USERPROFILE'] = prevUserProfile;
        }
        fs.rmSync(tempHome, { recursive: true, force: true });
      }
    });

    it('broadcasts agentCreated, agentClosed, and vnRosterSynced live over /ws without duplicates', async () => {
      const { app, port } = await createHttpServer({
        embedded: false,
        host: '127.0.0.1',
        port: 0,
        token: 'ws-test-token',
        store,
        packageRoot: path.join(tmpDir, 'pixel-office'),
      });

      const wsMessages: Array<Record<string, unknown>> = [];
      const socket = new WebSocket(`ws://127.0.0.1:${port}/ws?token=ws-test-token`, {
        headers: { Origin: `http://127.0.0.1:${port}` },
      });

      try {
        await new Promise<void>((resolve, reject) => {
          socket.once('open', resolve);
          socket.once('error', reject);
        });
        socket.on('message', (data: Buffer) => {
          wsMessages.push(JSON.parse(data.toString()) as Record<string, unknown>);
        });

        // 1. Add 2 roles via HTTP loopback endpoint
        const res1 = await fetch(`http://127.0.0.1:${port}/api/internal/roster-sync`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ roster: [SIX_CORE_PY_PAYLOAD[0], WEB_SEO_PY_PAYLOAD] }),
        });
        expect(res1.status).toBe(200);
        await new Promise((r) => setTimeout(r, 150));

        const createdMsgs = wsMessages.filter((m) => m.type === 'agentCreated');
        expect(createdMsgs).toHaveLength(2);
        const webSeoCreated = createdMsgs.find((m) => m.roleSlug === 'web-seo');
        expect(webSeoCreated?.visualProfile).toMatchObject({ seatUid: 'seat-module-15' });
        expect(wsMessages.some((m) => m.type === 'vnRosterSynced' && m.count === 2)).toBe(true);

        // 2. Remove web-seo via HTTP loopback endpoint -> exactly 1 agentClosed
        wsMessages.length = 0;
        const res2 = await fetch(`http://127.0.0.1:${port}/api/internal/roster-sync`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ roster: [SIX_CORE_PY_PAYLOAD[0]] }),
        });
        expect(res2.status).toBe(200);
        await new Promise((r) => setTimeout(r, 150));

        const closedMsgs = wsMessages.filter((m) => m.type === 'agentClosed');
        expect(closedMsgs).toHaveLength(1);
        expect(wsMessages.filter((m) => m.type === 'agentCreated')).toHaveLength(0);
        expect(wsMessages.some((m) => m.type === 'vnRosterSynced' && m.count === 1)).toBe(true);
      } finally {
        socket.terminate();
        await app.close();
      }
    });
  });
});
