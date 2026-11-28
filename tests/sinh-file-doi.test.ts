import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { docEbookQua01, docKhoiEbook, timBienTrongVanBan } from "../doi/ebook.js";
import {
  BRIEF_CACH_HOI_CHU,
  BRIEF_GIAO_VIEC_BAN_DIEU_HANH,
  BRIEF_PHOI_HOP_PHONG_BAN,
  DEFAULT_BOT_APPROVAL,
  DEFAULT_BOT_COMPUTER,
  MAX_SOUL_OR_BRIEF_BYTES,
  THONG_BAO_QUYEN_FULL,
  sinhFileDoi,
  TEAM_ORDER,
  type ThongTinDoi
} from "../doi/sinh-file-doi.js";
import { toAsciiSlug } from "../office3d/server/sao-luu-bo-nao.js";

describe("[B4/C0/C1] doi/sinh-file-doi.ts", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("[C1] generates 11-bot team file with verbatim 10 ebook blocks, approval table, and modelTheoBot", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-c1-"));
    tempDirs.push(tmpRoot);

    const outDir = path.join(tmpRoot, "ban-sinh");
    const boNaoDir = path.join(tmpRoot, "bo-nao");
    const mauPath = path.join(process.cwd(), "doi", "thong-tin.mau.json");
    const mau = JSON.parse(await fs.readFile(mauPath, "utf8")) as ThongTinDoi;
    const customInfo: ThongTinDoi = {
      ...mau,
      modelTheoBot: {
        Tech: "claude/claude-opus-5",
        "Nghiên cứu thị trường": "google/gemini-3"
      }
    };

    const res = await sinhFileDoi({
      rootDir: process.cwd(),
      thongTin: customInfo,
      boNaoDir,
      outDir
    });

    expect(res.soBot).toBe(11);
    expect(res.soTeam).toBe(4);
    expect(res.teamFileSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(res.maxSoulBytes).toBeLessThanOrEqual(MAX_SOUL_OR_BRIEF_BYTES);
    expect(res.maxBriefBytes).toBeLessThanOrEqual(MAX_SOUL_OR_BRIEF_BYTES);
    expect(res.boNaoDaGhi).toHaveLength(12);
    expect(res.boNaoDaBoQua).toEqual([]);

    const teamFile = JSON.parse(await fs.readFile(res.teamFilePath, "utf8")) as {
      version: number;
      engines: Record<string, unknown>;
      teams: Array<{ name: string; brief: string; prune: boolean }>;
      bots: Array<{
        name: string;
        team: string;
        chief?: boolean;
        manages?: string[];
        soul: { file: string };
        model: string;
        approval: string;
        computer: string;
        cwd: string;
        skills: Array<{ file: string; enabled: boolean }>;
      }>;
    };

    const [ebook, khoiList] = await Promise.all([
      docEbookQua01(process.cwd()),
      docKhoiEbook(process.cwd())
    ]);
    const khoiMap = new Map(khoiList.map((k) => [k.khoi, k]));
    const quyTacGhiChep = khoiMap.get("quy-tac-ghi-chep")!.noiDung;
    const moTaUyQuyen = khoiMap.get("mo-ta-uy-quyen")!.noiDung;
    const tuChamLop1 = khoiMap.get("tu-cham-lop-1")!.noiDung;
    const kichBanHop = khoiMap.get("kich-ban-hop")!.noiDung;
    const khiCoLoi = khoiMap.get("khi-co-loi")!.noiDung;

    expect(teamFile.version).toBe(1);
    expect(teamFile.engines).toEqual({});
    expect(teamFile.teams.map((t) => t.name)).toEqual([...TEAM_ORDER]);
    for (const team of teamFile.teams) {
      expect(team.brief).toContain(path.resolve(boNaoDir));
      expect(team.brief).toContain(`\n\n${quyTacGhiChep}\n\n`);
      expect(Buffer.byteLength(team.brief, "utf8")).toBeLessThanOrEqual(MAX_SOUL_OR_BRIEF_BYTES);
      expect(timBienTrongVanBan(team.brief)).toEqual([]);
    }

    expect(teamFile.bots).toHaveLength(11);
    const chiefs = teamFile.bots.filter((b) => b.chief === true);
    expect(chiefs).toHaveLength(1);
    expect(chiefs[0]!.name).toBe("Trợ lý điều hành");
    expect(THONG_BAO_QUYEN_FULL).toBe(
      "Mọi bot chạy Tự động toàn quyền (Chủ chọn ngày 2026-11-28)"
    );

    for (let i = 0; i < ebook.hoSo.length; i++) {
      const src = ebook.hoSo[i]!;
      const bot = teamFile.bots[i]!;

      expect(bot.name).toBe(src.vai);
      expect(bot.team).toBe(src.phong);
      expect(bot.cwd).toBe(path.resolve(boNaoDir));
      expect(bot.approval).toBe(DEFAULT_BOT_APPROVAL);
      expect(bot.approval).toBe("full");
      expect(bot.computer).toBe(DEFAULT_BOT_COMPUTER);
      expect(bot.computer).toBe("off");

      const expectedModel = customInfo.modelTheoBot?.[src.vai] ?? customInfo.model;
      expect(bot.model).toBe(expectedModel);

      // SOUL check character-by-character with block ordering
      const generatedSoul = await fs.readFile(path.join(outDir, bot.soul.file), "utf8");
      expect(Buffer.byteLength(generatedSoul.trimEnd(), "utf8")).toBeLessThanOrEqual(
        MAX_SOUL_OR_BRIEF_BYTES
      );
      expect(timBienTrongVanBan(generatedSoul)).toEqual([]);

      const expectedProfileSoul = src.soul
        .replaceAll("{BUSINESS}", customInfo.business)
        .replaceAll("{KHÁCH}", customInfo.khach)
        .replaceAll("{SẢN PHẨM}", customInfo.sanPham)
        .replaceAll("[ĐIỀN]", customInfo.nganSachQuangCao);

      if (src.so === 1) {
        const expectedUyQuyen = moTaUyQuyen.replaceAll("[ĐIỀN: tên business]", customInfo.business);
        expect(generatedSoul.trimEnd()).toBe(
          [expectedProfileSoul, expectedUyQuyen, kichBanHop, tuChamLop1, ebook.luatChung].join(
            "\n\n"
          )
        );
        // Chief gets extra skill xu-ly-loi
        expect(bot.skills).toHaveLength(2);
        const errSkill = await fs.readFile(path.join(outDir, bot.skills[1]!.file), "utf8");
        const errMatch = errSkill.match(/^---\n([\s\S]*?)\n---\n\n([\s\S]*)$/);
        expect(errMatch).not.toBeNull();
        expect(errMatch![1]).toContain("name: xu-ly-loi");
        expect(errMatch![2]!.trimEnd()).toBe(khiCoLoi);
      } else {
        expect(generatedSoul.trimEnd()).toBe(
          [expectedProfileSoul, tuChamLop1, ebook.luatChung].join("\n\n")
        );
        expect(bot.skills).toHaveLength(1);
      }

      // Main SKILL.md exact body
      const skillText = await fs.readFile(path.join(outDir, bot.skills[0]!.file), "utf8");
      const fmMatch = skillText.match(/^---\n([\s\S]*?)\n---\n\n([\s\S]*)$/);
      expect(fmMatch).not.toBeNull();
      const slug = toAsciiSlug(src.vai);
      expect(fmMatch![1]).toContain(`name: ${slug}`);
      expect(fmMatch![2]!.trimEnd()).toBe(
        `## KỸ NĂNG\n${src.kyNang}\n\n## TIÊU CHÍ TỰ CHẤM\n${src.tieuChi}`
      );
    }

    // Re-running sinhFileDoi when SOP & Bots.md already exist leaves them untouched
    const botsPath = path.join(boNaoDir, "2-Doi-bot", "Bots.md");
    await fs.writeFile(botsPath, "# Custom Bots.md\n", "utf8");
    const second = await sinhFileDoi({
      rootDir: process.cwd(),
      thongTinPath: mauPath,
      boNaoDir,
      outDir
    });
    expect(second.boNaoDaGhi).toEqual([]);
    expect(second.boNaoDaBoQua).toHaveLength(12);
    expect(second.botsMdDaSuaTay).toBe(true);
    expect(await fs.readFile(botsPath, "utf8")).toBe("# Custom Bots.md\n");
  });

  it("[C0] overwrites 2-Doi-bot/Bots.md only when it still matches mau-bo-nao template (CRLF/LF insensitive)", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-c0-botsmd-"));
    tempDirs.push(tmpRoot);

    const outDir = path.join(tmpRoot, "ban-sinh");
    const boNaoDir = path.join(tmpRoot, "bo-nao");
    const mauPath = path.join(process.cwd(), "doi", "thong-tin.mau.json");

    const templateRaw = await fs.readFile(
      path.join(process.cwd(), "mau-bo-nao", "2-Doi-bot", "Bots.md"),
      "utf8"
    );
    const templateCrlf = templateRaw.replace(/\r\n/g, "\n").replace(/\n/g, "\r\n");
    const botsPath = path.join(boNaoDir, "2-Doi-bot", "Bots.md");
    await fs.mkdir(path.dirname(botsPath), { recursive: true });
    await fs.writeFile(botsPath, templateCrlf, "utf8");

    const res = await sinhFileDoi({
      rootDir: process.cwd(),
      thongTinPath: mauPath,
      boNaoDir,
      outDir
    });

    expect(res.botsMdDaSuaTay).toBe(false);
    expect(res.boNaoDaGhi.map((p) => p.replace(/\\/g, "/"))).toContain("2-Doi-bot/Bots.md");
    const writtenBots = await fs.readFile(botsPath, "utf8");
    expect(writtenBots).toContain("## 01. Trợ lý điều hành");
    expect(writtenBots).toContain("## 11. Tech");
  });

  it("[S2] omits computer, approval, and model when regenerating for existing bots (with or without capNhatChiDan)", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-s2-reinstall-"));
    tempDirs.push(tmpRoot);

    const outDir = path.join(tmpRoot, "ban-sinh");
    const boNaoDir = path.join(tmpRoot, "bo-nao");
    const mauPath = path.join(process.cwd(), "doi", "thong-tin.mau.json");
    const existingBotNames = new Set(["trợ lý điều hành", "quảng cáo"]);

    for (const capNhatChiDan of [false, true]) {
      const res = await sinhFileDoi({
        rootDir: process.cwd(),
        thongTinPath: mauPath,
        boNaoDir,
        outDir,
        existingBotNames,
        capNhatChiDan,
        ghiBoNao: false
      });

      const teamFile = JSON.parse(await fs.readFile(res.teamFilePath, "utf8")) as {
        bots: Array<Record<string, unknown>>;
      };

      const chief = teamFile.bots.find((b) => b.name === "Trợ lý điều hành")!;
      const ads = teamFile.bots.find((b) => b.name === "Quảng cáo")!;
      const freshBot = teamFile.bots.find((b) => b.name === "Tech")!;

      for (const existing of [chief, ads]) {
        expect(existing.computer).toBeUndefined();
        expect(existing.approval).toBeUndefined();
        expect(existing.model).toBeUndefined();
        expect(existing.team).toBeDefined();
        expect(existing.cwd).toBe(path.resolve(boNaoDir));
        if (capNhatChiDan) {
          expect(existing.soul).toBeDefined();
          expect(existing.skills).toBeDefined();
        } else {
          expect(existing.soul).toBeUndefined();
          expect(existing.skills).toBeUndefined();
        }
      }

      expect(chief.chief).toBe(true);
      expect(Array.isArray(chief.manages)).toBe(true);

      // New bots keep full fields including computer, approval="full", model
      expect(freshBot.computer).toBe("off");
      expect(freshBot.approval).toBe("full");
      expect(typeof freshBot.model).toBe("string");
    }
  });

  it("[D1] sets was: 'MausBot' + full fields when only MausBot exists; warns & omits was when both exist; keeps old behavior otherwise", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-d1-mausbot-"));
    tempDirs.push(tmpRoot);

    const outDir = path.join(tmpRoot, "ban-sinh");
    const boNaoDir = path.join(tmpRoot, "bo-nao");
    const mauPath = path.join(process.cwd(), "doi", "thong-tin.mau.json");

    // Case 1: Has "MausBot" (case-insensitive) and NO "Trợ lý điều hành" -> was: "MausBot" + full new-bot fields
    const resRename = await sinhFileDoi({
      rootDir: process.cwd(),
      thongTinPath: mauPath,
      boNaoDir,
      outDir,
      existingBotNames: new Set(["mausbot"]),
      capNhatChiDan: false,
      ghiBoNao: false
    });
    expect(resRename.doiTenMausBot).toBe(true);
    expect(resRename.canhBaoTrungMausBot).toBe(false);
    const tfRename = JSON.parse(await fs.readFile(resRename.teamFilePath, "utf8")) as {
      bots: Array<Record<string, unknown>>;
    };
    const chiefRename = tfRename.bots.find((b) => b.name === "Trợ lý điều hành")!;
    expect(chiefRename.was).toBe("MausBot");
    expect(chiefRename.chief).toBe(true);
    expect(chiefRename.soul).toBeDefined();
    expect(chiefRename.skills).toBeDefined();
    expect(typeof chiefRename.model).toBe("string");
    expect(chiefRename.approval).toBe("full");
    expect(chiefRename.computer).toBe("off");
    expect(chiefRename.cwd).toBe(path.resolve(boNaoDir));
    for (const other of tfRename.bots.filter((b) => b.name !== "Trợ lý điều hành")) {
      expect(other.was).toBeUndefined();
    }

    // Case 2: Has BOTH "MausBot" and "Trợ lý điều hành" -> NO was, warns, keeps existing Trợ lý intact
    const resBoth = await sinhFileDoi({
      rootDir: process.cwd(),
      thongTinPath: mauPath,
      boNaoDir,
      outDir,
      existingBotNames: new Set(["MausBot", "Trợ lý điều hành"]),
      capNhatChiDan: false,
      ghiBoNao: false
    });
    expect(resBoth.doiTenMausBot).toBe(false);
    expect(resBoth.canhBaoTrungMausBot).toBe(true);
    const tfBoth = JSON.parse(await fs.readFile(resBoth.teamFilePath, "utf8")) as {
      bots: Array<Record<string, unknown>>;
    };
    const chiefBoth = tfBoth.bots.find((b) => b.name === "Trợ lý điều hành")!;
    expect(chiefBoth.was).toBeUndefined();
    expect(chiefBoth.model).toBeUndefined();
    expect(chiefBoth.approval).toBeUndefined();
    expect(chiefBoth.computer).toBeUndefined();
    expect(chiefBoth.soul).toBeUndefined();

    // Case 3: No "MausBot", no "Trợ lý điều hành" -> unchanged behavior (no was, no warning)
    const resNone = await sinhFileDoi({
      rootDir: process.cwd(),
      thongTinPath: mauPath,
      boNaoDir,
      outDir,
      existingBotNames: new Set(),
      ghiBoNao: false
    });
    expect(resNone.doiTenMausBot).toBe(false);
    expect(resNone.canhBaoTrungMausBot).toBe(false);
    const tfNone = JSON.parse(await fs.readFile(resNone.teamFilePath, "utf8")) as {
      bots: Array<Record<string, unknown>>;
    };
    expect(tfNone.bots.find((b) => b.name === "Trợ lý điều hành")!.was).toBeUndefined();

    // Case 4: Already has "Trợ lý điều hành" (no "MausBot") -> unchanged behavior (no was, no warning)
    const resHasChief = await sinhFileDoi({
      rootDir: process.cwd(),
      thongTinPath: mauPath,
      boNaoDir,
      outDir,
      existingBotNames: new Set(["Trợ lý điều hành"]),
      ghiBoNao: false
    });
    expect(resHasChief.doiTenMausBot).toBe(false);
    expect(resHasChief.canhBaoTrungMausBot).toBe(false);
    const tfHasChief = JSON.parse(await fs.readFile(resHasChief.teamFilePath, "utf8")) as {
      bots: Array<Record<string, unknown>>;
    };
    const chiefOnly = tfHasChief.bots.find((b) => b.name === "Trợ lý điều hành")!;
    expect(chiefOnly.was).toBeUndefined();
    expect(chiefOnly.model).toBeUndefined();
    expect(chiefOnly.approval).toBeUndefined();
  });

  it("[D2] appends exact MausBot delegation guide to Ban Điều hành brief and short coordination note to other 3 briefs without touching SOUL or ebook text", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-d2-brief-"));
    tempDirs.push(tmpRoot);

    const outDir = path.join(tmpRoot, "ban-sinh");
    const boNaoDir = path.join(tmpRoot, "bo-nao");
    const mauPath = path.join(process.cwd(), "doi", "thong-tin.mau.json");

    const res = await sinhFileDoi({
      rootDir: process.cwd(),
      thongTinPath: mauPath,
      boNaoDir,
      outDir,
      ghiBoNao: false
    });

    const teamFile = JSON.parse(await fs.readFile(res.teamFilePath, "utf8")) as {
      teams: Array<{ name: string; brief: string }>;
      bots: Array<{ name: string; soul: { file: string } }>;
    };
    const [ebook, khoiList] = await Promise.all([
      docEbookQua01(process.cwd()),
      docKhoiEbook(process.cwd())
    ]);
    const quyTacGhiChep = khoiList.find((k) => k.khoi === "quy-tac-ghi-chep")!.noiDung;

    const expectedChiefBlock = [
      "CÁCH GIAO VIỆC TRONG MAUSBOT (do VanPhongAI thêm, không thuộc ebook).",
      "Mọi nhân sự trong đội đều liên lạc được trực tiếp, không cần phòng chat chung.",
      "- Giao việc: gọi list_bots để lấy mã nhân sự, rồi gọi coordinate_bots với mã đó và nội dung việc. Tool này tự giao, nhân sự đang bận thì xếp hàng.",
      "- Gọi xong thì kết thúc lượt. Kết quả tự quay về cho bạn khi nhân sự làm xong.",
      "- Tự đi làm việc chuyên môn (nghiên cứu, viết bài, tìm trên web) thay nhân sự là SAI. Chỉ tự làm khi không có nhân sự phù hợp, và phải báo chủ.",
      "- Ghi từng việc vào Tasks như Quy tắc ghi chép, rồi mới giao."
    ].join("\n");
    expect(BRIEF_GIAO_VIEC_BAN_DIEU_HANH).toBe(expectedChiefBlock);

    const expectedAskOwnerBlock = [
      "CÁCH HỎI CHỦ (do VanPhongAI thêm, không thuộc ebook).",
      "Chủ đọc và trả lời bạn trên văn phòng 3D, không rành công nghệ.",
      "Mỗi khi hỏi Chủ, hỏi tối đa 3 câu, và ngay sau MỖI câu viết thêm đúng một dòng:",
      "GỢI Ý: <câu trả lời mẫu 1> | <câu trả lời mẫu 2> | <câu trả lời mẫu 3>",
      "Câu trả lời mẫu viết bằng lời của Chủ, sát với business đã biết, mỗi câu dưới 20 chữ."
    ].join("\n");
    expect(BRIEF_CACH_HOI_CHU).toBe(expectedAskOwnerBlock);

    const banDieuHanh = teamFile.teams.find((t) => t.name === "Ban Điều hành")!;
    expect(banDieuHanh.brief).toContain(
      `\n\n${quyTacGhiChep}\n\n${expectedChiefBlock}\n\n${expectedAskOwnerBlock}`
    );
    expect(banDieuHanh.brief.endsWith(`\n\n${expectedAskOwnerBlock}`)).toBe(true);
    expect(Buffer.byteLength(banDieuHanh.brief, "utf8")).toBeLessThanOrEqual(
      MAX_SOUL_OR_BRIEF_BYTES
    );

    const otherTeams = teamFile.teams.filter((t) => t.name !== "Ban Điều hành");
    expect(otherTeams).toHaveLength(3);
    for (const team of otherTeams) {
      expect(team.brief).toContain(
        `\n\n${quyTacGhiChep}\n\n${BRIEF_PHOI_HOP_PHONG_BAN}\n\n${expectedAskOwnerBlock}`
      );
      expect(team.brief.endsWith(`\n\n${expectedAskOwnerBlock}`)).toBe(true);
      expect(team.brief).toContain("(do VanPhongAI thêm, không thuộc ebook)");
      expect(team.brief).toContain(
        "Khi Trợ lý điều hành giao việc, bạn làm, ghi vào Tasks theo Quy tắc ghi chép, rồi báo kết quả lại cho Trợ lý."
      );
      expect(team.brief).not.toContain("coordinate_bots");
      expect(team.brief).not.toContain("list_bots");
      expect(Buffer.byteLength(team.brief, "utf8")).toBeLessThanOrEqual(MAX_SOUL_OR_BRIEF_BYTES);
    }

    // SOUL files remain untouched ebook text (no coordinate_bots or VanPhongAI brief addendum)
    for (let i = 0; i < ebook.hoSo.length; i++) {
      const bot = teamFile.bots[i]!;
      const soulText = await fs.readFile(path.join(outDir, bot.soul.file), "utf8");
      expect(soulText).not.toContain("coordinate_bots");
      expect(soulText).not.toContain("CÁCH GIAO VIỆC TRONG MAUSBOT");
      expect(soulText).not.toContain("CÁCH HỎI CHỦ");
      expect(soulText).not.toContain("do VanPhongAI thêm");
    }
  });

  it("[G2] attaches block 15 description to every bot and supports B1 chiTroLy (4 teams + 1 bot) & B4 vaiChon subset", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-g2-gen-"));
    tempDirs.push(tmpRoot);
    const boNaoDir = path.join(tmpRoot, "bo-nao");

    // B1 mode: ONLY business + model, 4 teams + 1 bot Trợ lý điều hành with was: "MausBot" & description
    const outB1 = path.join(tmpRoot, "ban-sinh-b1");
    const resB1 = await sinhFileDoi({
      rootDir: process.cwd(),
      thongTinTroLy: { business: "Xưởng Nhựa Tiến Phát", model: "claude/claude-sonnet-5" },
      boNaoDir,
      outDir: outB1,
      existingBotNames: new Set(["MausBot"]),
      chiTroLy: true,
      ghiBoNao: false
    });
    expect(resB1.soTeam).toBe(4);
    expect(resB1.soBot).toBe(1);
    expect(resB1.doiTenMausBot).toBe(true);
    const tfB1 = JSON.parse(await fs.readFile(resB1.teamFilePath, "utf8")) as {
      teams: Array<{ name: string }>;
      bots: Array<Record<string, unknown>>;
    };
    expect(tfB1.teams).toHaveLength(4);
    expect(tfB1.bots).toHaveLength(1);
    expect(tfB1.bots[0]!.name).toBe("Trợ lý điều hành");
    expect(tfB1.bots[0]!.was).toBe("MausBot");
    expect(tfB1.bots[0]!.chief).toBe(true);
    expect(tfB1.bots[0]!.approval).toBe("full");
    expect(tfB1.bots[0]!.description).toBe(
      "Nhận mọi yêu cầu của chủ, chia việc cho đúng người, theo dõi và báo cáo — không tự làm việc chuyên môn"
    );

    // B4 mode: subset vaiChon -> Trợ lý (existing, keeps approval/model/computer untouched) + selected roles with descriptions
    const mauPath = path.join(process.cwd(), "doi", "thong-tin.mau.json");
    const outB4 = path.join(tmpRoot, "ban-sinh-b4");
    const resB4 = await sinhFileDoi({
      rootDir: process.cwd(),
      thongTinPath: mauPath,
      boNaoDir,
      outDir: outB4,
      existingBotNames: new Set(["Trợ lý điều hành"]),
      vaiChon: ["Media", "Content"],
      ghiBoNao: false
    });
    expect(resB4.soBot).toBe(3);
    const tfB4 = JSON.parse(await fs.readFile(resB4.teamFilePath, "utf8")) as {
      bots: Array<Record<string, unknown>>;
    };
    expect(tfB4.bots.map((b) => b.name)).toEqual(["Trợ lý điều hành", "Content", "Media"]);
    expect(tfB4.bots[0]!.approval).toBeUndefined();
    expect(tfB4.bots[1]!.approval).toBe("full");
    expect(tfB4.bots[2]!.approval).toBe("full");
    expect(tfB4.bots[0]!.description).toBe(
      "Nhận mọi yêu cầu của chủ, chia việc cho đúng người, theo dõi và báo cáo — không tự làm việc chuyên môn"
    );
    expect(tfB4.bots[1]!.description).toBe(
      "Viết kịch bản video ngắn và bài đăng từ nỗi đau đã nghiên cứu"
    );
    expect(tfB4.bots[2]!.description).toBe(
      "Thiết kế hình ảnh và dựng video theo đúng bộ nhận diện thương hiệu"
    );
  });
});
