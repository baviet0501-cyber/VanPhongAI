import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { docEbookQua01, timBienTrongVanBan } from "../doi/ebook.js";
import {
  MAX_SOUL_OR_BRIEF_BYTES,
  sinhFileDoi,
  TEAM_ORDER,
  type ThongTinDoi
} from "../doi/sinh-file-doi.js";
import { toAsciiSlug } from "../office3d/server/sao-luu-bo-nao.js";

describe("[B4] doi/sinh-file-doi.ts", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("generates valid 11-bot, 4-team vanphongai-doi.json with character-exact ebook soul & skills and no secrets", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-b4-"));
    tempDirs.push(tmpRoot);

    const outDir = path.join(tmpRoot, "ban-sinh");
    const boNaoDir = path.join(tmpRoot, "bo-nao");
    const mauPath = path.join(process.cwd(), "doi", "thong-tin.mau.json");
    const mau = JSON.parse(await fs.readFile(mauPath, "utf8")) as ThongTinDoi;

    const res = await sinhFileDoi({
      rootDir: process.cwd(),
      thongTinPath: mauPath,
      boNaoDir,
      outDir
    });

    expect(res.soBot).toBe(11);
    expect(res.soTeam).toBe(4);
    expect(res.maxSoulBytes).toBeLessThanOrEqual(MAX_SOUL_OR_BRIEF_BYTES);
    expect(res.maxBriefBytes).toBeLessThanOrEqual(MAX_SOUL_OR_BRIEF_BYTES);
    // 11 SOP files + 1 Bots.md written into fresh boNaoDir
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

    expect(teamFile.version).toBe(1);
    expect(teamFile.engines).toEqual({});
    expect(teamFile.teams.map((t) => t.name)).toEqual([...TEAM_ORDER]);
    for (const team of teamFile.teams) {
      expect(team.brief).toContain(path.resolve(boNaoDir));
      expect(team.brief).toContain("Notion > Tasks");
      expect(Buffer.byteLength(team.brief, "utf8")).toBeLessThanOrEqual(MAX_SOUL_OR_BRIEF_BYTES);
      expect(timBienTrongVanBan(team.brief)).toEqual([]);
    }

    expect(teamFile.bots).toHaveLength(11);
    const chiefs = teamFile.bots.filter((b) => b.chief === true);
    expect(chiefs).toHaveLength(1);
    expect(chiefs[0]!.name).toBe("Trợ lý điều hành");
    expect(chiefs[0]!.team).toBe("Ban Điều hành");
    expect(chiefs[0]!.manages).toEqual([
      "Phòng Tăng trưởng",
      "Phòng Doanh thu",
      "Phòng Vận hành"
    ]);

    const ebook = await docEbookQua01(process.cwd());

    for (let i = 0; i < ebook.hoSo.length; i++) {
      const src = ebook.hoSo[i]!;
      const bot = teamFile.bots[i]!;

      expect(bot.name).toBe(src.vai);
      expect(bot.team).toBe(src.phong);
      expect(bot.cwd).toBe(path.resolve(boNaoDir));
      expect(bot.model).toBe(mau.model);
      expect(bot.approval).toBe("ask");
      expect(bot.computer).toBe("local");

      // Check SOUL file character-by-character after restoring placeholders
      const generatedSoul = await fs.readFile(path.join(outDir, bot.soul.file), "utf8");
      expect(Buffer.byteLength(generatedSoul.trimEnd(), "utf8")).toBeLessThanOrEqual(
        MAX_SOUL_OR_BRIEF_BYTES
      );
      expect(timBienTrongVanBan(generatedSoul)).toEqual([]);

      let restored = generatedSoul.trimEnd();
      restored = restored
        .replaceAll(mau.business, "{BUSINESS}")
        .replaceAll(mau.khach, "{KHÁCH}")
        .replaceAll(mau.sanPham, "{SẢN PHẨM}");
      if (src.so === 8) {
        restored = restored.replaceAll(mau.nganSachQuangCao, "[ĐIỀN]");
      }
      expect(restored).toBe(`${src.soul}\n\n${ebook.luatChung}`);

      // Check SKILL.md frontmatter and exact body character-by-character
      const skillText = await fs.readFile(path.join(outDir, bot.skills[0]!.file), "utf8");
      const fmMatch = skillText.match(/^---\n([\s\S]*?)\n---\n\n([\s\S]*)$/);
      expect(fmMatch).not.toBeNull();
      const slug = toAsciiSlug(src.vai);
      expect(fmMatch![1]).toContain(`name: ${slug}`);
      expect(slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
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

    // Seed template Bots.md with CRLF line endings like git core.autocrlf=true on Windows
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
});
