import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { docEbookQua01 } from "../doi/ebook.js";
import type { MausBotRoutineCreateBody } from "../doi/lich.js";
import type { CaiDoiWriterLike } from "../office3d/server/cai-doi.js";
import type { MausBotWireBot } from "../office3d/server/mausbot-bridge.js";
import {
  MausBotWriter,
  type MausBotModelOption,
  type MausBotRoutineRecord,
  type TeamApplyResult
} from "../office3d/server/mausbot-ghi.js";
import {
  TOKEN_HEADER,
  createOffice3dServer,
  type OfficeBusEvent,
  type RunningOffice3dServer
} from "../office3d/server/server.js";
import { taoBoNao } from "../scripts/bo-nao-tao.js";

function validInterviewBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    business: "Xưởng Nhựa Tiến Phát",
    sanPham: "Hộp đựng thực phẩm cao cấp",
    khach: "Mẹ bỉm 25-40 tuổi quan tâm an toàn thực phẩm",
    nganSachQuangCao: "300.000đ/ngày",
    mucDungQuangCao: "600.000đ",
    gioLamViec: { batDau: "08:00", ketThuc: "20:00" },
    gioSoatDoi: "20:00",
    gioDocSoQuangCao: "09:00",
    model: "claude/claude-sonnet-5",
    capNhatChiDan: false,
    ...overrides
  };
}

