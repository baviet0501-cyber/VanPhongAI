import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { docKhoiEbook } from "../doi/ebook.js";
import type { CaiDoiWriterLike } from "../office3d/server/cai-doi.js";
import {
  B4_MAC_DINH_VAI,
  B6_VAI_BAT_BUOC,
  getLoTrinhFilePath
} from "../office3d/server/lo-trinh.js";
import type { MausBotWireBot } from "../office3d/server/mausbot-bridge.js";
import { MausBotWriter } from "../office3d/server/mausbot-ghi.js";
import {
  TOKEN_HEADER,
  createOffice3dServer,
  type RunningOffice3dServer
} from "../office3d/server/server.js";
import { taoBoNao } from "../scripts/bo-nao-tao.js";

describe("[G4] Full Lộ trình E2E (MausBot -> B1 -> B2..B3 -> B4 -> B5..B8 -> HP3-XONG -> HP6-LICH)", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    delete process.env.FAKE_CLI_SENT_LOG;
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) await fn();
    }
  });

  it("walks end-to-end from a single default MausBot through B1 rename, B4 10-role team creation, B6 sequential training, B8 tests, and HP6 5 schedules", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-g4-e2e-"));
    cleanups.push(() => fs.rm(tmpRoot, { recursive: true, force: true }));

    await fs.cp(path.join(process.cwd(), "ebook"), path.join(tmpRoot, "ebook"), { recursive: true });
    await fs.cp(path.join(process.cwd(), "mau-bo-nao"), path.join(tmpRoot, "mau-bo-nao"), {
      recursive: true
    });

    const boNaoDir = path.join(tmpRoot, "bo-nao");
    await taoBoNao({ rootDir: tmpRoot, targetDir: boNaoDir });
    const tokenFile = path.join(tmpRoot, "data", "mausbot.token");
    await fs.mkdir(path.dirname(tokenFile), { recursive: true });
    const secretToken = "tok_g4_e2e_secret";
    await fs.writeFile(tokenFile, secretToken, "utf8");
    const sentLogFile = path.join(tmpRoot, "sent.jsonl");
    process.env.FAKE_CLI_SENT_LOG = sentLogFile;

    // Stateful fake OpenMausBot starting with ONLY default "MausBot" and 0 routines
    const botsOnMaus: MausBotWireBot[] = [
      { id: "b-maus-0", threadId: "t-maus-0", name: "MausBot", defaultBot: true }
    ];
    const routinesOnMaus: Array<Record<string, unknown>> = [];

    const fakeMaus = http.createServer(async (req, res) => {
      const u = new URL(req.url ?? "/", "http://127.0.0.1");
      if (u.pathname === "/api/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ app: "openmausbot" }));
        return;
      }
      if (u.pathname === "/api/bots") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ bots: botsOnMaus }));
        return;
      }
      if (u.pathname === "/api/routines") {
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
          const rec = { id: `r-${routinesOnMaus.length + 1}`, ...body };
          routinesOnMaus.push(rec);
          res.writeHead(201, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ routine: rec }));
          return;
        }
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
    const statefulWriter: CaiDoiWriterLike = {
      docBot: () => realWriter.docBot(),
      docBotMoi: () => realWriter.docBotMoi(),
      docModel: () => realWriter.docModel(),
      docLich: () => realWriter.docLich(),
      taoLich: (input) => realWriter.taoLich(input),
      guiChoTroLy: (text, sendId, opts) => realWriter.guiChoTroLy(text, sendId, opts),
      teamApply: async (file, opts) => {
        const res = await realWriter.teamApply(file, opts);
        if (!opts.dryRun) {
          const teamJson = JSON.parse(await fs.readFile(file, "utf8")) as {
            bots: Array<{ name: string; was?: string; chief?: boolean }>;
          };
          for (const desired of teamJson.bots) {
            const matchByWas = desired.was
              ? botsOnMaus.find((b) => b.name.toLowerCase() === desired.was!.toLowerCase())
              : undefined;
            const matchByName = botsOnMaus.find(
              (b) => b.name.toLowerCase() === desired.name.toLowerCase()
            );
            const target = matchByWas ?? matchByName;
            if (target) {
              target.name = desired.name;
              if (desired.chief === true) target.chiefOfStaff = true;
            } else {
              const id = `b-new-${botsOnMaus.length + 1}`;
              botsOnMaus.push({
                id,
                threadId: `t-${id}`,
                name: desired.name,
                ...(desired.chief === true ? { chiefOfStaff: true } : {})
              });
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
      enableMausBotBridge: false,
      enableBoNaoBackup: false,
      loTrinhOptions: {
        writer: statefulWriter,
        botRetryAttempts: 2,
        botRetryDelayMs: 5
      }
    });
    cleanups.push(() => srv.close());

    const postApi = (urlPath: string, payload: unknown) =>
      new Promise<{ status: number; json: Record<string, unknown> }>((resolve, reject) => {
        const req = http.request(
          {
            host: "127.0.0.1",
            port: srv.port,
            method: "POST",
            path: urlPath,
            headers: {
              Host: `127.0.0.1:${srv.port}`,
              Origin: `http://127.0.0.1:${srv.port}`,
              [TOKEN_HEADER]: srv.token,
              "X-VanPhongAI": "1",
              "Content-Type": "application/json"
            }
          },
          (res) => {
            const chunks: Buffer[] = [];
            res.on("data", (c: Buffer) => chunks.push(c));
            res.on("end", () =>
              resolve({
                status: res.statusCode ?? 0,
                json: JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>
              })
            );
          }
        );
        req.on("error", reject);
        req.write(JSON.stringify(payload));
        req.end();
      });

    // Step HP2: save 7 business story items + tick all 5 khối 20 checklist items
    expect(
      (
        await postApi("/api/lo-trinh/cau-chuyen", {
          traLoi: [
            "Xưởng Nhựa Tiến Phát, hộp thực phẩm an toàn, mẹ bỉm 25-40t, 299k/bộ",
            "Lo nhựa kém chất lượng khi đựng đồ nóng",
            "Quay video ngắn -> khách inbox -> tư vấn chốt đơn -> giao hàng",
            "TikTok, Facebook Page, Zalo OA",
            "Kẹt kịch bản mỗi ngày và trả lời tin nhắn buổi tối",
            "Đạt 150 đơn/tháng và có lịch nội dung đều",
            "Không tự ý giảm giá, không bịa chứng nhận"
          ]
        })
      ).status
    ).toBe(200);
    expect(
      (await postApi("/api/lo-trinh/tick", { hp2Checks: [true, true, true, true, true] })).status
    ).toBe(200);

    // Step B1: install ONLY Trợ lý điều hành (renaming MausBot -> Trợ lý điều hành, 0 schedules)
    const b1Prev = await postApi("/api/lo-trinh/b1/xem-truoc", {
      business: "Xưởng Nhựa Tiến Phát",
      model: "claude/claude-sonnet-5"
    });
    expect(b1Prev.status).toBe(200);
    expect(b1Prev.json.doiTenMausBot).toBe(true);
    expect(b1Prev.json.plan).toContain('bot "Trợ lý điều hành": update renamed from "MausBot"');
    expect((await postApi("/api/lo-trinh/b1/cai", { teamFileSha256: b1Prev.json.teamFileSha256 })).status).toBe(200);
    expect(botsOnMaus).toHaveLength(1);
    expect(botsOnMaus[0]!.id).toBe("b-maus-0");
    expect(botsOnMaus[0]!.name).toBe("Trợ lý điều hành");
    expect(botsOnMaus[0]!.chiefOfStaff).toBe(true);
    expect(routinesOnMaus).toHaveLength(0);

    // Step B2: send story + block 13 to Trợ lý, write Ho-so-doanh-nghiep.md, approve
    const b2Gui = await postApi("/api/lo-trinh/gui", { buoc: "B2" });
    expect(b2Gui.status).toBe(200);
    expect(b2Gui.json.botId).toBe("b-maus-0");
    await fs.writeFile(
      path.join(boNaoDir, "3-Kien-thuc", "Docs-Wiki", "Ho-so-doanh-nghiep.md"),
      "# Hồ sơ doanh nghiệp\n\nXưởng Nhựa Tiến Phát — hộp thực phẩm an toàn.\n",
      "utf8"
    );
    expect((await postApi("/api/lo-trinh/tick", { b2DuyetHoSo: true })).status).toBe(200);

    // Step B3: owner ticks pin Trợ lý
    expect((await postApi("/api/lo-trinh/tick", { b3GhimTroLy: true })).status).toBe(200);

    // Step B4: send block 14, preview & apply 10 checked specialist roles (0 schedules)
    expect((await postApi("/api/lo-trinh/gui", { buoc: "B4" })).status).toBe(200);
    const b4Prev = await postApi("/api/lo-trinh/b4/xem-truoc", {
      sanPham: "Hộp thực phẩm chịu nhiệt",
      khach: "Mẹ bỉm 25-40 tuổi quan tâm an toàn thực phẩm",
      nganSachQuangCao: "300.000đ/ngày",
      mucDungQuangCao: "600.000đ",
      model: "claude/claude-sonnet-5",
      vaiChon: [...B4_MAC_DINH_VAI]
    });
    expect(b4Prev.status).toBe(200);
    expect(b4Prev.json.soBot).toBe(11);
    expect((await postApi("/api/lo-trinh/b4/cai", { teamFileSha256: b4Prev.json.teamFileSha256 })).status).toBe(200);
    expect(botsOnMaus).toHaveLength(11);
    expect(routinesOnMaus).toHaveLength(0);

    // Step B5: owner ticks shared memory sufficient
    expect((await postApi("/api/lo-trinh/tick", { b5DuTriNho: true })).status).toBe(200);

    // Step B6: out-of-order role blocked, sequential 5 required roles pass -> B6 & B7 done
    const b6OutOfOrder = await postApi("/api/lo-trinh/tick", {
      b6VaiTick: { vai: "Nghiên cứu thị trường", xong: true }
    });
    expect(b6OutOfOrder.status).toBe(400);
    for (const vai of B6_VAI_BAT_BUOC) {
      const r = await postApi("/api/lo-trinh/tick", { b6VaiTick: { vai, xong: true } });
      expect(r.status).toBe(200);
    }

    // Step B8: send Test 1 to Trợ lý, fail once then pass all 3
    expect(
      (await postApi("/api/lo-trinh/gui", { buoc: "B8", chuDe: "hộp nhựa an toàn" })).status
    ).toBe(200);
    expect((await postApi("/api/lo-trinh/tick", { b8Test: { so: 1, ketQua: "truot" } })).status).toBe(200);
    expect((await postApi("/api/lo-trinh/tick", { b8Test: { so: 1, ketQua: "dat" } })).status).toBe(200);
    expect((await postApi("/api/lo-trinh/tick", { b8Test: { so: 2, ketQua: "dat" } })).status).toBe(200);
    expect((await postApi("/api/lo-trinh/tick", { b8Test: { so: 3, ketQua: "dat" } })).status).toBe(200);

    // HP6-LICH still locked until HP3-XONG manual item (index 3: 8 Docs-Wiki) is ticked
    expect((await postApi("/api/lo-trinh/hp6/tao-lich", {})).status).toBe(400);
    expect(
      (await postApi("/api/lo-trinh/tick", { hp3Checks: [true, true, true, true, true, true] }))
        .status
    ).toBe(200);

    // Step HP6-LICH: create all 5 ebook schedules (all disabled by default)
    const hp6Res = await postApi("/api/lo-trinh/hp6/tao-lich", {});
    expect(hp6Res.status).toBe(200);
    expect(hp6Res.json.soLichTao).toBe(5);
    expect(hp6Res.json.soLichDangBat).toBe(0);
    expect(routinesOnMaus).toHaveLength(5);
    expect(routinesOnMaus.every((r) => r.enabled === false)).toBe(true);

    // Verify all 3 sends recorded in fake CLI log match exact ebook content
    const khoiList = await docKhoiEbook(tmpRoot);
    const khoi13 = khoiList.find((k) => k.khoi === "phong-van")!;
    const khoi14 = khoiList.find((k) => k.khoi === "de-xuat-doi")!;
    const sentEntries = (await fs.readFile(sentLogFile, "utf8"))
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as { botId: string; text: string });
    expect(sentEntries).toHaveLength(3);
    expect(sentEntries.every((e) => e.botId === "b-maus-0")).toBe(true);
    expect(sentEntries[0]!.text).toContain(khoi13.noiDung);
    expect(sentEntries[1]!.text).toBe(khoi14.noiDung);
    expect(sentEntries[2]!.text).toBe("Viết giúp anh một kịch bản video về hộp nhựa an toàn");

    // Verify Lo-trinh.md shows every step checked
    const finalMd = await fs.readFile(getLoTrinhFilePath(boNaoDir), "utf8");
    expect(finalMd).toContain("- [x] **HP2**");
    expect(finalMd).toContain("- [x] **B1**");
    expect(finalMd).toContain("- [x] **B4**");
    expect(finalMd).toContain("- [x] **HP3-XONG**");
    expect(finalMd).toContain("- [x] **HP6-LICH**");
  });
});
