/**
 * Vietnamese Living AI Office Bridge (`vnOfficeBridge.ts`)
 * ========================================================
 * Connects the `pixel-agents` Fastify server (`:3100`) to:
 * 1. The Singleton Python FastAPI Core (`127.0.0.1:8080`) via `/api/v4/*` & `/api/overview`
 *    reverse-proxy routes so the browser SPA communicates over a single origin & port.
 * 2. The `0-Token` Choreography Loopback Endpoint (`POST /api/internal/choreography`)
 *    broadcasting real-time handoff walks, reverse peer-reviews, memory-cabinet lookups,
 *    and CEO Red-Lane alerts over `/ws` to all 2D & 3D clients.
 * 3. Canonical 9 Elite AI Staff seeding on fresh boot so all 9 Vietnamese departments
 *    appear immediately at their workstations in 2D Flat & 3D Voxel Diorama modes.
 */

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import * as path from 'path';

import { createAgentState } from './agentState.js';
import type { AgentStateStore } from './agentStateStore.js';
import { isLoopbackHost } from './wsAuth.js';

export interface CanonicalVnStaffSeed {
  readonly id: number;
  readonly slug: string;
  readonly agentName: string;
  readonly directoryName: string;
  readonly palette: number;
  readonly repeat: number;
  readonly seatId: string;
  readonly isTeamLead?: boolean;
}

export const NINE_ELITE_VN_STAFF_SEEDS: readonly CanonicalVnStaffSeed[] = [
  {
    id: 1,
    slug: 'chief-of-staff',
    agentName: '01. Trợ Lý Điều Hành',
    directoryName: 'Ban Điều Hành & Bàn CEO',
    palette: 0,
    repeat: 0,
    seatId: 'seat-staff-01',
    isTeamLead: true,
  },
  {
    id: 2,
    slug: 'market-researcher',
    agentName: '02. Nghiên Cứu',
    directoryName: 'Khối Tăng Trưởng',
    palette: 1,
    repeat: 0,
    seatId: 'seat-staff-02',
  },
  {
    id: 3,
    slug: 'content-studio-writer',
    agentName: '03. Content & Đa Kênh',
    directoryName: 'Khối Tăng Trưởng',
    palette: 2,
    repeat: 0,
    seatId: 'seat-staff-03',
  },
  {
    id: 4,
    slug: 'creative-media-producer',
    agentName: '04. Thiết Kế & Media',
    directoryName: 'Khối Tăng Trưởng',
    palette: 3,
    repeat: 0,
    seatId: 'seat-staff-04',
  },
  {
    id: 5,
    slug: 'ads-growth-optimizer',
    agentName: '05. Quảng Cáo',
    directoryName: 'Khối Tăng Trưởng',
    palette: 4,
    repeat: 0,
    seatId: 'seat-staff-05',
  },
  {
    id: 6,
    slug: 'offer-sales-copywriter',
    agentName: '06. SP & Copywriter',
    directoryName: 'Khối Doanh Thu',
    palette: 5,
    repeat: 0,
    seatId: 'seat-staff-06',
  },
  {
    id: 7,
    slug: 'sales-cskh-specialist',
    agentName: '07. Chốt Sale',
    directoryName: 'Khối Doanh Thu',
    palette: 0,
    repeat: 1,
    seatId: 'seat-staff-07',
  },
  {
    id: 8,
    slug: 'finance-roi-auditor',
    agentName: '08. Kế Toán & ROI',
    directoryName: 'Khối Vận Hành & Tech',
    palette: 1,
    repeat: 1,
    seatId: 'seat-staff-08',
  },
  {
    id: 9,
    slug: 'tech-payment-guardian',
    agentName: '09. Kỹ Thuật (Tech)',
    directoryName: 'Khối Vận Hành & Tech',
    palette: 2,
    repeat: 1,
    seatId: 'seat-staff-09',
  },
] as const;

export function seedNineEliteStaffIfEmpty(store: AgentStateStore, workspaceRoot: string): number {
  if (store.size > 0) return 0;
  if (process.env['AI_OFFICE_SEED_ROSTER'] === '0') return 0;

  let seeded = 0;
  for (const s of NINE_ELITE_VN_STAFF_SEEDS) {
    const deptDir = path.join(workspaceRoot, 'agents', s.slug);
    const agent = createAgentState({
      id: s.id,
      sessionId: `vn-staff-${s.slug}`,
      projectDir: deptDir,
      jsonlFile: path.join(deptDir, `${s.slug}.jsonl`),
      isExternal: false,
      hooksOnly: true,
      turnActive: s.id <= 4 || s.id === 6 || s.id === 9,
      directoryName: s.directoryName,
      teamName: s.isTeamLead ? 'VN AI Office' : undefined,
      agentName: s.agentName,
      isTeamLead: s.isTeamLead ?? false,
      leadAgentId: undefined,
      palette: s.palette,
      repeat: s.repeat,
      seatId: s.seatId,
      contextTokens: 18_500 + s.id * 3_200,
      maxContextTokens: 200_000,
      contextReported: true,
    });
    store.set(s.id, agent);
    seeded++;
  }
  store.nextAgentId.current = Math.max(store.nextAgentId.current, 10);
  return seeded;
}