describe("[C4] office3d/server/cai-doi.ts & cai-doi UI", () => {
  const servers: RunningOffice3dServer[] = [];
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      const s = servers.pop();
      if (s) await s.close();
    }
    while (tempDirs.length > 0) {
      const d = tempDirs.pop();
      if (d) await fs.rm(d, { recursive: true, force: true });
    }
  });

  async function setupTestEnv(options: {
    existingBots?: MausBotWireBot[];
    existingRoutines?: MausBotRoutineRecord[];
    nowMs?: () => number;
  } = {}) {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-c4-"));
    tempDirs.push(tmpRoot);

    await fs.cp(path.join(process.cwd(), "ebook"), path.join(tmpRoot, "ebook"), {
      recursive: true
    });
    await fs.cp(path.join(process.cwd(), "mau-bo-nao"), path.join(tmpRoot, "mau-bo-nao"), {
      recursive: true
    });

    const boNaoDir = path.join(tmpRoot, "bo-nao");
    await taoBoNao({ rootDir: tmpRoot, targetDir: boNaoDir });
    const tokenFile = path.join(tmpRoot, "data", "mausbot.token");
    await fs.mkdir(path.dirname(tokenFile), { recursive: true });
    await fs.writeFile(tokenFile, "fake-token-c4", "utf8");

    await fs.mkdir(path.join(tmpRoot, "workspace"), { recursive: true });
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "vanphongai.config.json"),
      JSON.stringify({
        mausbot: { enabled: true, port: 8799, tokenFile },
        boNao: { dir: boNaoDir }
      }),
      "utf8"
    );

    let bots: MausBotWireBot[] = options.existingBots ? [...options.existingBots] : [];
    const routines: MausBotRoutineRecord[] = options.existingRoutines
      ? [...options.existingRoutines]
      : [];
    const applyCalls: Array<{ file: string; dryRun: boolean; payload: Record<string, unknown> }> = [];
    const createdRoutines: MausBotRoutineCreateBody[] = [];

    const ebook = await docEbookQua01(tmpRoot);
    let nowValue = 1_764_300_000_000; // fixed baseline UTC

    const writer: CaiDoiWriterLike = {
      docBot: async () => bots,
      docBotMoi: async () => bots,
      docModel: async (): Promise<MausBotModelOption[]> => [
        {
          id: "claude/claude-sonnet-5",
          instanceId: "claude",
          modelId: "claude-sonnet-5",
          label: "Claude · Sonnet 5",
          engineName: "Claude",
          available: true,
          isDefault: true
        }
      ],
      docLich: async () => routines,
      teamApply: async (file, opts): Promise<TeamApplyResult> => {
        const parsed = JSON.parse(await fs.readFile(file, "utf8")) as Record<string, unknown>;
        applyCalls.push({ file, dryRun: opts.dryRun, payload: parsed });
        if (!opts.dryRun && bots.length === 0) {
          bots = ebook.hoSo.map((h) => ({
            id: `bot-${h.so}`,
            threadId: `t-${h.so}`,
            name: h.vai
          }));
        }
        return {
          ok: true,
          dryRun: opts.dryRun,
          file,
          plan: ['bot "Trợ lý điều hành": create'],
          created: opts.dryRun ? 0 : ebook.hoSo.length,
          changed: 0,
          unchanged: 0,
          deleted: 0,
          applied: !opts.dryRun,
          writes: opts.dryRun ? 0 : ebook.hoSo.length,
          warnings: []
        };
      },
      taoLich: async (input) => {
        createdRoutines.push(input);
        const rec: MausBotRoutineRecord = {
          id: `r-${createdRoutines.length}`,
          name: input.name,
          botId: input.botId,
          enabled: input.enabled
        };
        routines.push(rec);
        return rec;
      }
    };

    const srv = await createOffice3dServer({
      rootDir: tmpRoot,
      port: 0,
      uiDir: path.join(process.cwd(), "office3d", "ui"),
      threeDir: path.join(process.cwd(), "node_modules", "three"),
      enableMausBotBridge: false,
      enableBoNaoBackup: false,
      caiDoiOptions: {
        writer,
        now: () => new Date(options.nowMs ? options.nowMs() : nowValue)
      }
    });
    servers.push(srv);

    return {
      tmpRoot,
      boNaoDir,
      srv,
      applyCalls,
      createdRoutines,
      setNowMs: (ms: number) => {
        nowValue = ms;
      }
    };
  }

  function postWithHeaders(
    port: number,
    urlPath: string,
    bodyStr: string,
    headers: Record<string, string | undefined>
  ): Promise<{ status: number; json: Record<string, unknown> }> {
    return new Promise((resolve, reject) => {
      const cleanHeaders: Record<string, string> = {};
      for (const [k, v] of Object.entries(headers)) {
        if (v !== undefined) cleanHeaders[k] = v;
      }
      const req = http.request(
        {
          host: "127.0.0.1",
          port,
          method: "POST",
          path: urlPath,
          headers: cleanHeaders
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (c: Buffer) => chunks.push(c));
          res.on("end", () => {
            resolve({
              status: res.statusCode ?? 0,
              json: JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>
            });
          });
        }
      );
      req.on("error", reject);
      req.write(bodyStr);
      req.end();
    });
  }

  it("rejects POST requests missing Origin, mismatched Origin, missing X-VanPhongAI: 1, or wrong Content-Type (403)", async () => {
    const { srv } = await setupTestEnv();
    const baseHeaders = {
      Host: `127.0.0.1:${srv.port}`,
      Origin: `http://127.0.0.1:${srv.port}`,
      [TOKEN_HEADER]: srv.token,
      "X-VanPhongAI": "1",
      "Content-Type": "application/json"
    };
    const payload = JSON.stringify(validInterviewBody());

    // Missing Origin
    expect(
      (
        await postWithHeaders(srv.port, "/api/cai-doi/xem-truoc", payload, {
          ...baseHeaders,
          Origin: undefined
        })
      ).status
    ).toBe(403);

    // Wrong Origin
    expect(
      (
        await postWithHeaders(srv.port, "/api/cai-doi/xem-truoc", payload, {
          ...baseHeaders,
          Origin: "http://evil.example:4173"
        })
      ).status
    ).toBe(403);

    // Missing X-VanPhongAI: 1
    expect(
      (
        await postWithHeaders(srv.port, "/api/cai-doi/xem-truoc", payload, {
          ...baseHeaders,
          "X-VanPhongAI": undefined
        })
      ).status
    ).toBe(403);

    // Wrong Content-Type
    expect(
      (
        await postWithHeaders(srv.port, "/api/cai-doi/xem-truoc", payload, {
          ...baseHeaders,
          "Content-Type": "text/plain"
        })
      ).status
    ).toBe(403);
  });

  it("blocks /api/cai-doi/cai without preview, when preview > 10m old, or when team file SHA changed", async () => {
    let fakeNow = 1_764_300_000_000;
    const { tmpRoot, srv } = await setupTestEnv({ nowMs: () => fakeNow });

    const headers = {
      Host: `127.0.0.1:${srv.port}`,
      Origin: `http://127.0.0.1:${srv.port}`,
      [TOKEN_HEADER]: srv.token,
      "X-VanPhongAI": "1",
      "Content-Type": "application/json"
    };

    // 1. No preview yet
    const noPrev = await postWithHeaders(
      srv.port,
      "/api/cai-doi/cai",
      JSON.stringify({ teamFileSha256: "abc" }),
      headers
    );
    expect(noPrev.status).toBe(400);

    // 2. Preview created, then > 10 minutes pass
    const prevRes = await postWithHeaders(
      srv.port,
      "/api/cai-doi/xem-truoc",
      JSON.stringify(validInterviewBody()),
      headers
    );
    expect(prevRes.status).toBe(200);
    const sha = String(prevRes.json.teamFileSha256);

    fakeNow += 10 * 60_000 + 1;
    const expiredRes = await postWithHeaders(
      srv.port,
      "/api/cai-doi/cai",
      JSON.stringify({ teamFileSha256: sha }),
      headers
    );
    expect(expiredRes.status).toBe(400);

    // 3. Fresh preview, then disk team file modified
    const prevRes2 = await postWithHeaders(
      srv.port,
      "/api/cai-doi/xem-truoc",
      JSON.stringify(validInterviewBody()),
      headers
    );
    const sha2 = String(prevRes2.json.teamFileSha256);
    await fs.appendFile(
      path.join(tmpRoot, "workspace", "doi", "ban-sinh", "vanphongai-doi.json"),
      "\n",
      "utf8"
    );
    const tamperedRes = await postWithHeaders(
      srv.port,
      "/api/cai-doi/cai",
      JSON.stringify({ teamFileSha256: sha2 }),
      headers
    );
    expect(tamperedRes.status).toBe(400);
  });

  it("re-install omits approval & model for existing bots (and soul/skills unless capNhatChiDan=true), skips duplicate schedules, logs Quyet-dinh.md, and emits cai_doi", async () => {
    const ebook = await docEbookQua01(process.cwd());
    const existingBots: MausBotWireBot[] = ebook.hoSo.map((h) => ({
      id: `existing-${h.so}`,
      threadId: `t-${h.so}`,
      name: h.vai
    }));

    // Seed 1 duplicate routine by name
    const existingRoutines: MausBotRoutineRecord[] = [
      {
        id: "r-dup",
        name: "VanPhongAI · Tổng kết 21:00",
        botId: "existing-1",
        enabled: true
      }
    ];

    const { boNaoDir, srv, applyCalls, createdRoutines } = await setupTestEnv({
      existingBots,
      existingRoutines
    });

    const events: OfficeBusEvent[] = [];
    const unsub = srv.eventBus.subscribe((e) => events.push(e));
    const headers = {
      Host: `127.0.0.1:${srv.port}`,
      Origin: `http://127.0.0.1:${srv.port}`,
      [TOKEN_HEADER]: srv.token,
      "X-VanPhongAI": "1",
      "Content-Type": "application/json"
    };

    try {
      // Case A: capNhatChiDan=false -> existing bots send NO approval, NO model, NO soul, NO skills
      const prevA = await postWithHeaders(
        srv.port,
        "/api/cai-doi/xem-truoc",
        JSON.stringify(validInterviewBody({ capNhatChiDan: false })),
        headers
      );
      expect(prevA.status).toBe(200);
      expect((prevA.json.lichSeTao as unknown[]).length).toBe(4);
      expect((prevA.json.lichDaCo as unknown[]).length).toBe(1);

      const dryBotsA = applyCalls[0]!.payload.bots as Array<Record<string, unknown>>;
      expect(dryBotsA).toHaveLength(11);
      for (const b of dryBotsA) {
        expect(b.computer).toBeUndefined();
        expect(b.approval).toBeUndefined();
        expect(b.model).toBeUndefined();
        expect(b.soul).toBeUndefined();
        expect(b.skills).toBeUndefined();
      }

      // Case B: capNhatChiDan=true -> existing bots send soul & skills, still NO computer, approval, or model
      const prevB = await postWithHeaders(
        srv.port,
        "/api/cai-doi/xem-truoc",
        JSON.stringify(validInterviewBody({ capNhatChiDan: true })),
        headers
      );
      expect(prevB.status).toBe(200);
      const dryBotsB = applyCalls[1]!.payload.bots as Array<Record<string, unknown>>;
      for (const b of dryBotsB) {
        expect(b.computer).toBeUndefined();
        expect(b.approval).toBeUndefined();
        expect(b.model).toBeUndefined();
        expect(b.soul).toBeDefined();
        expect(b.skills).toBeDefined();
      }

      const installRes = await postWithHeaders(
        srv.port,
        "/api/cai-doi/cai",
        JSON.stringify({ teamFileSha256: prevB.json.teamFileSha256 }),
        headers
      );
      expect(installRes.status).toBe(200);
      expect(installRes.json.soLichTao).toBe(4);
      expect(installRes.json.soLichBoQua).toBe(1);
      expect(installRes.json.soLichDangBat).toBe(0);

      // Duplicate schedule was skipped, 4 new routines created all with enabled=false
      expect(createdRoutines).toHaveLength(4);
      expect(createdRoutines.map((r) => r.name)).not.toContain("VanPhongAI · Tổng kết 21:00");
      expect(createdRoutines.every((r) => r.enabled === false)).toBe(true);

      // Decision logged into bo-nao/3-Kien-thuc/Quyet-dinh.md
      const quyetDinhText = await fs.readFile(
        path.join(boNaoDir, "3-Kien-thuc", "Quyet-dinh.md"),
        "utf8"
      );
      expect(quyetDinhText).toContain("— Chủ cài đội: 11 bot, 4 lịch (0 đang bật)");

      // SSE event cai_doi emitted
      const caiDoiEvent = events.find((e) => e.type === "cai_doi");
      expect(caiDoiEvent).toBeDefined();
      expect(caiDoiEvent!.payload).toMatchObject({
        soBot: 11,
        soLichTao: 4,
        soLichBoQua: 1,
        soLichDangBat: 0
      });

      // Serve /cai-doi.html with injected vanphongai-token & status endpoint 200
      const pageRes = await fetch(`${srv.baseUrl}/cai-doi.html`);
      expect(pageRes.status).toBe(200);
      const html = await pageRes.text();
      expect(html).toContain(`<meta name="vanphongai-token" content="${srv.token}" />`);
      expect(html).toContain('href="/"');

      const statusRes = await fetch(`${srv.baseUrl}/api/cai-doi/trang-thai`);
      expect(statusRes.status).toBe(200);
      const statusJson = (await statusRes.json()) as {
        nenMong?: { noiDung?: string };
        lichChoChuViet?: unknown[];
        vaiTro?: unknown[];
      };
      expect(statusJson.vaiTro).toHaveLength(11);
      expect(statusJson.lichChoChuViet).toHaveLength(5);
      expect(statusJson.nenMong?.noiDung).toContain("Chưa xây xong nền móng");
    } finally {
      unsub();
    }
  });

  it("[S1] creates all 5 schedules via docBotMoi even when SSE getBots returns empty []", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-s1-http-"));
    tempDirs.push(tmpRoot);

    await fs.cp(path.join(process.cwd(), "ebook"), path.join(tmpRoot, "ebook"), { recursive: true });
    await fs.cp(path.join(process.cwd(), "mau-bo-nao"), path.join(tmpRoot, "mau-bo-nao"), {
      recursive: true
    });
    const boNaoDir = path.join(tmpRoot, "bo-nao");
    await taoBoNao({ rootDir: tmpRoot, targetDir: boNaoDir });
    const tokenFile = path.join(tmpRoot, "data", "mausbot.token");
    await fs.mkdir(path.dirname(tokenFile), { recursive: true });
    const secretToken = "tok_s1_live_test";
    await fs.writeFile(tokenFile, secretToken, "utf8");

    const ebook = await docEbookQua01(tmpRoot);
    let botsOnMaus: MausBotWireBot[] = [];
    const routinesOnMaus: Array<Record<string, unknown>> = [];

    const fakeMaus = http.createServer(async (req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (url.pathname === "/api/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ app: "openmausbot" }));
        return;
      }
      if (url.pathname === "/api/bots") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ bots: botsOnMaus }));
        return;
      }
      if (url.pathname === "/api/routines") {
        if (req.headers.authorization !== `Bearer ${secretToken}`) {
          res.writeHead(401).end();
          return;
        }
        if (req.method === "GET") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ routines: routinesOnMaus }));
          return;
        }
        if (req.method === "POST") {
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
          const made = { id: `r-${routinesOnMaus.length + 1}`, ...body };
          routinesOnMaus.push(made);
          res.writeHead(201, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ routine: made }));
          return;
        }
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => fakeMaus.listen(0, "127.0.0.1", resolve));
    const mausPort = (fakeMaus.address() as AddressInfo).port;
    servers.push({
      close: async () => {
        fakeMaus.closeAllConnections();
        await new Promise<void>((resolve) => fakeMaus.close(() => resolve()));
      }
    } as unknown as RunningOffice3dServer);

    const fixtureCli = path.resolve(process.cwd(), "tests", "fixtures", "fake-openmausbot-cli.mjs");
    await fs.mkdir(path.join(tmpRoot, "workspace"), { recursive: true });
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "vanphongai.config.json"),
      JSON.stringify({
        mausbot: { enabled: true, port: mausPort, cli: ["node", fixtureCli], tokenFile },
        boNao: { dir: boNaoDir }
      }),
      "utf8"
    );

    const realWriter = new MausBotWriter({
      config: {
        mausbot: { enabled: true, port: mausPort, cli: ["node", fixtureCli], tokenFile },
        boNao: { dir: boNaoDir }
      },
      candidatePorts: [mausPort],
      // Simulates stale/empty SSE bridge cache
      getBots: () => []
    });

    // Spy teamApply to populate botsOnMaus only on real apply (as OpenMausBot does)
    const wrappedWriter: CaiDoiWriterLike = {
      docBot: () => realWriter.docBot(),
      docBotMoi: () => realWriter.docBotMoi(),
      docModel: () => realWriter.docModel(),
      docLich: () => realWriter.docLich(),
      taoLich: (input) => realWriter.taoLich(input),
      teamApply: async (file, opts) => {
        const out = await realWriter.teamApply(file, opts);
        if (!opts.dryRun) {
          botsOnMaus = ebook.hoSo.map((h) => ({
            id: `http-bot-${h.so}`,
            threadId: `t-${h.so}`,
            name: h.vai
          }));
        }
        return out;
      }
    };

    const srv = await createOffice3dServer({
      rootDir: tmpRoot,
      port: 0,
      uiDir: path.join(process.cwd(), "office3d", "ui"),
      threeDir: path.join(process.cwd(), "node_modules", "three"),
      enableMausBotBridge: false,
      enableBoNaoBackup: false,
      caiDoiOptions: {
        writer: wrappedWriter,
        botRetryAttempts: 5,
        botRetryDelayMs: 5
      }
    });
    servers.push(srv);

    const headers = {
      Host: `127.0.0.1:${srv.port}`,
      Origin: `http://127.0.0.1:${srv.port}`,
      [TOKEN_HEADER]: srv.token,
      "X-VanPhongAI": "1",
      "Content-Type": "application/json"
    };

    const prevRes = await postWithHeaders(
      srv.port,
      "/api/cai-doi/xem-truoc",
      JSON.stringify(validInterviewBody()),
      headers
    );
    expect(prevRes.status).toBe(200);

    const caiRes = await postWithHeaders(
      srv.port,
      "/api/cai-doi/cai",
      JSON.stringify({ teamFileSha256: prevRes.json.teamFileSha256 }),
      headers
    );
    expect(caiRes.status).toBe(200);
    expect(caiRes.json.soLichTao).toBe(5);
    expect(routinesOnMaus).toHaveLength(5);
  });

  it("[S1] retries docBotMoi when bots are initially missing and succeeds once all appear", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-s1-retry-"));
    tempDirs.push(tmpRoot);

    await fs.cp(path.join(process.cwd(), "ebook"), path.join(tmpRoot, "ebook"), { recursive: true });
    await fs.cp(path.join(process.cwd(), "mau-bo-nao"), path.join(tmpRoot, "mau-bo-nao"), {
      recursive: true
    });
    const boNaoDir = path.join(tmpRoot, "bo-nao");
    await taoBoNao({ rootDir: tmpRoot, targetDir: boNaoDir });
    const tokenFile = path.join(tmpRoot, "data", "mausbot.token");
    await fs.mkdir(path.dirname(tokenFile), { recursive: true });
    await fs.writeFile(tokenFile, "tok-s1-retry", "utf8");
    await fs.mkdir(path.join(tmpRoot, "workspace"), { recursive: true });
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "vanphongai.config.json"),
      JSON.stringify({ mausbot: { enabled: true, port: 8799, tokenFile }, boNao: { dir: boNaoDir } }),
      "utf8"
    );

    const ebook = await docEbookQua01(tmpRoot);
    let docBotMoiCalls = 0;
    const createdRoutines: MausBotRoutineCreateBody[] = [];

    const writer: CaiDoiWriterLike = {
      docBot: async () => [],
      docBotMoi: async () => {
        docBotMoiCalls += 1;
        // 1st call: preview (no bots yet); 2nd call: right after apply (only Chief); 3rd call: all 11 ready
        if (docBotMoiCalls <= 1) return [];
        if (docBotMoiCalls === 2) {
          return [{ id: "b-1", threadId: "t-1", name: "Trợ lý điều hành" }];
        }
        return ebook.hoSo.map((h) => ({ id: `b-${h.so}`, threadId: `t-${h.so}`, name: h.vai }));
      },
      docModel: async () => [],
      docLich: async () => [],
      teamApply: async (file, opts) => ({
        ok: true,
        dryRun: opts.dryRun,
        file,
        plan: ["ok"],
        created: opts.dryRun ? 0 : 11,
        changed: 0,
        unchanged: 0,
        deleted: 0,
        applied: !opts.dryRun,
        writes: opts.dryRun ? 0 : 11,
        warnings: []
      }),
      taoLich: async (input) => {
        createdRoutines.push(input);
        return {
          id: `r-${createdRoutines.length}`,
          name: input.name,
          botId: input.botId,
          enabled: input.enabled
        };
      }
    };

    const srv = await createOffice3dServer({
      rootDir: tmpRoot,
      port: 0,
      uiDir: path.join(process.cwd(), "office3d", "ui"),
      threeDir: path.join(process.cwd(), "node_modules", "three"),
      enableMausBotBridge: false,
      enableBoNaoBackup: false,
      caiDoiOptions: {
        writer,
        botRetryAttempts: 5,
        botRetryDelayMs: 5
      }
    });
    servers.push(srv);

    const headers = {
      Host: `127.0.0.1:${srv.port}`,
      Origin: `http://127.0.0.1:${srv.port}`,
      [TOKEN_HEADER]: srv.token,
      "X-VanPhongAI": "1",
      "Content-Type": "application/json"
    };

    const prevRes = await postWithHeaders(
      srv.port,
      "/api/cai-doi/xem-truoc",
      JSON.stringify(validInterviewBody()),
      headers
    );
    expect(prevRes.status).toBe(200);

    const caiRes = await postWithHeaders(
      srv.port,
      "/api/cai-doi/cai",
      JSON.stringify({ teamFileSha256: prevRes.json.teamFileSha256 }),
      headers
    );
    expect(caiRes.status).toBe(200);
    expect(docBotMoiCalls).toBe(3);
    expect(createdRoutines).toHaveLength(5);
  });

  it("[S1] returns partial progress instructions and still writes Quyet-dinh.md when bots stay missing after retries", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-s1-partial-"));
    tempDirs.push(tmpRoot);

    await fs.cp(path.join(process.cwd(), "ebook"), path.join(tmpRoot, "ebook"), { recursive: true });
    await fs.cp(path.join(process.cwd(), "mau-bo-nao"), path.join(tmpRoot, "mau-bo-nao"), {
      recursive: true
    });
    const boNaoDir = path.join(tmpRoot, "bo-nao");
    await taoBoNao({ rootDir: tmpRoot, targetDir: boNaoDir });
    const tokenFile = path.join(tmpRoot, "data", "mausbot.token");
    await fs.mkdir(path.dirname(tokenFile), { recursive: true });
    await fs.writeFile(tokenFile, "tok-s1-partial", "utf8");
    await fs.mkdir(path.join(tmpRoot, "workspace"), { recursive: true });
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "vanphongai.config.json"),
      JSON.stringify({ mausbot: { enabled: true, port: 8799, tokenFile }, boNao: { dir: boNaoDir } }),
      "utf8"
    );

    const createdRoutines: MausBotRoutineCreateBody[] = [];
    let docBotMoiCalls = 0;

    const writer: CaiDoiWriterLike = {
      docBot: async () => [],
      docBotMoi: async () => {
        docBotMoiCalls += 1;
        // Preview (1st) -> empty; After apply (2nd..7th) -> only Chief exists (missing Nghiên cứu thị trường & Quảng cáo -> 3/5 created)
        if (docBotMoiCalls === 1) return [];
        return [{ id: "b-chief", threadId: "t-1", name: "Trợ lý điều hành" }];
      },
      docModel: async () => [],
      docLich: async () => [],
      teamApply: async (file, opts) => ({
        ok: true,
        dryRun: opts.dryRun,
        file,
        plan: ["ok"],
        created: opts.dryRun ? 0 : 11,
        changed: 0,
        unchanged: 0,
        deleted: 0,
        applied: !opts.dryRun,
        writes: opts.dryRun ? 0 : 11,
        warnings: []
      }),
      taoLich: async (input) => {
        createdRoutines.push(input);
        return {
          id: `r-${createdRoutines.length}`,
          name: input.name,
          botId: input.botId,
          enabled: input.enabled
        };
      }
    };

    const srv = await createOffice3dServer({
      rootDir: tmpRoot,
      port: 0,
      uiDir: path.join(process.cwd(), "office3d", "ui"),
      threeDir: path.join(process.cwd(), "node_modules", "three"),
      enableMausBotBridge: false,
      enableBoNaoBackup: false,
      caiDoiOptions: {
        writer,
        botRetryAttempts: 5,
        botRetryDelayMs: 5
      }
    });
    servers.push(srv);

    const headers = {
      Host: `127.0.0.1:${srv.port}`,
      Origin: `http://127.0.0.1:${srv.port}`,
      [TOKEN_HEADER]: srv.token,
      "X-VanPhongAI": "1",
      "Content-Type": "application/json"
    };

    const prevRes = await postWithHeaders(
      srv.port,
      "/api/cai-doi/xem-truoc",
      JSON.stringify(validInterviewBody()),
      headers
    );
    expect(prevRes.status).toBe(200);

    const caiRes = await postWithHeaders(
      srv.port,
      "/api/cai-doi/cai",
      JSON.stringify({ teamFileSha256: prevRes.json.teamFileSha256 }),
      headers
    );
    expect(caiRes.status).toBe(500);
    expect(caiRes.json.ok).toBe(false);
    expect(String(caiRes.json.error)).toContain(
      "Đội đã cài; đã tạo 3/5 lịch; bấm Xem trước rồi Cài đội lại để tạo nốt (lịch đã có sẽ được bỏ qua)"
    );
    expect(docBotMoiCalls).toBe(7); // 1 preview + 1 initial + 5 retries
    expect(createdRoutines).toHaveLength(3);

    const quyetDinhText = await fs.readFile(
      path.join(boNaoDir, "3-Kien-thuc", "Quyet-dinh.md"),
      "utf8"
    );
    expect(quyetDinhText).toContain("— Chủ cài đội: 11 bot, 3 lịch (0 đang bật)");
  });

  it("[D1] preview shows rename notice & was: 'MausBot' when only MausBot exists, and warns without was when both exist", async () => {
    // Subcase A: Only "MausBot" exists -> fake CLI dry-run shows rename line & Vietnamese notice
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-d1-preview-"));
    tempDirs.push(tmpRoot);
    await fs.cp(path.join(process.cwd(), "ebook"), path.join(tmpRoot, "ebook"), { recursive: true });
    await fs.cp(path.join(process.cwd(), "mau-bo-nao"), path.join(tmpRoot, "mau-bo-nao"), {
      recursive: true
    });
    const boNaoDir = path.join(tmpRoot, "bo-nao");
    await taoBoNao({ rootDir: tmpRoot, targetDir: boNaoDir });
    const tokenFile = path.join(tmpRoot, "data", "mausbot.token");
    await fs.mkdir(path.dirname(tokenFile), { recursive: true });
    await fs.writeFile(tokenFile, "tok-d1-preview", "utf8");

    const fakeMaus = http.createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (url.pathname === "/api/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ app: "openmausbot" }));
        return;
      }
      if (url.pathname === "/api/bots") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            bots: [{ id: "b-maus", threadId: "t-maus", name: "MausBot", defaultBot: true }]
          })
        );
        return;
      }
      if (url.pathname === "/api/routines") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ routines: [] }));
        return;
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => fakeMaus.listen(0, "127.0.0.1", resolve));
    const mausPort = (fakeMaus.address() as AddressInfo).port;
    servers.push({
      close: async () => {
        fakeMaus.closeAllConnections();
        await new Promise<void>((resolve) => fakeMaus.close(() => resolve()));
      }
    } as unknown as RunningOffice3dServer);

    const fixtureCli = path.resolve(process.cwd(), "tests", "fixtures", "fake-openmausbot-cli.mjs");
    await fs.mkdir(path.join(tmpRoot, "workspace"), { recursive: true });
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "vanphongai.config.json"),
      JSON.stringify({
        mausbot: { enabled: true, port: mausPort, cli: ["node", fixtureCli], tokenFile },
        boNao: { dir: boNaoDir }
      }),
      "utf8"
    );

    const writer = new MausBotWriter({
      config: {
        mausbot: { enabled: true, port: mausPort, cli: ["node", fixtureCli], tokenFile },
        boNao: { dir: boNaoDir }
      },
      candidatePorts: [mausPort]
    });

    const srvRename = await createOffice3dServer({
      rootDir: tmpRoot,
      port: 0,
      uiDir: path.join(process.cwd(), "office3d", "ui"),
      threeDir: path.join(process.cwd(), "node_modules", "three"),
      enableMausBotBridge: false,
      enableBoNaoBackup: false,
      caiDoiOptions: { writer }
    });
    servers.push(srvRename);

    const headersRename = {
      Host: `127.0.0.1:${srvRename.port}`,
      Origin: `http://127.0.0.1:${srvRename.port}`,
      [TOKEN_HEADER]: srvRename.token,
      "X-VanPhongAI": "1",
      "Content-Type": "application/json"
    };

    const prevRename = await postWithHeaders(
      srvRename.port,
      "/api/cai-doi/xem-truoc",
      JSON.stringify(validInterviewBody()),
      headersRename
    );
    expect(prevRename.status).toBe(200);
    expect(prevRename.json.doiTenMausBot).toBe(true);
    expect(prevRename.json.plan).toContain(
      'Đổi tên "MausBot" → "Trợ lý điều hành" (giữ nguyên lịch sử chat)'
    );
    expect(prevRename.json.plan).toContain('bot "Trợ lý điều hành": update renamed from "MausBot"');
    expect(prevRename.json.warnings).toEqual([]);

    const teamFileDisk = JSON.parse(
      await fs.readFile(path.join(tmpRoot, "workspace", "doi", "ban-sinh", "vanphongai-doi.json"), "utf8")
    ) as { bots: Array<Record<string, unknown>> };
    const chiefDisk = teamFileDisk.bots.find((b) => b.name === "Trợ lý điều hành")!;
    expect(chiefDisk.was).toBe("MausBot");
    expect(chiefDisk.soul).toBeDefined();
    expect(chiefDisk.skills).toBeDefined();
    expect(chiefDisk.model).toBe("claude/claude-sonnet-5");
    expect(chiefDisk.approval).toBe("ask");
    expect(chiefDisk.computer).toBe("off");

    // Subcase B: Both "MausBot" and "Trợ lý điều hành" exist -> NO was, Vietnamese warning present
    const envBoth = await setupTestEnv({
      existingBots: [
        { id: "b-maus", threadId: "t-maus", name: "MausBot", defaultBot: true },
        { id: "b-chief", threadId: "t-chief", name: "Trợ lý điều hành", chiefOfStaff: true }
      ]
    });
    const headersBoth = {
      Host: `127.0.0.1:${envBoth.srv.port}`,
      Origin: `http://127.0.0.1:${envBoth.srv.port}`,
      [TOKEN_HEADER]: envBoth.srv.token,
      "X-VanPhongAI": "1",
      "Content-Type": "application/json"
    };
    const prevBoth = await postWithHeaders(
      envBoth.srv.port,
      "/api/cai-doi/xem-truoc",
      JSON.stringify(validInterviewBody()),
      headersBoth
    );
    expect(prevBoth.status).toBe(200);
    expect(prevBoth.json.doiTenMausBot).toBe(false);
    expect(prevBoth.json.warnings).toContain(
      "Có cả MausBot và Trợ lý điều hành. Hãy xoá hoặc đổi tên một bot trong MausBot rồi xem trước lại nếu muốn gộp"
    );
    const botsPayload = envBoth.applyCalls[0]!.payload.bots as Array<Record<string, unknown>>;
    const chiefPayload = botsPayload.find((b) => b.name === "Trợ lý điều hành")!;
    expect(chiefPayload.was).toBeUndefined();
  });
});
