import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { docKhoiEbook } from "../doi/ebook.js";
import type { CaiDoiWriterLike } from "../office3d/server/cai-doi.js";
import {
  B4_MAC_DINH_VAI,
  B6_VAI_BAT_BUOC,
  danhGiaLoTrinh,
  docCauChuyenKinhDoanh,
  docHoacTaoLoTrinhFile,
  getLoTrinhFilePath,
  ghiLoTrinhFile,
  luuCauChuyenKinhDoanh,
  parseLoTrinhMarkdown,
  serializeLoTrinhMarkdown
} from "../office3d/server/lo-trinh.js";
import type { MausBotWireBot } from "../office3d/server/mausbot-bridge.js";
import {
  TOKEN_HEADER,
  createOffice3dServer,
  type RunningOffice3dServer
} from "../office3d/server/server.js";
import { taoBoNao } from "../scripts/bo-nao-tao.js";

describe("[G1] office3d/server/lo-trinh.ts", () => {
  const tempDirs: string[] = [];
  const servers: RunningOffice3dServer[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      const s = servers.pop();
      if (s) await s.close();
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) await fs.rm(dir, { recursive: true, force: true });
    }
  });

  async function makeBoNao() {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-g1-"));
    tempDirs.push(tmpRoot);
    const boNaoDir = path.join(tmpRoot, "bo-nao");
    await taoBoNao({ rootDir: process.cwd(), targetDir: boNaoDir });
    return boNaoDir;
  }

  it("creates Lo-trinh.md with YAML frontmatter + Obsidian checklist and round-trips notes & timestamps", async () => {
    const boNaoDir = await makeBoNao();
    const { filePath, state, vuaTao } = await docHoacTaoLoTrinhFile(boNaoDir);
    expect(vuaTao).toBe(true);
    expect(filePath).toBe(getLoTrinhFilePath(boNaoDir));

    const raw = await fs.readFile(filePath, "utf8");
    expect(raw.startsWith("---\n")).toBe(true);
    expect(raw).toContain("# Lộ trình dựng đội AI (Học phần 2–3)");
    expect(raw).toContain("- [ ] **HP2**");
    expect(raw).toContain("- [ ] **HP6-LICH**");

    state.buoc.HP2.ghi_chu = 'Đã họp sáng: "chốt 7 mục"';
    state.b6_media_cam_giac = "tin cậy, thực chiến";
    state.b8_test1 = "truot";
    state.b8_test1_chu_de = "chăm sóc da mùa hè";
    state.b8_test1_ghi_chu = "Trợ lý tự viết thay vì giao Content";
    state.da_gui.B2 = { send_id: "abc123", thoi_diem: "2026-11-28 14:00", ky_tu: 420 };

    await ghiLoTrinhFile(boNaoDir, state);
    const reparsed = parseLoTrinhMarkdown(await fs.readFile(filePath, "utf8"));
    expect(reparsed.buoc.HP2.ghi_chu).toBe('Đã họp sáng: "chốt 7 mục"');
    expect(reparsed.b6_media_cam_giac).toBe("tin cậy, thực chiến");
    expect(reparsed.b8_test1).toBe("truot");
    expect(reparsed.b8_test1_chu_de).toBe("chăm sóc da mùa hè");
    expect(reparsed.b8_test1_ghi_chu).toBe("Trợ lý tự viết thay vì giao Content");
    expect(reparsed.da_gui.B2).toEqual({
      send_id: "abc123",
      thoi_diem: "2026-11-28 14:00",
      ky_tu: 420
    });

    const serializedAgain = serializeLoTrinhMarkdown(reparsed);
    expect(serializedAgain).toContain("Test 1 · Giao việc đúng người — trượt");
  });

  it("saves and reads 7-item business story matching block 12 heading & numbering verbatim", async () => {
    const boNaoDir = await makeBoNao();
    const khoiList = await docKhoiEbook(process.cwd());
    const khoi12 = khoiList.find((k) => k.khoi === "cau-chuyen-kinh-doanh")!;

    const answers = [
      "Xưởng Nhựa Tiến Phát, hộp thực phẩm, mẹ bỉm, 299k",
      "Sợ nhựa độc hại khi hâm nóng",
      "Chạy video → nhắn tin → chốt đơn → gửi hàng",
      "TikTok, Facebook Page, Zalo OA",
      "Kẹt khâu viết kịch bản và trả lời tin nhắn đêm",
      "100 đơn/tháng và tự động hóa nội dung",
      "Không tự giảm giá, không bịa chứng nhận"
    ];

    const saved = await luuCauChuyenKinhDoanh(boNaoDir, khoi12.noiDung, answers);
    expect(saved.du7Muc).toBe(true);
    expect(saved.content).toContain("# CÂU CHUYỆN KINH DOANH CỦA MÌNH\n");
    expect(saved.content).toContain(
      "1. Mình là ai, bán gì, cho ai, giá bao nhiêu: Xưởng Nhựa Tiến Phát, hộp thực phẩm, mẹ bỉm, 299k"
    );
    expect(saved.content).toContain(
      "7. Những điều đội AI tuyệt đối không được làm: Không tự giảm giá, không bịa chứng nhận"
    );

    const readBack = await docCauChuyenKinhDoanh(boNaoDir, khoi12.noiDung);
    expect(readBack.tonTai).toBe(true);
    expect(readBack.du7Muc).toBe(true);
    expect(readBack.traLoi).toEqual(answers);

    await expect(
      luuCauChuyenKinhDoanh(boNaoDir, khoi12.noiDung, ["[ĐIỀN]", "a", "b", "c", "d", "e", "f"])
    ).rejects.toThrow(/ký hiệu mẫu/);
  });

  it("enforces strict sequential step locking and B6 role unlock order through HP6-LICH", async () => {
    const boNaoDir = await makeBoNao();
    const khoiList = await docKhoiEbook(process.cwd());
    const khoi12 = khoiList.find((k) => k.khoi === "cau-chuyen-kinh-doanh")!;

    const allBots = [
      { id: "b-1", threadId: "t-1", name: "Trợ lý điều hành", chiefOfStaff: true },
      ...B4_MAC_DINH_VAI.map((vai, idx) => ({
        id: `b-${idx + 2}`,
        threadId: `t-${idx + 2}`,
        name: vai
      }))
    ];

    // Even if all bots exist in MausBot, B1..HP6 remain locked while HP2 is not done
    const r0 = await danhGiaLoTrinh({
      rootDir: process.cwd(),
      boNaoDir,
      existingBots: allBots,
      existingRoutines: []
    });
    expect(r0.buoc.HP2.moKhoa).toBe(true);
    expect(r0.buoc.HP2.trangThai).toBe("chua");
    expect(r0.buoc.B1.moKhoa).toBe(false);
    expect(r0.buoc.B1.trangThai).toBe("chua");
    expect(r0.buoc["HP6-LICH"].moKhoa).toBe(false);

    // Complete HP2 (7 items + 5 ticks) -> B1 unlocks and auto-completes because chief bot exists
    await luuCauChuyenKinhDoanh(boNaoDir, khoi12.noiDung, [
      "Mục 1",
      "Mục 2",
      "Mục 3",
      "Mục 4",
      "Mục 5",
      "Mục 6",
      "Mục 7"
    ]);
    const loaded1 = (await docHoacTaoLoTrinhFile(boNaoDir)).state;
    loaded1.hp2_checks = [true, true, true, true, true];
    await ghiLoTrinhFile(boNaoDir, loaded1);

    const r1 = await danhGiaLoTrinh({
      rootDir: process.cwd(),
      boNaoDir,
      existingBots: [allBots[0]!],
      existingRoutines: []
    });
    expect(r1.buoc.HP2.trangThai).toBe("xong");
    expect(r1.buoc.B1.moKhoa).toBe(true);
    expect(r1.buoc.B1.trangThai).toBe("xong");
    expect(r1.buoc.B2.moKhoa).toBe(true);
    expect(r1.buoc.B2.trangThai).toBe("chua");
    expect(r1.buoc.B3.moKhoa).toBe(false);

    // Complete B2 (Ho-so-doanh-nghiep.md edited + owner tick), B3 (ghim), B4 (all 11 bots), B5 (owner tick)
    await fs.writeFile(
      path.join(boNaoDir, "3-Kien-thuc", "Docs-Wiki", "Ho-so-doanh-nghiep.md"),
      "# Hồ sơ doanh nghiệp\n\nBán hộp thực phẩm an toàn cho mẹ bỉm.\n",
      "utf8"
    );
    const loaded2 = (await docHoacTaoLoTrinhFile(boNaoDir)).state;
    loaded2.b2_duyet_ho_so = true;
    loaded2.b3_ghim_tro_ly = true;
    loaded2.b5_du_tri_nho = true;
    await ghiLoTrinhFile(boNaoDir, loaded2);

    const r2 = await danhGiaLoTrinh({
      rootDir: process.cwd(),
      boNaoDir,
      existingBots: allBots,
      existingRoutines: []
    });
    expect(r2.buoc.B2.trangThai).toBe("xong");
    expect(r2.buoc.B3.trangThai).toBe("xong");
    expect(r2.buoc.B4.trangThai).toBe("xong");
    expect(r2.buoc.B5.trangThai).toBe("xong");
    expect(r2.docsWiki.find((p) => p.file === "Ho-so-doanh-nghiep.md")?.trangThai).toBe(
      "co_noi_dung"
    );
    expect(r2.docsWiki.find((p) => p.file === "Thuong-hieu.md")?.trangThai).toBe("trong");

    // B6 opens with ONLY Media unlocked; Nghiên cứu thị trường is still locked
    expect(r2.buoc.B6.moKhoa).toBe(true);
    expect(r2.b6Vai[0]!.vai).toBe("Media");
    expect(r2.b6Vai[0]!.moKhoa).toBe(true);
    expect(r2.b6Vai[1]!.vai).toBe("Nghiên cứu thị trường");
    expect(r2.b6Vai[1]!.moKhoa).toBe(false);

    // Tick first 5 core roles -> B6 done, B7 auto-done, B8 unlocks, optional 5 roles unlock
    const loaded3 = (await docHoacTaoLoTrinhFile(boNaoDir)).state;
    for (const vai of B6_VAI_BAT_BUOC) {
      const entry = Object.values(loaded3.b6_vai).find((v) => v.vai === vai)!;
      entry.trang_thai = "xong";
    }
    await ghiLoTrinhFile(boNaoDir, loaded3);

    const r3 = await danhGiaLoTrinh({
      rootDir: process.cwd(),
      boNaoDir,
      existingBots: allBots,
      existingRoutines: []
    });
    expect(r3.buoc.B6.trangThai).toBe("xong");
    expect(r3.b6Vai.filter((v) => !v.batBuoc).every((v) => v.moKhoa)).toBe(true);
    expect(r3.buoc.B7.moKhoa).toBe(true);
    expect(r3.buoc.B7.trangThai).toBe("xong");
    expect(r3.buoc.B8.moKhoa).toBe(true);
    expect(r3.buoc["HP3-XONG"].moKhoa).toBe(false);
    expect(r3.buoc["HP6-LICH"].moKhoa).toBe(false);

    // Pass all 3 tests -> HP3-XONG auto-done (item 3 follows B5), HP6-LICH unlocks
    const loaded4 = (await docHoacTaoLoTrinhFile(boNaoDir)).state;
    loaded4.b8_test1 = "dat";
    loaded4.b8_test2 = "dat";
    loaded4.b8_test3 = "dat";
    await ghiLoTrinhFile(boNaoDir, loaded4);

    const r4 = await danhGiaLoTrinh({
      rootDir: process.cwd(),
      boNaoDir,
      existingBots: allBots,
      existingRoutines: []
    });
    expect(r4.buoc.B8.trangThai).toBe("xong");
    expect(r4.hp3Checklist[3]!.tuDong).toBe(true);
    expect(r4.hp3Checklist[3]!.daTick).toBe(true);
    expect(r4.buoc["HP3-XONG"].trangThai).toBe("xong");
    expect(r4.buoc["HP6-LICH"].moKhoa).toBe(true);
    expect(r4.buoc["HP6-LICH"].trangThai).toBe("chua");
  });

  it("[G2] serves /lo-trinh.html, replaces 3D link to Lộ trình, blocks locked API steps, and runs B1 without creating schedules", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-g2-api-"));
    tempDirs.push(tmpRoot);
    await fs.cp(path.join(process.cwd(), "ebook"), path.join(tmpRoot, "ebook"), { recursive: true });
    await fs.cp(path.join(process.cwd(), "mau-bo-nao"), path.join(tmpRoot, "mau-bo-nao"), {
      recursive: true
    });
    const boNaoDir = path.join(tmpRoot, "bo-nao");
    await taoBoNao({ rootDir: tmpRoot, targetDir: boNaoDir });
    const tokenFile = path.join(tmpRoot, "data", "mausbot.token");
    await fs.mkdir(path.dirname(tokenFile), { recursive: true });
    await fs.writeFile(tokenFile, "tok-g2", "utf8");
    await fs.mkdir(path.join(tmpRoot, "workspace"), { recursive: true });
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "vanphongai.config.json"),
      JSON.stringify({ mausbot: { enabled: true, port: 8799, tokenFile }, boNao: { dir: boNaoDir } }),
      "utf8"
    );

    const bots: MausBotWireBot[] = [
      { id: "b-maus", threadId: "t-maus", name: "MausBot", defaultBot: true }
    ];
    let taoLichCalls = 0;
    const applyPayloads: Array<Record<string, unknown>> = [];

    const writer: CaiDoiWriterLike = {
      docBot: async () => bots,
      docBotMoi: async () => bots,
      docModel: async () => [
        {
          id: "claude/claude-sonnet-5",
          instanceId: "claude",
          modelId: "claude-sonnet-5",
          label: "Claude Sonnet 5",
          engineName: "Claude",
          available: true,
          isDefault: true
        }
      ],
      docLich: async () => [],
      taoLich: async () => {
        taoLichCalls += 1;
        throw new Error("should not create routine in B1");
      },
      teamApply: async (file, opts) => {
        const parsed = JSON.parse(await fs.readFile(file, "utf8")) as Record<string, unknown>;
        applyPayloads.push(parsed);
        if (!opts.dryRun) {
          bots[0] = {
            id: "b-maus",
            threadId: "t-maus",
            name: "Trợ lý điều hành",
            chiefOfStaff: true
          };
        }
        return {
          ok: true,
          dryRun: opts.dryRun,
          file,
          plan: ['bot "Trợ lý điều hành": update renamed from "MausBot"'],
          created: 0,
          changed: 1,
          unchanged: 0,
          deleted: 0,
          applied: !opts.dryRun,
          writes: opts.dryRun ? 0 : 1,
          warnings: []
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
      loTrinhOptions: { writer }
    });
    servers.push(srv);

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

    // 3D page links to /lo-trinh.html; /lo-trinh.html injects startup token
    const indexHtml = await (await fetch(`${srv.baseUrl}/`)).text();
    expect(indexHtml).toContain('href="/lo-trinh.html"');
    const ltHtml = await (await fetch(`${srv.baseUrl}/lo-trinh.html`)).text();
    expect(ltHtml).toContain(`<meta name="vanphongai-token" content="${srv.token}" />`);

    // B1 and HP6 blocked while HP2 not finished
    const b1Blocked = await postApi("/api/lo-trinh/b1/xem-truoc", {
      business: "Xưởng Nhựa Tiến Phát",
      model: "claude/claude-sonnet-5"
    });
    expect(b1Blocked.status).toBe(400);

    const hp6Blocked = await postApi("/api/lo-trinh/hp6/tao-lich", {
      mucDungQuangCao: "600.000đ"
    });
    expect(hp6Blocked.status).toBe(400);

    // Finish HP2 -> B1 unlocks -> B1 preview + apply creates ONLY 1 bot and 0 schedules
    const ccRes = await postApi("/api/lo-trinh/cau-chuyen", {
      traLoi: ["M1", "M2", "M3", "M4", "M5", "M6", "M7"]
    });
    expect(ccRes.status).toBe(200);
    const tickHp2 = await postApi("/api/lo-trinh/tick", {
      hp2Checks: [true, true, true, true, true]
    });
    expect(tickHp2.status).toBe(200);

    const b1Prev = await postApi("/api/lo-trinh/b1/xem-truoc", {
      business: "Xưởng Nhựa Tiến Phát",
      model: "claude/claude-sonnet-5"
    });
    expect(b1Prev.status).toBe(200);
    expect(b1Prev.json.soBot).toBe(1);
    expect(b1Prev.json.doiTenMausBot).toBe(true);
    expect((applyPayloads[0]!.bots as unknown[]).length).toBe(1);
    expect((applyPayloads[0]!.teams as unknown[]).length).toBe(4);

    const b1Apply = await postApi("/api/lo-trinh/b1/cai", {
      teamFileSha256: b1Prev.json.teamFileSha256
    });
    expect(b1Apply.status).toBe(200);
    expect(taoLichCalls).toBe(0);
    expect((b1Apply.json.buocB1 as { trangThai: string }).trangThai).toBe("xong");
  });

  it("[G3] POST /api/lo-trinh/gui rejects free text, builds exact verbatim ebook content for B2/B4/B8, and deduplicates by send-id", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-g3-gui-api-"));
    tempDirs.push(tmpRoot);
    await fs.cp(path.join(process.cwd(), "ebook"), path.join(tmpRoot, "ebook"), { recursive: true });
    await fs.cp(path.join(process.cwd(), "mau-bo-nao"), path.join(tmpRoot, "mau-bo-nao"), {
      recursive: true
    });
    const boNaoDir = path.join(tmpRoot, "bo-nao");
    await taoBoNao({ rootDir: tmpRoot, targetDir: boNaoDir });
    const tokenFile = path.join(tmpRoot, "data", "mausbot.token");
    await fs.mkdir(path.dirname(tokenFile), { recursive: true });
    await fs.writeFile(tokenFile, "tok-g3-api", "utf8");
    await fs.mkdir(path.join(tmpRoot, "workspace"), { recursive: true });
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "vanphongai.config.json"),
      JSON.stringify({ mausbot: { enabled: true, port: 8799, tokenFile }, boNao: { dir: boNaoDir } }),
      "utf8"
    );

    const khoiList = await docKhoiEbook(tmpRoot);
    const khoi12 = khoiList.find((k) => k.khoi === "cau-chuyen-kinh-doanh")!;
    const khoi13 = khoiList.find((k) => k.khoi === "phong-van")!;
    const khoi14 = khoiList.find((k) => k.khoi === "de-xuat-doi")!;

    await luuCauChuyenKinhDoanh(boNaoDir, khoi12.noiDung, [
      "Mục 1 thật",
      "Mục 2 thật",
      "Mục 3 thật",
      "Mục 4 thật",
      "Mục 5 thật",
      "Mục 6 thật",
      "Mục 7 thật"
    ]);
    await fs.writeFile(
      path.join(boNaoDir, "3-Kien-thuc", "Docs-Wiki", "Ho-so-doanh-nghiep.md"),
      "# Hồ sơ doanh nghiệp\n\nĐã phỏng vấn xong.\n",
      "utf8"
    );

    // Pre-unlock B2, B4, B8 for focused send testing
    const st = (await docHoacTaoLoTrinhFile(boNaoDir)).state;
    st.hp2_checks = [true, true, true, true, true];
    st.b2_duyet_ho_so = true;
    st.b3_ghim_tro_ly = true;
    st.b5_du_tri_nho = true;
    for (const vai of B6_VAI_BAT_BUOC) {
      const entry = Object.values(st.b6_vai).find((v) => v.vai === vai)!;
      entry.trang_thai = "xong";
    }
    await ghiLoTrinhFile(boNaoDir, st);

    const allBots: MausBotWireBot[] = [
      { id: "b-chief", threadId: "t-1", name: "Trợ lý điều hành", chiefOfStaff: true },
      ...B4_MAC_DINH_VAI.map((vai, idx) => ({
        id: `b-${idx + 2}`,
        threadId: `t-${idx + 2}`,
        name: vai
      }))
    ];

    const sentRecords: Array<{ text: string; sendId: string }> = [];
    const seenSendIds = new Set<string>();

    const writer: CaiDoiWriterLike = {
      docBot: async () => allBots,
      docBotMoi: async () => allBots,
      docModel: async () => [],
      docLich: async () => [],
      taoLich: async () => {
        throw new Error("unused");
      },
      teamApply: async () => {
        throw new Error("unused");
      },
      guiChoTroLy: async (text, sendId) => {
        const deduped = seenSendIds.has(sendId);
        if (!deduped) {
          seenSendIds.add(sendId);
          sentRecords.push({ text, sendId });
        }
        return {
          ok: true,
          botId: "b-chief",
          taskId: "t-1",
          sendId,
          kyTu: text.length,
          dryRun: false,
          ...(deduped ? { deduped: true } : {})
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
      loTrinhOptions: { writer }
    });
    servers.push(srv);

    const postGui = (payload: unknown) =>
      new Promise<{ status: number; json: Record<string, unknown> }>((resolve, reject) => {
        const req = http.request(
          {
            host: "127.0.0.1",
            port: srv.port,
            method: "POST",
            path: "/api/lo-trinh/gui",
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

    // Rejects free text or unknown step
    expect((await postGui({ buoc: "B2", text: "nội dung tự do" })).status).toBe(400);
    expect((await postGui({ text: "chỉ gửi tự do" })).status).toBe(400);
    expect((await postGui({ buoc: "B4", prompt: "hack" })).status).toBe(400);
    expect((await postGui({ buoc: "HP2" })).status).toBe(400);

    // B2: exact saved story + blank line + verbatim block 13; duplicate click dedupes via same sendId
    const storySaved = await docCauChuyenKinhDoanh(boNaoDir, khoi12.noiDung);
    const b2First = await postGui({ buoc: "B2" });
    expect(b2First.status).toBe(200);
    expect(b2First.json.deduped).toBeUndefined();
    const b2Second = await postGui({ buoc: "B2" });
    expect(b2Second.status).toBe(200);
    expect(b2Second.json.sendId).toBe(b2First.json.sendId);
    expect(b2Second.json.deduped).toBe(true);
    expect(sentRecords).toHaveLength(1);
    expect(sentRecords[0]!.text).toBe(`${storySaved.noiDungRaw}\n\n${khoi13.noiDung}`);

    // B4: exact verbatim block 14
    const b4Res = await postGui({ buoc: "B4" });
    expect(b4Res.status).toBe(200);
    expect(sentRecords).toHaveLength(2);
    expect(sentRecords[1]!.text).toBe(khoi14.noiDung);

    // B8 Test 1: exact sentence with topic
    const b8Res = await postGui({ buoc: "B8", chuDe: "hộp thực phẩm chịu nhiệt" });
    expect(b8Res.status).toBe(200);
    expect(sentRecords).toHaveLength(3);
    expect(sentRecords[2]!.text).toBe(
      "Viết giúp anh một kịch bản video về hộp thực phẩm chịu nhiệt"
    );
  });

  it("[S1] protects /api/lo-trinh/* POST routes with Origin, X-VanPhongAI: 1, Content-Type JSON, preview 10m TTL, and SHA integrity", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-s1-sec-"));
    tempDirs.push(tmpRoot);
    await fs.cp(path.join(process.cwd(), "ebook"), path.join(tmpRoot, "ebook"), { recursive: true });
    await fs.cp(path.join(process.cwd(), "mau-bo-nao"), path.join(tmpRoot, "mau-bo-nao"), {
      recursive: true
    });
    const boNaoDir = path.join(tmpRoot, "bo-nao");
    await taoBoNao({ rootDir: tmpRoot, targetDir: boNaoDir });
    const tokenFile = path.join(tmpRoot, "data", "mausbot.token");
    await fs.mkdir(path.dirname(tokenFile), { recursive: true });
    await fs.writeFile(tokenFile, "tok-sec", "utf8");
    await fs.mkdir(path.join(tmpRoot, "workspace"), { recursive: true });
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "vanphongai.config.json"),
      JSON.stringify({ mausbot: { enabled: true, port: 8799, tokenFile }, boNao: { dir: boNaoDir } }),
      "utf8"
    );

    const khoi12 = (await docKhoiEbook(tmpRoot)).find((k) => k.khoi === "cau-chuyen-kinh-doanh")!;
    await luuCauChuyenKinhDoanh(boNaoDir, khoi12.noiDung, ["1", "2", "3", "4", "5", "6", "7"]);
    const st = (await docHoacTaoLoTrinhFile(boNaoDir)).state;
    st.hp2_checks = [true, true, true, true, true];
    await ghiLoTrinhFile(boNaoDir, st);

    let fakeNow = 1_764_300_000_000;
    const writer: CaiDoiWriterLike = {
      docBot: async () => [],
      docBotMoi: async () => [],
      docModel: async () => [],
      docLich: async () => [],
      taoLich: async () => {
        throw new Error("unused");
      },
      teamApply: async (file, opts) => ({
        ok: true,
        dryRun: opts.dryRun,
        file,
        plan: ['bot "Trợ lý điều hành": create'],
        created: opts.dryRun ? 0 : 1,
        changed: 0,
        unchanged: 0,
        deleted: 0,
        applied: !opts.dryRun,
        writes: opts.dryRun ? 0 : 1,
        warnings: []
      })
    };

    const srv = await createOffice3dServer({
      rootDir: tmpRoot,
      port: 0,
      uiDir: path.join(process.cwd(), "office3d", "ui"),
      threeDir: path.join(process.cwd(), "node_modules", "three"),
      enableMausBotBridge: false,
      enableBoNaoBackup: false,
      loTrinhOptions: { writer, now: () => new Date(fakeNow) }
    });
    servers.push(srv);

    const postRaw = (
      urlPath: string,
      bodyStr: string,
      headers: Record<string, string | undefined>
    ) =>
      new Promise<{ status: number; json: Record<string, unknown> }>((resolve, reject) => {
        const clean: Record<string, string> = {};
        for (const [k, v] of Object.entries(headers)) {
          if (v !== undefined) clean[k] = v;
        }
        const req = http.request(
          { host: "127.0.0.1", port: srv.port, method: "POST", path: urlPath, headers: clean },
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
        req.write(bodyStr);
        req.end();
      });

    const baseHeaders = {
      Host: `127.0.0.1:${srv.port}`,
      Origin: `http://127.0.0.1:${srv.port}`,
      [TOKEN_HEADER]: srv.token,
      "X-VanPhongAI": "1",
      "Content-Type": "application/json"
    };
    const b1Body = JSON.stringify({
      business: "Xưởng Nhựa Tiến Phát",
      model: "claude/claude-sonnet-5"
    });

    // Missing Origin, mismatched Origin, missing X-VanPhongAI: 1, wrong Content-Type -> 403
    expect(
      (await postRaw("/api/lo-trinh/b1/xem-truoc", b1Body, { ...baseHeaders, Origin: undefined }))
        .status
    ).toBe(403);
    expect(
      (
        await postRaw("/api/lo-trinh/b1/xem-truoc", b1Body, {
          ...baseHeaders,
          Origin: "http://evil.example:4173"
        })
      ).status
    ).toBe(403);
    expect(
      (
        await postRaw("/api/lo-trinh/gui", JSON.stringify({ buoc: "B2" }), {
          ...baseHeaders,
          "X-VanPhongAI": undefined
        })
      ).status
    ).toBe(403);
    expect(
      (
        await postRaw("/api/lo-trinh/b1/xem-truoc", b1Body, {
          ...baseHeaders,
          "Content-Type": "text/plain"
        })
      ).status
    ).toBe(403);

    // Apply without preview -> 400
    expect(
      (await postRaw("/api/lo-trinh/b1/cai", JSON.stringify({ teamFileSha256: "abc" }), baseHeaders))
        .status
    ).toBe(400);

    // Expired preview (> 10 minutes) -> 400
    const p1 = await postRaw("/api/lo-trinh/b1/xem-truoc", b1Body, baseHeaders);
    expect(p1.status).toBe(200);
    fakeNow += 10 * 60_000 + 1;
    expect(
      (
        await postRaw(
          "/api/lo-trinh/b1/cai",
          JSON.stringify({ teamFileSha256: p1.json.teamFileSha256 }),
          baseHeaders
        )
      ).status
    ).toBe(400);

    // Disk file tampered after preview -> 400
    const p2 = await postRaw("/api/lo-trinh/b1/xem-truoc", b1Body, baseHeaders);
    expect(p2.status).toBe(200);
    await fs.appendFile(
      path.join(tmpRoot, "workspace", "doi", "ban-sinh-b1", "vanphongai-doi.json"),
      "\n",
      "utf8"
    );
    expect(
      (
        await postRaw(
          "/api/lo-trinh/b1/cai",
          JSON.stringify({ teamFileSha256: p2.json.teamFileSha256 }),
          baseHeaders
        )
      ).status
    ).toBe(400);
  });

  it("[S1] verifies B1 duplicate MausBot warning, B4 reinstall preserves model/approval/computer, and HP6 retries docBotMoi & logs partial schedules", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-s1-hp6-"));
    tempDirs.push(tmpRoot);
    await fs.cp(path.join(process.cwd(), "ebook"), path.join(tmpRoot, "ebook"), { recursive: true });
    await fs.cp(path.join(process.cwd(), "mau-bo-nao"), path.join(tmpRoot, "mau-bo-nao"), {
      recursive: true
    });
    const boNaoDir = path.join(tmpRoot, "bo-nao");
    await taoBoNao({ rootDir: tmpRoot, targetDir: boNaoDir });
    const tokenFile = path.join(tmpRoot, "data", "mausbot.token");
    await fs.mkdir(path.dirname(tokenFile), { recursive: true });
    await fs.writeFile(tokenFile, "tok-hp6", "utf8");
    await fs.mkdir(path.join(tmpRoot, "workspace"), { recursive: true });
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "vanphongai.config.json"),
      JSON.stringify({ mausbot: { enabled: true, port: 8799, tokenFile }, boNao: { dir: boNaoDir } }),
      "utf8"
    );

    const khoi12 = (await docKhoiEbook(tmpRoot)).find((k) => k.khoi === "cau-chuyen-kinh-doanh")!;
    await luuCauChuyenKinhDoanh(boNaoDir, khoi12.noiDung, ["1", "2", "3", "4", "5", "6", "7"]);
    await fs.writeFile(
      path.join(boNaoDir, "3-Kien-thuc", "Docs-Wiki", "Ho-so-doanh-nghiep.md"),
      "# Hồ sơ doanh nghiệp\n\nNội dung thật.\n",
      "utf8"
    );

    const st = (await docHoacTaoLoTrinhFile(boNaoDir)).state;
    st.hp2_checks = [true, true, true, true, true];
    st.b2_duyet_ho_so = true;
    st.b3_ghim_tro_ly = true;
    st.b5_du_tri_nho = true;
    for (const vai of B6_VAI_BAT_BUOC) {
      const entry = Object.values(st.b6_vai).find((v) => v.vai === vai)!;
      entry.trang_thai = "xong";
    }
    st.b8_test1 = "dat";
    st.b8_test2 = "dat";
    st.b8_test3 = "dat";
    st.hp3_checks = [true, true, true, true, true, true];
    await ghiLoTrinhFile(boNaoDir, st);

    let liveBots: MausBotWireBot[] = [
      { id: "b-maus", threadId: "t-m", name: "MausBot", defaultBot: true },
      { id: "b-chief", threadId: "t-1", name: "Trợ lý điều hành", chiefOfStaff: true },
      ...B4_MAC_DINH_VAI.map((vai, idx) => ({
        id: `b-${idx + 2}`,
        threadId: `t-${idx + 2}`,
        name: vai
      }))
    ];
    const appliedPayloads: Array<Record<string, unknown>> = [];
    const createdRoutines: Array<{ name: string; botId: string; enabled: boolean }> = [];
    let docBotMoiCallsDuringHp6 = 0;

    const writer: CaiDoiWriterLike = {
      docBot: async () => [],
      docBotMoi: async () => liveBots,
      docModel: async () => [],
      docLich: async () => [
        { id: "r-existing", name: "VanPhongAI · Tổng kết 21:00", botId: "b-chief", enabled: true }
      ],
      taoLich: async (input) => {
        createdRoutines.push({ name: input.name, botId: input.botId, enabled: input.enabled });
        return {
          id: `r-${createdRoutines.length}`,
          name: input.name,
          botId: input.botId,
          enabled: input.enabled
        };
      },
      teamApply: async (file, opts) => {
        appliedPayloads.push(JSON.parse(await fs.readFile(file, "utf8")) as Record<string, unknown>);
        return {
          ok: true,
          dryRun: opts.dryRun,
          file,
          plan: ["ok"],
          created: 0,
          changed: 0,
          unchanged: 11,
          deleted: 0,
          applied: !opts.dryRun,
          writes: 0,
          warnings: []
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
      loTrinhOptions: { writer, botRetryAttempts: 3, botRetryDelayMs: 5 }
    });
    servers.push(srv);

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

    // 1. B1 preview with BOTH MausBot and Trợ lý điều hành -> warns without was
    const b1Dup = await postApi("/api/lo-trinh/b1/xem-truoc", {
      business: "Xưởng Nhựa Tiến Phát",
      model: "claude/claude-sonnet-5"
    });
    expect(b1Dup.status).toBe(200);
    expect(b1Dup.json.doiTenMausBot).toBe(false);
    expect(b1Dup.json.warnings).toContain(
      "Có cả MausBot và Trợ lý điều hành. Hãy xoá hoặc đổi tên một bot trong MausBot rồi xem trước lại nếu muốn gộp"
    );

    // 2. B4 reinstall with existing bots -> omits approval, model, computer
    const b4Re = await postApi("/api/lo-trinh/b4/xem-truoc", {
      business: "Xưởng Nhựa Tiến Phát",
      sanPham: "Hộp thực phẩm",
      khach: "Mẹ bỉm 25-40 tuổi",
      nganSachQuangCao: "300.000đ/ngày",
      mucDungQuangCao: "600.000đ",
      model: "claude/claude-sonnet-5",
      vaiChon: [...B4_MAC_DINH_VAI],
      capNhatChiDan: false
    });
    expect(b4Re.status).toBe(200);
    const b4Bots = appliedPayloads[1]!.bots as Array<Record<string, unknown>>;
    for (const b of b4Bots) {
      expect(b.approval).toBeUndefined();
      expect(b.model).toBeUndefined();
      expect(b.computer).toBeUndefined();
      expect(b.soul).toBeUndefined();
    }

    // 3. HP6 skips duplicate routine & retries docBotMoi -> partial report + Quyet-dinh.md
    let calls = 0;
    writer.docBotMoi = async () => {
      calls += 1;
      // 1st call is evaluateNow() checking HP6 unlocked; subsequent calls (1 initial + 3 retries + 1 final evaluateNow) see only Chief
      if (calls === 1) return liveBots;
      docBotMoiCallsDuringHp6 += 1;
      return [{ id: "b-chief", threadId: "t-1", name: "Trợ lý điều hành", chiefOfStaff: true }];
    };

    const hp6Partial = await postApi("/api/lo-trinh/hp6/tao-lich", {
      mucDungQuangCao: "600.000đ"
    });
    expect(hp6Partial.status).toBe(500);
    expect(String(hp6Partial.json.error)).toContain("Đã tạo 2/5 lịch");
    expect(docBotMoiCallsDuringHp6).toBe(5); // 1 initial + 3 retries + 1 post-sync evaluateNow
    expect(createdRoutines.map((r) => r.name)).not.toContain("VanPhongAI · Tổng kết 21:00");
    const qd = await fs.readFile(path.join(boNaoDir, "3-Kien-thuc", "Quyet-dinh.md"), "utf8");
    expect(qd).toContain("Chủ tạo lịch (Học phần 6): 2 lịch mới (0 đang bật), bỏ qua 1 lịch đã có");
  });

  it("[S2] unlocks Content and Copywriter together after Nghiên cứu thị trường, then Chốt sale only after both finish", async () => {
    const boNaoDir = await makeBoNao();
    const khoi12 = (await docKhoiEbook(process.cwd())).find(
      (k) => k.khoi === "cau-chuyen-kinh-doanh"
    )!;
    await luuCauChuyenKinhDoanh(boNaoDir, khoi12.noiDung, ["1", "2", "3", "4", "5", "6", "7"]);
    await fs.writeFile(
      path.join(boNaoDir, "3-Kien-thuc", "Docs-Wiki", "Ho-so-doanh-nghiep.md"),
      "# Hồ sơ doanh nghiệp\n\nNội dung thật.\n",
      "utf8"
    );

    const allBots: MausBotWireBot[] = [
      { id: "b-1", threadId: "t-1", name: "Trợ lý điều hành", chiefOfStaff: true },
      ...B4_MAC_DINH_VAI.map((vai, idx) => ({
        id: `b-${idx + 2}`,
        threadId: `t-${idx + 2}`,
        name: vai
      }))
    ];

    const st = (await docHoacTaoLoTrinhFile(boNaoDir)).state;
    st.hp2_checks = [true, true, true, true, true];
    st.b2_duyet_ho_so = true;
    st.b3_ghim_tro_ly = true;
    st.b5_du_tri_nho = true;
    await ghiLoTrinhFile(boNaoDir, st);

    const byName = (res: Awaited<ReturnType<typeof danhGiaLoTrinh>>, vai: string) =>
      res.b6Vai.find((v) => v.vai === vai)!;

    // 1. After Media + Nghiên cứu thị trường -> BOTH Content and Copywriter unlock; Chốt sale stays locked
    st.b6_vai["media"]!.trang_thai = "xong";
    await ghiLoTrinhFile(boNaoDir, st);
    const afterMedia = await danhGiaLoTrinh({
      rootDir: process.cwd(),
      boNaoDir,
      existingBots: allBots,
      existingRoutines: []
    });
    expect(byName(afterMedia, "Nghiên cứu thị trường").moKhoa).toBe(true);
    expect(byName(afterMedia, "Content").moKhoa).toBe(false);
    expect(byName(afterMedia, "Copywriter").moKhoa).toBe(false);

    st.b6_vai["nghien-cuu-thi-truong"]!.trang_thai = "xong";
    await ghiLoTrinhFile(boNaoDir, st);
    const afterResearch = await danhGiaLoTrinh({
      rootDir: process.cwd(),
      boNaoDir,
      existingBots: allBots,
      existingRoutines: []
    });
    expect(byName(afterResearch, "Content").moKhoa).toBe(true);
    expect(byName(afterResearch, "Copywriter").moKhoa).toBe(true);
    expect(byName(afterResearch, "Chốt sale").moKhoa).toBe(false);

    // 2. Completing ONLY Copywriter (before Content) succeeds, while Chốt sale stays locked
    st.b6_vai["copywriter"]!.trang_thai = "xong";
    await ghiLoTrinhFile(boNaoDir, st);
    const afterCopyOnly = await danhGiaLoTrinh({
      rootDir: process.cwd(),
      boNaoDir,
      existingBots: allBots,
      existingRoutines: []
    });
    expect(byName(afterCopyOnly, "Copywriter").trangThai).toBe("xong");
    expect(byName(afterCopyOnly, "Content").trangThai).toBe("chua");
    expect(byName(afterCopyOnly, "Chốt sale").moKhoa).toBe(false);

    // 3. Completing Content as well unlocks Chốt sale; optional 5 stay locked until Chốt sale done
    st.b6_vai["content"]!.trang_thai = "xong";
    await ghiLoTrinhFile(boNaoDir, st);
    const afterBoth = await danhGiaLoTrinh({
      rootDir: process.cwd(),
      boNaoDir,
      existingBots: allBots,
      existingRoutines: []
    });
    expect(byName(afterBoth, "Chốt sale").moKhoa).toBe(true);
    expect(byName(afterBoth, "Tech").moKhoa).toBe(false);
    expect(afterBoth.buoc.B6.trangThai).toBe("dang");

    // 4. Completing Chốt sale finishes B6 and unlocks remaining 5 roles
    st.b6_vai["chot-sale"]!.trang_thai = "xong";
    await ghiLoTrinhFile(boNaoDir, st);
    const afterSales = await danhGiaLoTrinh({
      rootDir: process.cwd(),
      boNaoDir,
      existingBots: allBots,
      existingRoutines: []
    });
    expect(afterSales.buoc.B6.trangThai).toBe("xong");
    expect(afterSales.b6Vai.filter((v) => !v.batBuoc).every((v) => v.moKhoa)).toBe(true);
  });

  it("[S3] auto-ticks HP3-XONG 'Trí nhớ chung đã nằm trên Notion' from B5 while B5 table still shows empty Docs-Wiki pages for reference", async () => {
    const boNaoDir = await makeBoNao();
    const khoi12 = (await docKhoiEbook(process.cwd())).find(
      (k) => k.khoi === "cau-chuyen-kinh-doanh"
    )!;
    await luuCauChuyenKinhDoanh(boNaoDir, khoi12.noiDung, ["1", "2", "3", "4", "5", "6", "7"]);
    await fs.writeFile(
      path.join(boNaoDir, "3-Kien-thuc", "Docs-Wiki", "Ho-so-doanh-nghiep.md"),
      "# Hồ sơ doanh nghiệp\n\nNội dung thật.\n",
      "utf8"
    );

    const allBots: MausBotWireBot[] = [
      { id: "b-1", threadId: "t-1", name: "Trợ lý điều hành", chiefOfStaff: true },
      ...B4_MAC_DINH_VAI.map((vai, idx) => ({
        id: `b-${idx + 2}`,
        threadId: `t-${idx + 2}`,
        name: vai
      }))
    ];

    const st = (await docHoacTaoLoTrinhFile(boNaoDir)).state;
    st.hp2_checks = [true, true, true, true, true];
    st.b2_duyet_ho_so = true;
    st.b3_ghim_tro_ly = true;
    for (const vai of B6_VAI_BAT_BUOC) {
      const entry = Object.values(st.b6_vai).find((v) => v.vai === vai)!;
      entry.trang_thai = "xong";
    }
    st.b8_test1 = "dat";
    st.b8_test2 = "dat";
    st.b8_test3 = "dat";

    // B5 NOT ticked yet -> item 3 is auto=true & daTick=false; 7/8 wiki pages still "trong"
    st.b5_du_tri_nho = false;
    await ghiLoTrinhFile(boNaoDir, st);
    const beforeB5 = await danhGiaLoTrinh({
      rootDir: process.cwd(),
      boNaoDir,
      existingBots: allBots,
      existingRoutines: []
    });
    expect(beforeB5.buoc.B5.trangThai).toBe("dang");
    expect(beforeB5.docsWiki.filter((p) => p.trangThai === "trong")).toHaveLength(7);
    expect(beforeB5.hp3Checklist[3]!.noiDung).toBe("Trí nhớ chung đã nằm trên Notion");
    expect(beforeB5.hp3Checklist[3]!.tuDong).toBe(true);
    expect(beforeB5.hp3Checklist[3]!.daTick).toBe(false);

    // Owner ticks B5 -> item 3 auto-ticks true, HP3-XONG becomes xong, HP6 unlocks, while 7/8 wiki table still shows "trong"
    st.b5_du_tri_nho = true;
    await ghiLoTrinhFile(boNaoDir, st);
    const afterB5 = await danhGiaLoTrinh({
      rootDir: process.cwd(),
      boNaoDir,
      existingBots: allBots,
      existingRoutines: []
    });
    expect(afterB5.buoc.B5.trangThai).toBe("xong");
    expect(afterB5.docsWiki.filter((p) => p.trangThai === "trong")).toHaveLength(7);
    expect(afterB5.docsWiki.filter((p) => p.trangThai === "co_noi_dung")).toHaveLength(1);
    expect(afterB5.hp3Checklist[3]!.tuDong).toBe(true);
    expect(afterB5.hp3Checklist[3]!.daTick).toBe(true);
    expect(afterB5.buoc["HP3-XONG"].trangThai).toBe("xong");
    expect(afterB5.buoc["HP6-LICH"].moKhoa).toBe(true);
  });
});
