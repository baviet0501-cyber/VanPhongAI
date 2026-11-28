import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { docKhoiEbook } from "../doi/ebook.js";
import {
  BRIEF_CACH_HOI_CHU,
  MAX_SOUL_OR_BRIEF_BYTES,
  THONG_BAO_QUYEN_FULL
} from "../doi/sinh-file-doi.js";
import type { CaiDoiWriterLike } from "../office3d/server/cai-doi.js";
import type { ChatWriterLike } from "../office3d/server/chat-api.js";
import {
  CAU_DUYET_HO_SO_DOANH_NGHIEP,
  DONG_DAU_BAT_DAU_PHONG_VAN,
  taoNoiDungBatDauPhongVan
} from "../office3d/server/lo-trinh.js";
import type {
  MausBotWireBotWithMessages,
  MausBotWireMessage
} from "../office3d/server/mausbot-bridge.js";
import { MausBotWriter } from "../office3d/server/mausbot-ghi.js";
import {
  TOKEN_HEADER,
  createOffice3dServer,
  type RunningOffice3dServer
} from "../office3d/server/server.js";
import { taoBoNao } from "../scripts/bo-nao-tao.js";

interface SuggestionsModule {
  parseMessageSuggestions: (rawText: string) => {
    segments: Array<
      | { kind: "text"; text: string }
      | { kind: "suggestions"; groupIndex: number; options: string[] }
    >;
    suggestionGroupCount: number;
  };
  mergeSelectedSuggestions: (selected: Map<number, string>) => string;
}

async function waitFor(predicate: () => boolean, timeoutMs = 4000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error("Timed out waiting for condition");
}

function postApi(
  port: number,
  token: string,
  urlPath: string,
  payload: unknown
): Promise<{ status: number; json: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        method: "POST",
        path: urlPath,
        headers: {
          Host: `127.0.0.1:${port}`,
          Origin: `http://127.0.0.1:${port}`,
          [TOKEN_HEADER]: token,
          "X-VanPhongAI": "1",
          "Content-Type": "application/json"
        }
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          resolve({
            status: res.statusCode ?? 0,
            json: text ? (JSON.parse(text) as Record<string, unknown>) : {}
          });
        });
      }
    );
    req.on("error", reject);
    req.write(JSON.stringify(payload));
    req.end();
  });
}

