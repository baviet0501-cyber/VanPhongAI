// typescript ~5.9 / pixel-office/server/__tests__/vnQuestionBridge.test.ts / vitest
import * as http from 'node:http';

import Fastify from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createAgentState } from '../src/agentState.js';
import { AgentStateStore } from '../src/agentStateStore.js';
import { registerVnOfficeBridgeRoutes } from '../src/vnOfficeBridge.js';

describe('vnOfficeBridge AskUserQuestion WS relay and binary asset proxy', () => {
  const serversToClose: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (serversToClose.length > 0) {
      const fn = serversToClose.pop();
      if (fn) await fn();
    }
  });

  it('broadcasts vnQuestionSync for loopback POST and rejects forwarded non-loopback requests', async () => {
    const store = new AgentStateStore();
    const leaderAgent = createAgentState({
      id: 2,
      sessionId: 'vn-staff-leader',
      projectDir: '/tmp/co',
      jsonlFile: '',
      isExternal: true,
      roleSlug: 'leader',
    });
    store.set(2, leaderAgent);
    const broadcastSpy = vi.spyOn(store, 'broadcast');

    const app = Fastify();
    registerVnOfficeBridgeRoutes(app, store, 'secret-token', {
      pythonBaseUrl: 'http://127.0.0.1:59998',
      workspaceRoot: '/tmp/co',
    });
    await app.ready();
    serversToClose.push(() => app.close());

    const resOk = await app.inject({
      method: 'POST',
      url: '/api/internal/questions-sync',
      remoteAddress: '127.0.0.1',
      payload: {
        event: 'pending',
        question: {
          question_id: 'q-101',
          role_slug: 'leader',
          role_title: 'Trưởng phòng',
          questions: [{ question: 'Duyệt chứ?', header: 'Duyệt', options: [{ label: 'Đồng ý' }, { label: 'Sửa' }], multiSelect: false }],
          status: 'pending',
        },
      },
    });
    expect(resOk.statusCode).toBe(200);
    expect(broadcastSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'vnQuestionSync',
        event: 'pending',
        agentId: 2,
      }),
    );

    const resSpoofed = await app.inject({
      method: 'POST',
      url: '/api/internal/questions-sync',
      remoteAddress: '127.0.0.1',
      headers: { 'x-forwarded-for': '203.0.113.99' },
      payload: { event: 'pending', question: { question_id: 'q-bad' } },
    });
    expect(resSpoofed.statusCode).toBe(403);
  });

  it('proxies binary /fonts/*, /media/*, and /api/v4/backup/download/* without UTF-8 corruption', async () => {
    const binaryPayload = Buffer.from([0x00, 0x01, 0xff, 0xfe, 0x50, 0x4b, 0x03, 0x04, 0x89, 0x50]);
    const upstream = http.createServer((req, res) => {
      if (req.url === '/fonts/BeVietnamPro-Regular.ttf') {
        res.writeHead(200, { 'Content-Type': 'font/ttf' });
        res.end(binaryPayload);
        return;
      }
      if (req.url === '/media/camp-1/banner.png') {
        res.writeHead(200, { 'Content-Type': 'image/png' });
        res.end(binaryPayload);
        return;
      }
      if (req.url === '/api/v4/backup/download/snap-01') {
        res.writeHead(200, {
          'Content-Type': 'application/zip',
          'Content-Disposition': 'attachment; filename="snap-01.zip"',
        });
        res.end(binaryPayload);
        return;
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', () => resolve()));
    const port = (upstream.address() as { port: number }).port;
    serversToClose.push(
      () => new Promise<void>((resolve) => upstream.close(() => resolve())),
    );

    const store = new AgentStateStore();
    const app = Fastify();
    registerVnOfficeBridgeRoutes(app, store, 'secret-token', {
      pythonBaseUrl: `http://127.0.0.1:${port}`,
      workspaceRoot: '/tmp/co',
    });
    await app.ready();
    serversToClose.push(() => app.close());

    const fontRes = await app.inject({ method: 'GET', url: '/fonts/BeVietnamPro-Regular.ttf' });
    expect(fontRes.statusCode).toBe(200);
    expect(fontRes.headers['content-type']).toContain('font/ttf');
    expect(Buffer.compare(fontRes.rawPayload, binaryPayload)).toBe(0);

    // Pixel font must NEVER be intercepted by the Python Core proxy (left to @fastify/static)
    const pixelFontRes = await app.inject({
      method: 'GET',
      url: '/fonts/FSPixelSansUnicode-Regular.ttf',
    });
    expect(pixelFontRes.statusCode).toBe(404);

    const mediaRes = await app.inject({ method: 'GET', url: '/media/camp-1/banner.png' });
    expect(mediaRes.statusCode).toBe(200);
    expect(mediaRes.headers['content-type']).toContain('image/png');
    expect(Buffer.compare(mediaRes.rawPayload, binaryPayload)).toBe(0);

    const zipRes = await app.inject({ method: 'GET', url: '/api/v4/backup/download/snap-01' });
    expect(zipRes.statusCode).toBe(200);
    expect(zipRes.headers['content-disposition']).toContain('snap-01.zip');
    expect(Buffer.compare(zipRes.rawPayload, binaryPayload)).toBe(0);
  });
});
