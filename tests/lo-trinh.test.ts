import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { docKhoiEbook } from "../doi/ebook.js";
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
import { taoBoNao } from "../scripts/bo-nao-tao.js";

describe("[G1] office3d/server/lo-trinh.ts", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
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

    // Pass all 3 tests + tick manual item 3 (since only 1/8 Docs-Wiki filled) -> HP3-XONG done, HP6-LICH unlocks
    const loaded4 = (await docHoacTaoLoTrinhFile(boNaoDir)).state;
    loaded4.b8_test1 = "dat";
    loaded4.b8_test2 = "dat";
    loaded4.b8_test3 = "dat";
    loaded4.hp3_checks[3] = true;
    await ghiLoTrinhFile(boNaoDir, loaded4);

    const r4 = await danhGiaLoTrinh({
      rootDir: process.cwd(),
      boNaoDir,
      existingBots: allBots,
      existingRoutines: []
    });
    expect(r4.buoc.B8.trangThai).toBe("xong");
    expect(r4.buoc["HP3-XONG"].trangThai).toBe("xong");
    expect(r4.buoc["HP6-LICH"].moKhoa).toBe(true);
    expect(r4.buoc["HP6-LICH"].trangThai).toBe("chua");
  });
});