const PROXIED_PREFIXES = [
  '/api/v4/',
  '/api/overview',
  '/api/decisions',
  '/api/memory/',
  '/api/qa/',
  '/api/coaching/',
  '/api/security/',
  '/api/sales/',
] as const;

function isProxiedPath(url: string): boolean {
  return PROXIED_PREFIXES.some((prefix) => url === prefix || url.startsWith(prefix));
}

export function registerVnOfficeBridgeRoutes(
  app: FastifyInstance,
  store: AgentStateStore,
  serverToken: string,
): void {
  const pythonBaseUrl = (process.env['AI_OFFICE_PYTHON_URL'] ?? 'http://127.0.0.1:8080').replace(
    /\/+$/,
    '',
  );

  // 1. One-time URL token -> HttpOnly session cookie exchange for VPS browsers
  app.post('/api/auth/session-cookie', async (request: FastifyRequest, reply: FastifyReply) => {
    const body = (request.body ?? {}) as { token?: string };
    const provided = typeof body.token === 'string' ? body.token : '';
    if (!provided || provided !== serverToken) {
      reply.code(401).send({ ok: false, error: 'Invalid server token' });
      return;
    }
    const isHttps = request.headers['x-forwarded-proto'] === 'https';
    const cookieAttrs = [
      `pa_session=${encodeURIComponent(serverToken)}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Strict',
      'Max-Age=2592000',
      ...(isHttps ? ['Secure'] : []),
    ];
    reply.header('Set-Cookie', cookieAttrs.join('; '));
    reply.send({ ok: true });
  });

  // 2. Loopback-only 0-Token Choreography Receiver from Python FastAPI Core
  app.post('/api/internal/choreography', async (request: FastifyRequest, reply: FastifyReply) => {
    const remoteIp = request.ip ?? '';
    if (!isLoopbackHost(remoteIp) && remoteIp !== '127.0.0.1' && remoteIp !== '::1') {
      reply.code(403).send({ ok: false, error: 'Loopback only' });
      return;
    }
    const event = (request.body ?? {}) as Record<string, unknown>;
    store.broadcast({
      type: 'vnChoreography',
      event,
    });
    reply.send({ ok: true });
  });

  // 3. Seamless Reverse Proxy for `/api/v4/*` and `/api/*` Python Core routes
  app.route({
    method: ['GET', 'POST', 'PUT', 'DELETE'],
    url: '/api/*',
    handler: async (request: FastifyRequest, reply: FastifyReply) => {
      const rawUrl = request.raw.url ?? request.url;
      if (!isProxiedPath(rawUrl)) {
        reply.code(404).send({ ok: false, error: 'Unknown API endpoint' });
        return;
      }
      const targetUrl = `${pythonBaseUrl}${rawUrl}`;
      try {
        const headers: Record<string, string> = {};
        const ct = request.headers['content-type'];
        if (typeof ct === 'string') headers['content-type'] = ct;
        const auth = request.headers['authorization'];
        if (typeof auth === 'string') headers['authorization'] = auth;
        const sepaySig = request.headers['x-sepay-signature'];
        if (typeof sepaySig === 'string') headers['x-sepay-signature'] = sepaySig;

        const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
        const bodyPayload =
          hasBody && request.body !== undefined
            ? typeof request.body === 'string'
              ? request.body
              : JSON.stringify(request.body)
            : undefined;

        const upstream = await fetch(targetUrl, {
          method: request.method,
          headers,
          body: bodyPayload,
        });
        const respText = await upstream.text();
        const upstreamCt = upstream.headers.get('content-type') ?? 'application/json; charset=utf-8';
        reply.code(upstream.status).header('content-type', upstreamCt).send(respText);
      } catch (err) {
        reply.code(502).send({
          ok: false,
          error: 'Python AI Office Core (:8080) unavailable',
          detail: err instanceof Error ? err.message : String(err),
        });
      }
    },
  });
}
