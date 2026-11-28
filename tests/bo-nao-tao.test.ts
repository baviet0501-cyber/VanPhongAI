import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readVanPhongConfig } from "../office3d/server/mausbot-bridge.js";
import { taoBoNao } from "../scripts/bo-nao-tao.js";

describe("[B2] mau-bo-nao/ & scripts/bo-nao-tao.ts", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("creates full 4-zone, 10-table Brain structure with git init and preserves manual edits across re-runs", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-b2-"));
    tempDirs.push(tmpRoot);
    const boNaoDir = path.join(tmpRoot, "bo-nao");

    const first = await taoBoNao({
      rootDir: process.cwd(),
      targetDir: boNaoDir
    });

    expect(first.gitDaKhoiTao).toBe(true);
    expect(first.daTao.length).toBeGreaterThanOrEqual(19);
    expect(first.daBoQua).toEqual([]);

    // Verify .git exists
    const gitStat = await fs.stat(path.join(boNaoDir, ".git"));
    expect(gitStat.isDirectory()).toBe(true);

    // Verify README has all 10 Notion tables
    const readme = await fs.readFile(path.join(boNaoDir, "README.md"), "utf8");
    for (const tableName of [
      "Projects",
      "Tasks",
      "Mục tiêu (OKR)",
      "Ý tưởng / Inbox",
      "Content Calendar",
      "Bots",
      "Docs / Wiki",
      "Quy trình / SOP",
      "Quyết định",
      "Nhật ký / Báo cáo"
    ]) {
      expect(readme).toContain(tableName);
    }

    // Verify Tasks/README.md defines frontmatter and filename format
    const tasksReadme = await fs.readFile(
      path.join(boNaoDir, "1-Du-an", "Tasks", "README.md"),
      "utf8"
    );
    for (const field of ["trang_thai", "ai_lam", "ai_duyet", "han", "cho_ai", "ly_do_ket"]) {
      expect(tasksReadme).toContain(field);
    }
    expect(tasksReadme).toContain("T-YYYYMMDD-NNN-ten-viec.md");

    // Verify all 8 mandatory Docs-Wiki files exist
    const docsWikiFiles = await fs.readdir(path.join(boNaoDir, "3-Kien-thuc", "Docs-Wiki"));
    expect(docsWikiFiles.sort()).toEqual([
      "Bang-chung.md",
      "FAQ-da-duyet.md",
      "Ho-so-doanh-nghiep.md",
      "Khach-hang.md",
      "Nguon-nghien-cuu.md",
      "San-pham.md",
      "So-bai-hoc.md",
      "Thuong-hieu.md"
    ]);

    // Edit an existing file manually and remove one other file
    const editedPath = path.join(boNaoDir, "3-Kien-thuc", "Docs-Wiki", "San-pham.md");
    const customContent = "# Sản phẩm\n\nGhi chú sửa tay của Chủ — tuyệt đối không bị ghi đè.\n";
    await fs.writeFile(editedPath, customContent, "utf8");

    const removedPath = path.join(boNaoDir, "3-Kien-thuc", "Quyet-dinh.md");
    await fs.rm(removedPath);

    // Second run: never overwrites edited file, restores only missing file, skips git init
    const second = await taoBoNao({
      rootDir: process.cwd(),
      targetDir: boNaoDir
    });
    expect(second.gitDaKhoiTao).toBe(false);
    expect(second.daTao).toEqual([path.join("3-Kien-thuc", "Quyet-dinh.md")]);
    expect(second.daBoQua.length).toBe(first.daTao.length - 1);
    expect(await fs.readFile(editedPath, "utf8")).toBe(customContent);

    // Third run: 0 created
    const third = await taoBoNao({
      rootDir: process.cwd(),
      targetDir: boNaoDir
    });
    expect(third.daTao).toEqual([]);
    expect(third.daBoQua.length).toBe(first.daTao.length);
  });

  it("reads boNao and mausbot.dataDir from workspace/vanphongai.config.json", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-b2-cfg-"));
    tempDirs.push(tmpRoot);
    await fs.mkdir(path.join(tmpRoot, "workspace"), { recursive: true });
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "vanphongai.config.json"),
      JSON.stringify({
        mausbot: { enabled: true, port: 8799, dataDir: "D:\\Viet\\MausBot-Data" },
        boNao: { dir: "D:\\Viet\\VanPhongAI-Data\\bo-nao" }
      }),
      "utf8"
    );

    const cfg = await readVanPhongConfig(tmpRoot);
    expect(cfg).toEqual({
      mausbot: { enabled: true, port: 8799, dataDir: "D:\\Viet\\MausBot-Data" },
      boNao: { dir: "D:\\Viet\\VanPhongAI-Data\\bo-nao" }
    });
  });
});
