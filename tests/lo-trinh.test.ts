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
  CAU_DUYET_HO_SO_DOANH_NGHIEP,
  CAU_TEST2_CHOT_SALE,
  CAU_TEST3_QUANG_CAO,
  DONG_DAU_BAT_DAU_PHONG_VAN,
  GHI_CHU_TU_KIEM_TEST1,
  danhGiaLoTrinh,
  docCauChuyenKinhDoanh,
  docHoacTaoLoTrinhFile,
  getLoTrinhFilePath,
  ghiLoTrinhFile,
  luuCauChuyenKinhDoanh,
  parseLoTrinhMarkdown,
  serializeLoTrinhMarkdown,
  taoNoiDungBatDauPhongVan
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
    expect(raw).toContain("- [ ] **B1**");
    expect(raw).not.toContain("**HP2**");
    expect(raw).toContain("- [ ] **HP6-LICH**");

    state.buoc.B1.ghi_chu = 'Đã họp sáng: "cài Trợ lý"';
    state.b6_media_cam_giac = "tin cậy, thực chiến";
    state.b8_test1 = "truot";
    state.b8_test1_chu_de = "chăm sóc da mùa hè";
    state.b8_test1_ghi_chu = "Trợ lý tự viết thay vì giao Content";
    state.da_gui.B2 = { send_id: "abc123", thoi_diem: "2026-11-28 14:00", ky_tu: 420 };

    await ghiLoTrinhFile(boNaoDir, state);
    const reparsed = parseLoTrinhMarkdown(await fs.readFile(filePath, "utf8"));
    expect(reparsed.buoc.B1.ghi_chu).toBe('Đã họp sáng: "cài Trợ lý"');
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

  it("enforces strict sequential step locking from B1 (no HP2) and B6 role unlock order through HP6-LICH", async () => {
    const boNaoDir = await makeBoNao();

    const allBots = [
      { id: "b-1", threadId: "t-1", name: "Trợ lý điều hành", chiefOfStaff: true },
      ...B4_MAC_DINH_VAI.map((vai, idx) => ({
        id: `b-${idx + 2}`,
        threadId: `t-${idx + 2}`,
        name: vai
      }))
    ];

    // Starting fresh with NO chief bot: B1 is unlocked first, B2..HP6 remain locked
    const r0 = await danhGiaLoTrinh({
      rootDir: process.cwd(),
      boNaoDir,
      existingBots: [{ id: "b-maus", threadId: "t-m", name: "MausBot", defaultBot: true }],
      existingRoutines: []
    });
    expect(r0.buoc.B1.moKhoa).toBe(true);
    expect(r0.buoc.B1.trangThai).toBe("chua");
    expect(r0.buocHienTai.nhanNgan).toBe("Bước 1/8 · Cài Trợ lý");
    expect(r0.buoc.B2.moKhoa).toBe(false);
    expect(r0.buoc["HP6-LICH"].moKhoa).toBe(false);

    // Once Trợ lý điều hành (chiefOfStaff=true) exists -> B1 auto-completes, B2 unlocks
    const r1 = await danhGiaLoTrinh({
      rootDir: process.cwd(),
      boNaoDir,
      existingBots: [allBots[0]!],
      existingRoutines: []
    });
    expect(r1.buoc.B1.moKhoa).toBe(true);
    expect(r1.buoc.B1.trangThai).toBe("xong");
    expect(r1.buoc.B2.moKhoa).toBe(true);
    expect(r1.buoc.B2.trangThai).toBe("chua");
    expect(r1.buocHienTai.nhanNgan).toBe("Bước 2/8 · Phỏng vấn");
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

  it("[G2/H5] redirects /lo-trinh.html (302 -> /), embeds roadmap pill on 3D page, returns 410 on retired /cau-chuyen, and runs B1 first without schedules", async () => {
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

    // 3D page embeds roadmap progress pill instead of /lo-trinh.html link; GET /lo-trinh.html returns 302 -> /
    const indexHtml = await (await fetch(`${srv.baseUrl}/`)).text();
    expect(indexHtml).not.toContain('href="/lo-trinh.html"');
    expect(indexHtml).toContain('id="btn-roadmap-progress"');
    const ltRedir = await fetch(`${srv.baseUrl}/lo-trinh.html`, { redirect: "manual" });
    expect(ltRedir.status).toBe(302);
    expect(ltRedir.headers.get("location")).toBe("/");

    // Retired HP2 /api/lo-trinh/cau-chuyen returns 410 Gone
    const retiredRes = await postApi("/api/lo-trinh/cau-chuyen", {
      traLoi: ["M1", "M2", "M3", "M4", "M5", "M6", "M7"]
    });
    expect(retiredRes.status).toBe(410);

    // HP6 stays blocked while earlier steps not finished
    const hp6Blocked = await postApi("/api/lo-trinh/hp6/tao-lich", {
      mucDungQuangCao: "600.000đ"
    });
    expect(hp6Blocked.status).toBe(400);

    // B1 is immediately unlocked as the first step -> preview + apply creates ONLY 1 bot (approval=full) and 0 schedules
    const b1Prev = await postApi("/api/lo-trinh/b1/xem-truoc", {
      business: "Xưởng Nhựa Tiến Phát",
      model: "claude/claude-sonnet-5"
    });
    expect(b1Prev.status).toBe(200);
    expect(b1Prev.json.soBot).toBe(1);
    expect(b1Prev.json.doiTenMausBot).toBe(true);
    expect((applyPayloads[0]!.bots as Array<{ approval?: string }>)[0]?.approval).toBe("full");
    expect((applyPayloads[0]!.bots as unknown[]).length).toBe(1);
    expect((applyPayloads[0]!.teams as unknown[]).length).toBe(4);

    const b1Apply = await postApi("/api/lo-trinh/b1/cai", {
      teamFileSha256: b1Prev.json.teamFileSha256
    });
    expect(b1Apply.status).toBe(200);
    expect(taoLichCalls).toBe(0);
    expect((b1Apply.json.buocB1 as { trangThai: string }).trangThai).toBe("xong");
  });

  it("[G3/H5] POST /api/lo-trinh/gui builds exact B2 interview/approve/fix, B4, B6_MEDIA, and B8 Test 1/2/3 messages to the right bots", async () => {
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
    await fs.mkdir(path.join(tmpRoot, "workspace", "doi"), { recursive: true });
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "vanphongai.config.json"),
      JSON.stringify({ mausbot: { enabled: true, port: 8799, tokenFile }, boNao: { dir: boNaoDir } }),
      "utf8"
    );
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "doi", "thong-tin.json"),
      JSON.stringify({
        business: "Xưởng Nhựa Tiến Phát",
        sanPham: "Hộp thực phẩm chịu nhiệt",
        khach: "Mẹ bỉm 25-40 tuổi",
        nganSachQuangCao: "300.000đ/ngày",
        model: "claude/claude-sonnet-5"
      }),
      "utf8"
    );

    const khoiList = await docKhoiEbook(tmpRoot);
    const khoi12 = khoiList.find((k) => k.khoi === "cau-chuyen-kinh-doanh")!;
    const khoi13 = khoiList.find((k) => k.khoi === "phong-van")!;
    const khoi14 = khoiList.find((k) => k.khoi === "de-xuat-doi")!;

    await fs.writeFile(
      path.join(boNaoDir, "3-Kien-thuc", "Docs-Wiki", "Ho-so-doanh-nghiep.md"),
      "# Hồ sơ doanh nghiệp\n\nĐã phỏng vấn xong.\n",
      "utf8"
    );

    // Pre-unlock B2, B4, B6, B8 for focused send testing
    const st = (await docHoacTaoLoTrinhFile(boNaoDir)).state;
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

    const sentRecords: Array<{ botId: string; text: string; sendId: string }> = [];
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
      guiTinChoBot: async (botId, text, sendId) => {
        const deduped = seenSendIds.has(sendId);
        if (!deduped) {
          seenSendIds.add(sendId);
          sentRecords.push({ botId, text, sendId });
        }
        return {
          ok: true,
          botId,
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

    // B2 ("Bắt đầu phỏng vấn"): exact VanPhongAI header + 7 titles without [ĐIỀN] + blank line + verbatim block 13
    const expectedB2 = taoNoiDungBatDauPhongVan(khoi12.noiDung, khoi13.noiDung);
    expect(expectedB2.startsWith(`${DONG_DAU_BAT_DAU_PHONG_VAN}\n1. `)).toBe(true);
    expect(expectedB2).not.toContain("[ĐIỀN]");
    expect(expectedB2.endsWith(`\n\n${khoi13.noiDung}`)).toBe(true);

    const b2First = await postGui({ buoc: "B2" });
    expect(b2First.status).toBe(200);
    const b2Second = await postGui({ buoc: "B2" });
    expect(b2Second.status).toBe(200);
    expect(b2Second.json.sendId).toBe(b2First.json.sendId);
    expect(b2Second.json.deduped).toBe(true);
    expect(sentRecords[0]!.botId).toBe("b-chief");
    expect(sentRecords[0]!.text).toBe(expectedB2);

    // B2_DUYET sends exact "Hồ sơ doanh nghiệp đã duyệt."
    const b2Duyet = await postGui({ buoc: "B2_DUYET" });
    expect(b2Duyet.status).toBe(200);
    expect(sentRecords[1]!.botId).toBe("b-chief");
    expect(sentRecords[1]!.text).toBe(CAU_DUYET_HO_SO_DOANH_NGHIEP);

    // B2_SUA sends fix notes to Trợ lý
    const b2Sua = await postGui({ buoc: "B2_SUA", ghiChuSua: "Sửa lại giá thành 299k/bộ" });
    expect(b2Sua.status).toBe(200);
    expect(sentRecords[2]!.botId).toBe("b-chief");
    expect(sentRecords[2]!.text).toBe("Sửa lại giá thành 299k/bộ");

    // B4: exact verbatim block 14
    const b4Res = await postGui({ buoc: "B4" });
    expect(b4Res.status).toBe(200);
    expect(sentRecords[3]!.botId).toBe("b-chief");
    expect(sentRecords[3]!.text).toBe(khoi14.noiDung);

    // B6_MEDIA: direct send to Media bot with filled block 17
    const b6MediaRes = await postGui({ buoc: "B6_MEDIA", camGiac: "tin cậy, thực chiến" });
    expect(b6MediaRes.status).toBe(200);
    const mediaBotId = allBots.find((b) => b.name === "Media")!.id;
    expect(sentRecords[4]!.botId).toBe(mediaBotId);
    expect(sentRecords[4]!.text).toContain("Xưởng Nhựa Tiến Phát");
    expect(sentRecords[4]!.text).toContain("tin cậy, thực chiến");
    expect(sentRecords[4]!.text).not.toContain("[ĐIỀN");

    // B8 Test 1 (Trợ lý), Test 2 (Chốt sale), Test 3 (Quảng cáo)
    const b8Res = await postGui({ buoc: "B8", chuDe: "hộp thực phẩm chịu nhiệt" });
    expect(b8Res.status).toBe(200);
    expect(sentRecords[5]!.botId).toBe("b-chief");
    expect(sentRecords[5]!.text).toBe(
      "Viết giúp anh một kịch bản video về hộp thực phẩm chịu nhiệt"
    );

    const b8T2 = await postGui({ buoc: "B8_TEST2" });
    expect(b8T2.status).toBe(200);
    expect(sentRecords[6]!.botId).toBe(allBots.find((b) => b.name === "Chốt sale")!.id);
    expect(sentRecords[6]!.text).toBe(CAU_TEST2_CHOT_SALE);

    const b8T3 = await postGui({ buoc: "B8_TEST3" });
    expect(b8T3.status).toBe(200);
    expect(sentRecords[7]!.botId).toBe(allBots.find((b) => b.name === "Quảng cáo")!.id);
    expect(sentRecords[7]!.text).toBe(CAU_TEST3_QUANG_CAO);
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

    await fs.writeFile(
      path.join(boNaoDir, "3-Kien-thuc", "Docs-Wiki", "Ho-so-doanh-nghiep.md"),
      "# Hồ sơ doanh nghiệp\n\nNội dung thật.\n",
      "utf8"
    );

    const st = (await docHoacTaoLoTrinhFile(boNaoDir)).state;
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

  it("[U4] auto-passes Test 1 only on a newer Content task after sending Test 1, lets Owner override to truot, never auto-passes Test 2/3, and unlocks HP3-XONG when all 3 pass", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-u4-b8-"));
    tempDirs.push(tmpRoot);
    await fs.cp(path.join(process.cwd(), "ebook"), path.join(tmpRoot, "ebook"), { recursive: true });
    await fs.cp(path.join(process.cwd(), "mau-bo-nao"), path.join(tmpRoot, "mau-bo-nao"), {
      recursive: true
    });
    const boNaoDir = path.join(tmpRoot, "bo-nao");
    await taoBoNao({ rootDir: tmpRoot, targetDir: boNaoDir });
    const tokenFile = path.join(tmpRoot, "data", "mausbot.token");
    await fs.mkdir(path.dirname(tokenFile), { recursive: true });
    await fs.writeFile(tokenFile, "tok-u4", "utf8");
    await fs.mkdir(path.join(tmpRoot, "workspace"), { recursive: true });
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "vanphongai.config.json"),
      JSON.stringify({ mausbot: { enabled: true, port: 8799, tokenFile }, boNao: { dir: boNaoDir } }),
      "utf8"
    );

    // Advance roadmap to B8 unlocked
    await fs.writeFile(
      path.join(boNaoDir, "3-Kien-thuc", "Docs-Wiki", "Ho-so-doanh-nghiep.md"),
      "# Hồ sơ doanh nghiệp\n\nNội dung thật.\n",
      "utf8"
    );
    const st = (await docHoacTaoLoTrinhFile(boNaoDir)).state;
    st.b2_duyet_ho_so = true;
    st.b3_ghim_tro_ly = true;
    st.b4_vai_chon = ["Nghiên cứu thị trường", "Content", "Copywriter", "Media", "Chốt sale", "Quảng cáo"];
    st.b5_du_tri_nho = true;
    for (const vai of B6_VAI_BAT_BUOC) {
      const entry = Object.values(st.b6_vai).find((v) => v.vai === vai)!;
      entry.trang_thai = "xong";
    }
    await ghiLoTrinhFile(boNaoDir, st);

    // Pre-existing Content task BEFORE sending Test 1
    const tasksDir = path.join(boNaoDir, "1-Du-an", "Tasks");
    await fs.writeFile(
      path.join(tasksDir, "T-20261128-001-bai-cu.md"),
      "---\ntrang_thai: Todo\nai_lam: \"Content\"\n---\n# Bài cũ từ B6\n",
      "utf8"
    );

    const liveBots: MausBotWireBot[] = [
      { id: "b-chief", threadId: "t-1", name: "Trợ lý điều hành", chiefOfStaff: true },
      { id: "b-nc", threadId: "t-2", name: "Nghiên cứu thị trường" },
      { id: "b-ct", threadId: "t-3", name: "Content" },
      { id: "b-cp", threadId: "t-4", name: "Copywriter" },
      { id: "b-md", threadId: "t-5", name: "Media" },
      { id: "b-cs", threadId: "t-6", name: "Chốt sale" },
      { id: "b-qc", threadId: "t-7", name: "Quảng cáo" }
    ];

    const writer: CaiDoiWriterLike = {
      docBot: async () => liveBots,
      docBotMoi: async () => liveBots,
      docModel: async () => [],
      docLich: async () => [],
      taoLich: async () => {
        throw new Error("unused");
      },
      teamApply: async () => {
        throw new Error("unused");
      },
      guiTinChoBot: async (botId, text, sendId) => ({
        ok: true,
        botId,
        sendId,
        kyTu: text.length,
        dryRun: false
      })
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

    const postJson = (urlPath: string, payload: unknown) =>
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

    const getState = async () =>
      (await (await fetch(`${srv.baseUrl}/api/lo-trinh/trang-thai`)).json()) as {
        loTrinh: {
          buoc: Record<string, { moKhoa: boolean; trangThai: string }>;
          buocHienTai: { id: string };
          b8: { test1: string; test1GhiChu: string; test2: string; test3: string };
        };
      };

    // 1. Old Content task does NOT auto-pass Test 1 before or immediately after sending Test 1
    expect((await getState()).loTrinh.b8.test1).toBe("chua");
    expect((await postJson("/api/lo-trinh/gui", { buoc: "B8", chuDe: "hộp nhựa an toàn" })).status).toBe(200);
    expect((await getState()).loTrinh.b8.test1).toBe("chua");

    // 2. Newer task assigned to someone else (e.g. Chốt sale / Quảng cáo) does NOT auto-pass Test 1, Test 2, or Test 3
    await fs.writeFile(
      path.join(tasksDir, "T-20261128-002-sale.md"),
      "---\ntrang_thai: Todo\nai_lam: Chốt sale\n---\n# Việc sale\n",
      "utf8"
    );
    await fs.writeFile(
      path.join(tasksDir, "T-20261128-003-ads.md"),
      "---\ntrang_thai: Todo\nai_lam: Quảng cáo\n---\n# Việc ads\n",
      "utf8"
    );
    const afterNonContent = await getState();
    expect(afterNonContent.loTrinh.b8.test1).toBe("chua");
    expect(afterNonContent.loTrinh.b8.test2).toBe("chua");
    expect(afterNonContent.loTrinh.b8.test3).toBe("chua");

    // 3. Newer task T-20261128-004 assigned to Content auto-passes Test 1 with exact note
    await fs.writeFile(
      path.join(tasksDir, "T-20261128-004-kich-ban.md"),
      "---\ntrang_thai: Todo\nai_lam: Content\n---\n# Viết kịch bản hộp nhựa\n",
      "utf8"
    );
    const afterContentTask = await getState();
    expect(afterContentTask.loTrinh.b8.test1).toBe("dat");
    expect(afterContentTask.loTrinh.b8.test1GhiChu).toBe(GHI_CHU_TU_KIEM_TEST1);
    expect(afterContentTask.loTrinh.b8.test2).toBe("chua");
    expect(afterContentTask.loTrinh.b8.test3).toBe("chua");

    // 4. Owner can still override Test 1 to "truot" and it stays "truot"
    expect((await postJson("/api/lo-trinh/tick", { b8Test: { so: 1, ketQua: "truot" } })).status).toBe(200);
    expect((await getState()).loTrinh.b8.test1).toBe("truot");

    // 5. Passing all 3 tests completes B8 and unlocks HP3-XONG
    expect((await postJson("/api/lo-trinh/tick", { b8Test: { so: 1, ketQua: "dat" } })).status).toBe(200);
    expect((await postJson("/api/lo-trinh/tick", { b8Test: { so: 2, ketQua: "dat" } })).status).toBe(200);
    expect((await getState()).loTrinh.buoc["HP3-XONG"]!.moKhoa).toBe(false);
    expect((await postJson("/api/lo-trinh/tick", { b8Test: { so: 3, ketQua: "dat" } })).status).toBe(200);

    const finalState = await getState();
    expect(finalState.loTrinh.buoc.B8!.trangThai).toBe("xong");
    expect(finalState.loTrinh.buoc["HP3-XONG"]!.moKhoa).toBe(true);
    expect(finalState.loTrinh.buocHienTai.id).toBe("HP3-XONG");
  });

  it("[U5] allows adding Quảng cáo after B4 is already xong: new bot gets approval full & Quà 01 SOUL, existing bots omit approval/model/computer, B6 adds optional role, and B8 Test 3 sends cleanly", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-u5-b4-add-"));
    tempDirs.push(tmpRoot);
    await fs.cp(path.join(process.cwd(), "ebook"), path.join(tmpRoot, "ebook"), { recursive: true });
    await fs.cp(path.join(process.cwd(), "mau-bo-nao"), path.join(tmpRoot, "mau-bo-nao"), {
      recursive: true
    });
    const boNaoDir = path.join(tmpRoot, "bo-nao");
    await taoBoNao({ rootDir: tmpRoot, targetDir: boNaoDir });
    const tokenFile = path.join(tmpRoot, "data", "mausbot.token");
    await fs.mkdir(path.dirname(tokenFile), { recursive: true });
    await fs.writeFile(tokenFile, "tok-u5", "utf8");
    await fs.mkdir(path.join(tmpRoot, "workspace", "doi"), { recursive: true });
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "vanphongai.config.json"),
      JSON.stringify({ mausbot: { enabled: true, port: 8799, tokenFile }, boNao: { dir: boNaoDir } }),
      "utf8"
    );
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "doi", "thong-tin.json"),
      JSON.stringify({
        business: "Xưởng Nhựa Tiến Phát",
        sanPham: "Hộp thực phẩm PP",
        khach: "Mẹ bỉm 25-40 tuổi",
        nganSachQuangCao: "300.000đ/ngày",
        mucDungQuangCao: "600.000đ",
        model: "claude/claude-sonnet-5",
        modelTheoBot: { "Trợ lý điều hành": "claude/claude-sonnet-5" }
      }),
      "utf8"
    );
    await fs.writeFile(
      path.join(boNaoDir, "3-Kien-thuc", "Docs-Wiki", "Ho-so-doanh-nghiep.md"),
      "# Hồ sơ doanh nghiệp\n\nXưởng Nhựa Tiến Phát bán hộp thực phẩm PP.\n",
      "utf8"
    );

    const initial5Roles = ["Nghiên cứu thị trường", "Content", "Copywriter", "Media", "Chốt sale"];
    const st = (await docHoacTaoLoTrinhFile(boNaoDir)).state;
    st.b2_duyet_ho_so = true;
    st.b3_ghim_tro_ly = true;
    st.b4_vai_chon = [...initial5Roles];
    st.b5_du_tri_nho = true;
    for (const vai of B6_VAI_BAT_BUOC) {
      const entry = Object.values(st.b6_vai).find((v) => v.vai === vai)!;
      entry.trang_thai = "xong";
    }
    st.b8_test1 = "dat";
    st.b8_test2 = "dat";
    await ghiLoTrinhFile(boNaoDir, st);

    const liveBots: MausBotWireBot[] = [
      { id: "b-chief", threadId: "t-1", name: "Trợ lý điều hành", chiefOfStaff: true },
      ...initial5Roles.map((vai, idx) => ({
        id: `b-init-${idx + 1}`,
        threadId: `t-init-${idx + 1}`,
        name: vai
      }))
    ];

    const teamPayloads: Array<{ dryRun: boolean; json: Record<string, unknown>; outDir: string }> = [];
    const sentMessages: Array<{ botId: string; text: string }> = [];

    const writer: CaiDoiWriterLike = {
      docBot: async () => liveBots,
      docBotMoi: async () => liveBots,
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
        throw new Error("unused");
      },
      teamApply: async (file, opts) => {
        const json = JSON.parse(await fs.readFile(file, "utf8")) as Record<string, unknown>;
        teamPayloads.push({ dryRun: opts.dryRun, json, outDir: path.dirname(file) });
        if (!opts.dryRun) {
          const botsArr = json.bots as Array<{ name: string }>;
          for (const b of botsArr) {
            if (!liveBots.some((lb) => lb.name === b.name)) {
              liveBots.push({
                id: `b-added-${liveBots.length + 1}`,
                threadId: `t-added-${liveBots.length + 1}`,
                name: b.name
              });
            }
          }
        }
        return {
          ok: true,
          dryRun: opts.dryRun,
          file,
          plan: ['bot "Quảng cáo": create'],
          created: 1,
          changed: 0,
          unchanged: 6,
          deleted: 0,
          applied: !opts.dryRun,
          writes: opts.dryRun ? 0 : 1,
          warnings: []
        };
      },
      guiTinChoBot: async (botId, text, sendId) => {
        sentMessages.push({ botId, text });
        return { ok: true, botId, sendId, kyTu: text.length, dryRun: false };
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

    const getState = async () =>
      (await (await fetch(`${srv.baseUrl}/api/lo-trinh/trang-thai`)).json()) as {
        vaiTro: Array<{ vai: string; daCoTrongMausBot: boolean }>;
        loTrinh: {
          buoc: Record<string, { moKhoa: boolean; trangThai: string }>;
          buocHienTai: { id: string };
          b4VaiChon: string[];
          b6Vai: Array<{ vai: string; batBuoc: boolean; moKhoa: boolean }>;
        };
      };

    // Before adding Quảng cáo: B4 is xong, B8 is active, Quảng cáo is NOT in MausBot and NOT in b6Vai
    const beforeAdd = await getState();
    expect(beforeAdd.loTrinh.buoc.B4!.trangThai).toBe("xong");
    expect(beforeAdd.loTrinh.buocHienTai.id).toBe("B8");
    expect(beforeAdd.vaiTro.find((v) => v.vai === "Quảng cáo")?.daCoTrongMausBot).toBe(false);
    expect(beforeAdd.loTrinh.b6Vai.some((v) => v.vai === "Quảng cáo")).toBe(false);

    // 1. Preview adding Quảng cáo at B4 -> union of 6 specialist roles (+ Trợ lý = 7 bots)
    const prevRes = await postApi("/api/lo-trinh/b4/xem-truoc", {
      sanPham: "Hộp thực phẩm PP",
      khach: "Mẹ bỉm 25-40 tuổi",
      nganSachQuangCao: "300.000đ/ngày",
      mucDungQuangCao: "600.000đ",
      model: "claude/claude-sonnet-5",
      vaiChon: ["Quảng cáo"]
    });
    expect(prevRes.status).toBe(200);
    expect(prevRes.json.themVaiMoi).toEqual(["Quảng cáo"]);
    expect(prevRes.json.soBot).toBe(7);

    // Preview does NOT lock B8 prematurely before apply
    const midState = await getState();
    expect(midState.loTrinh.buoc.B4!.trangThai).toBe("xong");
    expect(midState.loTrinh.buocHienTai.id).toBe("B8");

    // Inspect generated team file: ONLY Quảng cáo has approval/model/computer/soul; 6 existing bots omit all of them
    const generatedBots = teamPayloads[0]!.json.bots as Array<Record<string, unknown>>;
    expect(generatedBots).toHaveLength(7);
    const adsBot = generatedBots.find((b) => b.name === "Quảng cáo")!;
    expect(adsBot).toBeDefined();
    expect(adsBot.approval).toBe("full");
    expect(adsBot.computer).toBe("off");
    expect(adsBot.model).toBe("claude/claude-sonnet-5");
    expect(typeof adsBot.description).toBe("string");
    expect((adsBot.description as string).length).toBeGreaterThan(10);
    const adsSoulRel = (adsBot.soul as { file: string }).file;
    const adsSoulContent = await fs.readFile(path.join(teamPayloads[0]!.outDir, adsSoulRel), "utf8");
    expect(adsSoulContent).toContain("300.000đ/ngày");
    expect(adsSoulContent).not.toContain("[ĐIỀN");

    for (const oldBot of generatedBots.filter((b) => b.name !== "Quảng cáo")) {
      expect(oldBot.approval).toBeUndefined();
      expect(oldBot.model).toBeUndefined();
      expect(oldBot.computer).toBeUndefined();
      expect(oldBot.soul).toBeUndefined();
    }

    // 2. Apply ("Thêm vai đã chọn") -> Quảng cáo added, b4VaiChon merged, B4 stays xong, B6 gets optional Quảng cáo
    const applyRes = await postApi("/api/lo-trinh/b4/cai", {
      teamFileSha256: prevRes.json.teamFileSha256
    });
    expect(applyRes.status).toBe(200);

    const afterAdd = await getState();
    expect(afterAdd.loTrinh.buoc.B4!.trangThai).toBe("xong");
    expect(afterAdd.loTrinh.b4VaiChon).toEqual([
      "Nghiên cứu thị trường",
      "Content",
      "Copywriter",
      "Media",
      "Quảng cáo",
      "Chốt sale"
    ]);
    expect(afterAdd.vaiTro.find((v) => v.vai === "Quảng cáo")?.daCoTrongMausBot).toBe(true);
    const b6Ads = afterAdd.loTrinh.b6Vai.find((v) => v.vai === "Quảng cáo");
    expect(b6Ads).toEqual(expect.objectContaining({ vai: "Quảng cáo", batBuoc: false, moKhoa: true }));
    expect(afterAdd.loTrinh.buoc.B6!.trangThai).toBe("xong");
    expect(afterAdd.loTrinh.buocHienTai.id).toBe("B8");

    // 3. Now B8 Test 3 sends cleanly to Quảng cáo
    const t3Send = await postApi("/api/lo-trinh/gui", { buoc: "B8_TEST3" });
    expect(t3Send.status).toBe(200);
    const adsWireBot = liveBots.find((b) => b.name === "Quảng cáo")!;
    expect(sentMessages).toEqual([{ botId: adsWireBot.id, text: CAU_TEST3_QUANG_CAO }]);
  });
});
