import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import {
  assertAllowedGitArgs,
  BoNaoBackupService,
  defaultGitRunner,
  scanSecretInText,
  type GitRunner
} from "../office3d/server/sao-luu-bo-nao.js";
import { OfficeEventBus } from "../office3d/server/server.js";
import { taoBoNao } from "../scripts/bo-nao-tao.js";

const execFileAsync = promisify(execFile);

describe("[B3] office3d/server/sao-luu-bo-nao.ts", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("blocks forbidden git commands and records only allowlisted commands in real git repo", async () => {
    for (const forbidden of [
      ["push", "--force", "origin", "HEAD"],
      ["push", "-f", "origin", "HEAD"],
      ["reset", "--hard", "HEAD~1"],
      ["rebase", "main"],
      ["branch", "-D", "main"],
      ["filter-branch", "--all"],
      ["gc", "--prune=now"],
      ["commit", "--amend", "-m", "rewrite"]
    ]) {
      expect(() => assertAllowedGitArgs(forbidden)).toThrow("GIT_COMMAND_FORBIDDEN");
    }

    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-b3-real-"));
    tempDirs.push(tmpRoot);
    const boNaoDir = path.join(tmpRoot, "bo-nao");
    const mausbotDataDir = path.join(tmpRoot, "mausbot-data");

    await taoBoNao({ rootDir: process.cwd(), targetDir: boNaoDir });

    // Seed MausBot bot workspace with MEMORY.md, memory/topic.md, and memory/log/daily.md (log must be skipped)
    const wsBotDir = path.join(mausbotDataDir, "workspaces", "bot-1");
    await fs.mkdir(path.join(wsBotDir, "memory", "log"), { recursive: true });
    await fs.writeFile(path.join(wsBotDir, "MEMORY.md"), "# Trí nhớ dài hạn\n- Khách thích câu ngắn.\n", "utf8");
    await fs.writeFile(path.join(wsBotDir, "memory", "san-pham.md"), "# Chủ đề sản phẩm\n", "utf8");
    await fs.writeFile(path.join(wsBotDir, "memory", "log", "2026-11-28.md"), "Nhật ký bỏ qua\n", "utf8");

    const recordedCommands: string[][] = [];
    const wrappedRunner: GitRunner = async (args, opts) => {
      recordedCommands.push([...args]);
      return defaultGitRunner(args, opts);
    };

    const bus = new OfficeEventBus();
    const emitted: Array<{ type: string; payload: unknown }> = [];
    const unsub = bus.subscribe((e) => emitted.push({ type: e.type, payload: e.payload }));

    try {
      const svc = new BoNaoBackupService({
        boNao: { dir: boNaoDir },
        mausbotDataDir,
        getBots: () => [
          { id: "bot-1", name: "Trợ lý điều hành" },
          { id: "bot-missing", name: "Bot chưa có thư mục" }
        ],
        eventBus: bus,
        gitRunner: wrappedRunner,
        now: () => new Date("2026-11-28T07:30:00Z") // 14:30 VN
      });

      // 1. First backup: commits template + copied memories (without log/)
      const r1 = await svc.runBackupOnce();
      expect(r1.ok).toBe(true);
      expect(r1.committed).toBe(true);
      expect(r1.gio).toBe("2026-11-28 14:30");
      expect(r1.soFileDoi).toBeGreaterThan(0);

      // Verify copied memories & skipped log/
      const copiedMem = await fs.readFile(
        path.join(boNaoDir, "rieng", "tro-ly-dieu-hanh", "MEMORY.md"),
        "utf8"
      );
      expect(copiedMem).toContain("Khách thích câu ngắn");
      await expect(
        fs.access(path.join(boNaoDir, "rieng", "tro-ly-dieu-hanh", "memory", "log", "2026-11-28.md"))
      ).rejects.toThrow();

      // Verify git log commit message
      const logOut = await execFileAsync("git", ["log", "-n", "1", "--format=%s"], {
        cwd: boNaoDir,
        windowsHide: true
      });
      expect(logOut.stdout.trim()).toBe("Tự lưu 2026-11-28 14:30");

      // 2. Second backup with no changes -> does NOT commit
      const r2 = await svc.runBackupOnce();
      expect(r2.ok).toBe(true);
      expect(r2.committed).toBe(false);
      expect(r2.soFileDoi).toBe(0);

      // Every command executed by service passes assertAllowedGitArgs
      for (const cmd of recordedCommands) {
        expect(() => assertAllowedGitArgs(cmd)).not.toThrow();
      }
      expect(emitted.filter((e) => e.type === "bo_nao_sao_luu")).toHaveLength(1);
    } finally {
      unsub();
    }
  });

  it("blocks commit when a file contains secrets and never leaks secret contents in event or logs", async () => {
    expect(scanSecretInText("ghp_abc123def4567890")).toBe("GITHUB_PAT");
    expect(scanSecretInText("sk-test1234567890abcdef")).toBe("OPENAI_OR_SK");
    expect(scanSecretInText("AKIAIOSFODNN7EXAMPLE")).toBe("AWS_AKIA");
    expect(scanSecretInText("AIzaSyDummyKeyValue123456789012345")).toBe("GOOGLE_AIZA");
    expect(scanSecretInText("xoxb-123456789012-abcdef")).toBe("SLACK_XOX");
    expect(scanSecretInText("-----BEGIN RSA PRIVATE KEY-----\nabc\n")).toBe("PRIVATE_KEY");
    expect(scanSecretInText("mật khẩu: mySecretValue99")).toBe("PASSWORD_LINE");
    expect(scanSecretInText("0123456789abcdef0123456789abcdef01234567")).toBe("HEX_40");
    expect(scanSecretInText("YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTY3ODkw")).toBe("BASE64_40");
    expect(scanSecretInText("Văn bản bình thường không có khoá bí mật.")).toBeNull();

    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-b3-secret-"));
    tempDirs.push(tmpRoot);
    const boNaoDir = path.join(tmpRoot, "bo-nao");
    await taoBoNao({ rootDir: process.cwd(), targetDir: boNaoDir });

    const bus = new OfficeEventBus();
    const events: unknown[] = [];
    const logs: string[] = [];
    const unsub = bus.subscribe((e) => events.push(e));

    try {
      const svc = new BoNaoBackupService({
        boNao: { dir: boNaoDir },
        getBots: () => [],
        eventBus: bus,
        log: (line) => logs.push(line)
      });

      // Baseline clean commit
      const clean = await svc.runBackupOnce();
      expect(clean.committed).toBe(true);

      // Write a file with a fake secret
      const secretVal = "sk-myVerySecretToken9876543210";
      const badRel = path.join("3-Kien-thuc", "Docs-Wiki", "San-pham.md");
      await fs.writeFile(path.join(boNaoDir, badRel), `Token: ${secretVal}\n`, "utf8");

      const blocked = await svc.runBackupOnce();
      expect(blocked.ok).toBe(false);
      expect(blocked.committed).toBe(false);
      expect(blocked.lyDo).toBe("co_khoa");
      expect(blocked.file?.replace(/\\/g, "/")).toBe("3-Kien-thuc/Docs-Wiki/San-pham.md");

      // Only 1 commit exists (the secret commit did NOT happen)
      const countOut = await execFileAsync("git", ["rev-list", "--count", "HEAD"], {
        cwd: boNaoDir,
        windowsHide: true
      });
      expect(Number(countOut.stdout.trim())).toBe(1);

      // Secret string never appears in events or logs
      expect(JSON.stringify(events)).not.toContain(secretVal);
      expect(logs.join("\n")).not.toContain(secretVal);
      expect(events[events.length - 1]).toMatchObject({
        type: "bo_nao_sao_luu",
        payload: {
          ok: false,
          lyDo: "co_khoa",
          file: "3-Kien-thuc/Docs-Wiki/San-pham.md"
        }
      });
    } finally {
      unsub();
    }
  });

  it("pushes to a temporary bare git remote at pushTime without storing tokens", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-b3-push-"));
    tempDirs.push(tmpRoot);
    const boNaoDir = path.join(tmpRoot, "bo-nao");
    const bareRemote = path.join(tmpRoot, "remote.git");

    await fs.mkdir(bareRemote, { recursive: true });
    await execFileAsync("git", ["init", "--bare"], { cwd: bareRemote, windowsHide: true });
    await taoBoNao({ rootDir: process.cwd(), targetDir: boNaoDir });

    const recorded: string[][] = [];
    const svc = new BoNaoBackupService({
      boNao: { dir: boNaoDir, gitRemote: bareRemote, pushTime: "23:30" },
      getBots: () => [],
      gitRunner: async (args, opts) => {
        recorded.push([...args]);
        return defaultGitRunner(args, opts);
      },
      now: () => new Date("2026-11-28T16:35:00Z") // 23:35 VN
    });

    const backup = await svc.runBackupOnce();
    expect(backup.committed).toBe(true);

    const pushed = await svc.runPushIfDue();
    expect(pushed).toBe(true);

    // Same day does not push twice
    const pushedAgain = await svc.runPushIfDue();
    expect(pushedAgain).toBe(false);

    // Verify bare remote now has HEAD commit
    const remoteLog = await execFileAsync("git", ["log", "-n", "1", "--format=%s"], {
      cwd: bareRemote,
      windowsHide: true
    });
    expect(remoteLog.stdout.trim()).toBe("Tự lưu 2026-11-28 23:35");

    for (const cmd of recorded) {
      expect(() => assertAllowedGitArgs(cmd)).not.toThrow();
    }
  });
});