describe("[H6] Milestone 1 E2E on 3D page (MausBot -> B1 full -> Bắt đầu phỏng vấn -> GỢI Ý -> thẻ options -> Duyệt Hồ sơ -> B2 xong)", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    delete process.env.FAKE_CLI_SENT_LOG;
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) await fn();
    }
  });

  it("runs complete Milestone 1 flow against fake OpenMausBot without opening OpenMausBot UI", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-h6-e2e-"));
    cleanups.push(() => fs.rm(tmpRoot, { recursive: true, force: true }));

    await fs.cp(path.join(process.cwd(), "ebook"), path.join(tmpRoot, "ebook"), { recursive: true });
    await fs.cp(path.join(process.cwd(), "mau-bo-nao"), path.join(tmpRoot, "mau-bo-nao"), {
      recursive: true
    });
    const boNaoDir = path.join(tmpRoot, "bo-nao");
    await taoBoNao({ rootDir: tmpRoot, targetDir: boNaoDir });

    const tokenFile = path.join(tmpRoot, "data", "mausbot.token");
    const secretToken = "tok-h6-e2e-secret";
    await fs.mkdir(path.dirname(tokenFile), { recursive: true });
    await fs.writeFile(tokenFile, secretToken, "utf8");

    const sentLogFile = path.join(tmpRoot, "sent.jsonl");
    process.env.FAKE_CLI_SENT_LOG = sentLogFile;

    // Fake OpenMausBot starts with ONLY default "MausBot"
    const botsOnMaus: Array<MausBotWireBotWithMessages & { approval?: string }> = [
      {
        id: "b-maus-0",
        threadId: "t-maus-0",
        name: "MausBot",
        defaultBot: true,
        activity: "idle",
        messages: []
      }
    ];
    let sseRes: http.ServerResponse | null = null;
    const respondPayloads: Array<{ botId: string; body: Record<string, unknown> }> = [];
    const appliedTeamFiles: Array<{
      teams: Array<{ name: string; brief: string }>;
      bots: Array<{ name: string; was?: string; approval?: string; chief?: boolean }>;
    }> = [];

    const fakeMaus = http.createServer(async (req, res) => {
      const u = new URL(req.url ?? "/", "http://127.0.0.1");
      if (u.pathname === "/api/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ app: "openmausbot" }));
        return;
      }
      if (u.pathname === "/api/bots") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ bots: botsOnMaus, groups: [] }));
        return;
      }
      const singleMatch = u.pathname.match(/^\/api\/bots\/([\w-]+)$/);
      if (singleMatch && req.method === "GET") {
        const found = botsOnMaus.find((b) => b.id === singleMatch[1]);
        if (!found) {
          res.writeHead(404, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "no such bot" }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ bot: found }));
        return;
      }
      const respMatch = u.pathname.match(/^\/api\/bots\/([\w-]+)\/respond$/);
      if (respMatch && req.method === "POST") {
        if (req.headers.authorization !== `Bearer ${secretToken}`) {
          res.writeHead(401).end();
          return;
        }
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
        respondPayloads.push({ botId: respMatch[1]!, body });

        const bot = botsOnMaus.find((b) => b.id === respMatch[1]);
        const msg = bot?.messages?.find((m) => m.card?.requestId === body.requestId);
        if (!msg?.card || msg.card.answered) {
          res.writeHead(409, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "already answered" }));
          return;
        }
        msg.card.answered = String(body.behavior);
        if (typeof body.message === "string") msg.card.answeredText = body.message;
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, outcome: "delivered" }));
        return;
      }
      if (u.pathname === "/api/routines" && req.method === "GET") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ routines: [] }));
        return;
      }
      if (u.pathname === "/api/events") {
        res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
        sseRes = res;
        res.write(`data: ${JSON.stringify({ kind: "hello", cursor: "h6:1", resumed: false })}\n\n`);
        return;
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => fakeMaus.listen(0, "127.0.0.1", resolve));
    const mausPort = (fakeMaus.address() as AddressInfo).port;
    cleanups.push(async () => {
      fakeMaus.closeAllConnections();
      await new Promise<void>((resolve) => fakeMaus.close(() => resolve()));
    });

    const fixtureCli = path.resolve(process.cwd(), "tests", "fixtures", "fake-openmausbot-cli.mjs");
    const cfg = {
      mausbot: { enabled: true, port: mausPort, cli: ["node", fixtureCli], tokenFile },
      boNao: { dir: boNaoDir }
    };
    await fs.mkdir(path.join(tmpRoot, "workspace"), { recursive: true });
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "vanphongai.config.json"),
      JSON.stringify(cfg),
      "utf8"
    );

    const realWriter = new MausBotWriter({ config: cfg, candidatePorts: [mausPort] });
    const statefulWriter: CaiDoiWriterLike & ChatWriterLike = {
      docBot: () => realWriter.docBot(),
      docBotMoi: () => realWriter.docBotMoi(),
      docBotKemTinNhan: (limit) => realWriter.docBotKemTinNhan(limit),
      docTinNhanBot: (botId, limit) => realWriter.docTinNhanBot(botId, limit),
      docModel: () => realWriter.docModel(),
      docLich: () => realWriter.docLich(),
      taoLich: (input) => realWriter.taoLich(input),
      guiTinChoBot: (botId, text, sendId, opts) => realWriter.guiTinChoBot(botId, text, sendId, opts),
      traLoiThe: (input) => realWriter.traLoiThe(input),
      teamApply: async (file, opts) => {
        const res = await realWriter.teamApply(file, opts);
        if (!opts.dryRun) {
          const teamJson = JSON.parse(await fs.readFile(file, "utf8")) as {
            teams: Array<{ name: string; brief: string }>;
            bots: Array<{ name: string; was?: string; approval?: string; chief?: boolean }>;
          };
          appliedTeamFiles.push(teamJson);
          for (const desired of teamJson.bots) {
            const matchByWas = desired.was
              ? botsOnMaus.find((b) => b.name.toLowerCase() === desired.was!.toLowerCase())
              : undefined;
            const target =
              matchByWas ??
              botsOnMaus.find((b) => b.name.toLowerCase() === desired.name.toLowerCase());
            if (target) {
              target.name = desired.name;
              if (desired.chief === true) target.chiefOfStaff = true;
              if (desired.approval) target.approval = desired.approval;
            }
          }
        }
        return res;
      }
    };

    const srv: RunningOffice3dServer = await createOffice3dServer({
      rootDir: tmpRoot,
      port: 0,
      uiDir: path.join(process.cwd(), "office3d", "ui"),
      threeDir: path.join(process.cwd(), "node_modules", "three"),
      enableMausBotBridge: true,
      enableBoNaoBackup: false,
      mausbotBridgeOptions: { candidatePorts: [mausPort], retryIntervalMs: 40 },
      loTrinhOptions: { writer: statefulWriter },
      chatOptions: { writer: statefulWriter }
    });
    cleanups.push(() => srv.close());

    await waitFor(() => sseRes !== null && srv.bridge?.getBots().length === 1);

    // 1. Initial state: Bước 1/8 · Cài Trợ lý + full approval notice line
    const initStatus = (await (await fetch(`${srv.baseUrl}/api/lo-trinh/trang-thai`)).json()) as {
      thongBaoQuyenFull: string;
      loTrinh: { buocHienTai: { id: string; nhanNgan: string } };
    };
    expect(initStatus.thongBaoQuyenFull).toBe(THONG_BAO_QUYEN_FULL);
    expect(initStatus.loTrinh.buocHienTai.id).toBe("B1");
    expect(initStatus.loTrinh.buocHienTai.nhanNgan).toBe("Bước 1/8 · Cài Trợ lý");

    // 2. B1: rename MausBot -> Trợ lý điều hành with approval="full" and CÁCH HỎI CHỦ in all 4 briefs
    const b1Prev = await postApi(srv.port, srv.token, "/api/lo-trinh/b1/xem-truoc", {
      business: "Xưởng Nhựa Tiến Phát",
      model: "claude/claude-sonnet-5"
    });
    expect(b1Prev.status).toBe(200);
    expect(b1Prev.json.doiTenMausBot).toBe(true);

    const b1Apply = await postApi(srv.port, srv.token, "/api/lo-trinh/b1/cai", {
      teamFileSha256: b1Prev.json.teamFileSha256
    });
    expect(b1Apply.status).toBe(200);
    expect(botsOnMaus).toHaveLength(1);
    expect(botsOnMaus[0]!.name).toBe("Trợ lý điều hành");
    expect(botsOnMaus[0]!.chiefOfStaff).toBe(true);
    expect(botsOnMaus[0]!.approval).toBe("full");

    expect(appliedTeamFiles).toHaveLength(1);
    expect(appliedTeamFiles[0]!.bots[0]!.was).toBe("MausBot");
    expect(appliedTeamFiles[0]!.bots[0]!.approval).toBe("full");
    for (const team of appliedTeamFiles[0]!.teams) {
      expect(team.brief).toContain(BRIEF_CACH_HOI_CHU);
      expect(Buffer.byteLength(team.brief, "utf8")).toBeLessThanOrEqual(MAX_SOUL_OR_BRIEF_BYTES);
    }

    // Progress pill advances to Bước 2/8 · Phỏng vấn
    const afterB1 = (await (await fetch(`${srv.baseUrl}/api/lo-trinh/trang-thai`)).json()) as {
      loTrinh: { buocHienTai: { id: string; nhanNgan: string } };
    };
    expect(afterB1.loTrinh.buocHienTai.id).toBe("B2");
    expect(afterB1.loTrinh.buocHienTai.nhanNgan).toBe("Bước 2/8 · Phỏng vấn");

    // 3. Click "Bắt đầu phỏng vấn" -> sends exact VanPhongAI header + 7 block-12 titles + blank line + verbatim block 13
    const startInterview = await postApi(srv.port, srv.token, "/api/lo-trinh/gui", { buoc: "B2" });
    expect(startInterview.status).toBe(200);
    expect(startInterview.json.botId).toBe("b-maus-0");

    const khoiList = await docKhoiEbook(tmpRoot);
    const khoi12 = khoiList.find((k) => k.khoi === "cau-chuyen-kinh-doanh")!;
    const khoi13 = khoiList.find((k) => k.khoi === "phong-van")!;
    const expectedInterviewPrompt = taoNoiDungBatDauPhongVan(khoi12.noiDung, khoi13.noiDung);
    expect(expectedInterviewPrompt.startsWith(DONG_DAU_BAT_DAU_PHONG_VAN)).toBe(true);
    expect(expectedInterviewPrompt).not.toContain("[ĐIỀN]");

    const sentAfterB2 = (await fs.readFile(sentLogFile, "utf8"))
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as { botId: string; text: string });
    expect(sentAfterB2).toHaveLength(1);
    expect(sentAfterB2[0]!.botId).toBe("b-maus-0");
    expect(sentAfterB2[0]!.text).toBe(expectedInterviewPrompt);

    // 4. Fake bot replies with 2 questions and 2 GỢI Ý lines -> UI parser splits into clickable buttons
    const botQuestionsMsg: MausBotWireMessage = {
      id: "m-q1",
      role: "bot",
      kind: "text",
      at: Date.now(),
      text: [
        "Chào Chủ! Để lập Hồ sơ doanh nghiệp, mình bắt đầu 2 câu trước nhé:",
        "1. Sản phẩm chủ lực và tầm giá của Xưởng Nhựa Tiến Phát là gì?",
        "GỢI Ý: Hộp thực phẩm chịu nhiệt 299k | Bình giữ nhiệt 199k | Combo gia dụng 499k",
        "2. Khách hàng đang lo nhất điều gì khi mua sản phẩm này?",
        "GỢI Ý: Sợ nhựa độc khi hâm nóng | Sợ nắp lỏng dễ tràn nước"
      ].join("\n")
    };
    botsOnMaus[0]!.messages!.push(botQuestionsMsg);
    sseRes!.write(
      `data: ${JSON.stringify({ kind: "message", threadId: "t-maus-0", message: botQuestionsMsg })}\n\n`
    );

    const chatSnap = (await (
      await fetch(`${srv.baseUrl}/api/chat/bot?botId=b-maus-0`)
    ).json()) as {
      ok: boolean;
      messages: MausBotWireMessage[];
    };
    expect(chatSnap.ok).toBe(true);
    expect(chatSnap.messages).toHaveLength(1);

    const suggestionsModUrl = pathToFileURL(
      path.resolve(process.cwd(), "office3d", "ui", "chat-suggestions.js")
    ).href;
    const { parseMessageSuggestions, mergeSelectedSuggestions } =
      (await import(suggestionsModUrl)) as SuggestionsModule;

    const parsedSuggestions = parseMessageSuggestions(chatSnap.messages[0]!.text || "");
    expect(parsedSuggestions.suggestionGroupCount).toBe(2);
    const buttonGroups = parsedSuggestions.segments.filter((s) => s.kind === "suggestions");
    expect(buttonGroups).toHaveLength(2);
    expect(buttonGroups[0]!.options).toEqual([
      "Hộp thực phẩm chịu nhiệt 299k",
      "Bình giữ nhiệt 199k",
      "Combo gia dụng 499k"
    ]);
    expect(buttonGroups[1]!.options).toEqual([
      "Sợ nhựa độc khi hâm nóng",
      "Sợ nắp lỏng dễ tràn nước"
    ]);

    // Owner merges selections and sends via 3D chat input
    const mergedReply = mergeSelectedSuggestions(
      new Map([
        [0, "Hộp thực phẩm chịu nhiệt 299k"],
        [1, "Sợ nhựa độc khi hâm nóng"]
      ])
    );
    const chatSendRes = await postApi(srv.port, srv.token, "/api/chat/gui", {
      botId: "b-maus-0",
      text: mergedReply
    });
    expect(chatSendRes.status).toBe(200);

    // 5. Fake bot shows an "options" card -> pending counter shows 1 -> Owner answers via /api/the/tra-loi
    const optCardMsg: MausBotWireMessage = {
      id: "m-opt-card",
      role: "bot",
      kind: "options",
      at: Date.now(),
      card: {
        title: "Chọn kênh bán chính",
        subtitle: "Chủ muốn ưu tiên kênh nào trong 30 ngày tới?",
        options: ["TikTok + Facebook Page", "Chỉ Zalo OA"],
        requestType: "question",
        requestId: "req-h6-opt-1",
        fixedOptions: true
      }
    };
    botsOnMaus[0]!.messages!.push(optCardMsg);

    const pendingBefore = (await (await fetch(`${srv.baseUrl}/api/the/cho`)).json()) as {
      total: number;
      byBot: Record<string, Array<{ requestId: string }>>;
    };
    expect(pendingBefore.total).toBe(1);
    expect(pendingBefore.byBot["b-maus-0"]?.[0]?.requestId).toBe("req-h6-opt-1");

    const answerCardRes = await postApi(srv.port, srv.token, "/api/the/tra-loi", {
      botId: "b-maus-0",
      threadId: "t-maus-0",
      requestId: "req-h6-opt-1",
      behavior: "answer",
      message: "TikTok + Facebook Page"
    });
    expect(answerCardRes.status).toBe(200);
    expect(respondPayloads).toHaveLength(1);
    expect(respondPayloads[0]).toEqual({
      botId: "b-maus-0",
      body: {
        threadId: "t-maus-0",
        requestId: "req-h6-opt-1",
        behavior: "answer",
        message: "TikTok + Facebook Page"
      }
    });

    const pendingAfter = (await (await fetch(`${srv.baseUrl}/api/the/cho`)).json()) as {
      total: number;
    };
    expect(pendingAfter.total).toBe(0);

    // 6. Fake bot saves Ho-so-doanh-nghiep.md -> Owner clicks "Duyệt Hồ sơ" -> sends exact sentence & B2 completes
    await fs.writeFile(
      path.join(boNaoDir, "3-Kien-thuc", "Docs-Wiki", "Ho-so-doanh-nghiep.md"),
      [
        "# Hồ sơ doanh nghiệp — Xưởng Nhựa Tiến Phát",
        "",
        "- Sản phẩm: Hộp thực phẩm chịu nhiệt (299k/bộ)",
        "- Khách hàng: Mẹ bỉm 25–40 tuổi lo nhựa độc khi hâm nóng",
        "- Kênh ưu tiên 30 ngày: TikTok + Facebook Page"
      ].join("\n") + "\n",
      "utf8"
    );

    const approveRes = await postApi(srv.port, srv.token, "/api/lo-trinh/gui", {
      buoc: "B2_DUYET"
    });
    expect(approveRes.status).toBe(200);
    expect((approveRes.json.buocB2 as { trangThai: string }).trangThai).toBe("xong");
    expect((approveRes.json.buocHienTai as { id: string; nhanNgan: string }).id).toBe("B3");
    expect((approveRes.json.buocHienTai as { nhanNgan: string }).nhanNgan).toBe(
      "Bước 3/8 · Ủy quyền"
    );

    const finalSentLog = (await fs.readFile(sentLogFile, "utf8"))
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as { botId: string; text: string });
    expect(finalSentLog).toHaveLength(3);
    expect(finalSentLog[0]!.text).toBe(expectedInterviewPrompt);
    expect(finalSentLog[1]!.text).toBe(mergedReply);
    expect(finalSentLog[2]!.text).toBe(CAU_DUYET_HO_SO_DOANH_NGHIEP);
  });
});
