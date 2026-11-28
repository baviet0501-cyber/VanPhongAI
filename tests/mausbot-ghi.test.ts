import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  assertAllowedCliArgs,
  assertAllowedWriteHttp,
  assertTokenFileOutsideBoNao,
  defaultCliRunner,
  MausBotHttpError,
  MausBotWriter,
  redactToken,
  type CliRunner
} from "../office3d/server/mausbot-ghi.js";
import { readVanPhongConfig } from "../office3d/server/mausbot-bridge.js";

describe("[C3] office3d/server/mausbot-ghi.ts", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    delete process.env.FAKE_CLI_RECORD_FILE;
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) await fn();
    }
  });

  it("blocks disallowed CLI flags/verbs, disallowed HTTP methods/paths, and tokenFile inside boNao.dir", () => {
    for (const badArgs of [
      ["bots", "delete", "--all", "--yes"],
      ["set-model", "Bot", "--model", "claude/x"],
      ["engine", "set", "claude"],
      ["send", "Bot", "hi"],
      ["login"],
      ["token", "create", "x"],
      ["team", "apply", "a.json", "--prune"],
      ["team", "apply", "a.json", "--rotate-secrets"],
      ["team", "apply", "a.json", "--url", "https://evil.example"],
      ["models", "--url", "http://evil.example:8799"]
    ]) {
      expect(() => assertAllowedCliArgs(badArgs)).toThrow("CLI_COMMAND_FORBIDDEN");
    }

    expect(() =>
      assertAllowedCliArgs([
        "team",
        "apply",
        "team.json",
        "--dry-run",
        "--url",
        "http://127.0.0.1:8799",
        "--token-file",
        "D:\\token",
        "--json"
      ])
    ).not.toThrow();
    expect(() => assertAllowedCliArgs(["models", "--json"])).not.toThrow();

    expect(() => assertAllowedWriteHttp("PATCH", "http://127.0.0.1:8799/api/routines/1")).toThrow(
      "HTTP_REQUEST_FORBIDDEN"
    );
    expect(() => assertAllowedWriteHttp("DELETE", "http://127.0.0.1:8799/api/routines/1")).toThrow(
      "HTTP_REQUEST_FORBIDDEN"
    );
    expect(() => assertAllowedWriteHttp("POST", "http://127.0.0.1:8799/api/bots")).toThrow(
      "HTTP_REQUEST_FORBIDDEN"
    );
    expect(() => assertAllowedWriteHttp("POST", "http://evil.example:8799/api/routines")).toThrow(
      "HTTP_REQUEST_FORBIDDEN"
    );
    expect(() => assertAllowedWriteHttp("GET", "http://127.0.0.1:8799/api/routines")).not.toThrow();
    expect(() => assertAllowedWriteHttp("POST", "http://127.0.0.1:8799/api/routines")).not.toThrow();

    expect(() =>
      assertTokenFileOutsideBoNao(
        path.join("D:", "BoNao", "rieng", "mausbot.token"),
        path.join("D:", "BoNao")
      )
    ).toThrow("TOKEN_FILE_IN_BO_NAO");
    expect(() =>
      assertTokenFileOutsideBoNao(path.join("D:", "Data", "mausbot.token"), path.join("D:", "BoNao"))
    ).not.toThrow();
  });

  it("works with fake CLI script + fake HTTP server, logs only allowlisted operations, and redacts token in errors", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "vp-c3-"));
    cleanups.push(() => fs.rm(tmpRoot, { recursive: true, force: true }));

    const boNaoDir = path.join(tmpRoot, "bo-nao");
    const tokenFile = path.join(tmpRoot, "data", "mausbot.token");
    const teamFile = path.join(tmpRoot, "vanphongai-doi.json");
    const recordFile = path.join(tmpRoot, "cli-record.jsonl");
    const secretToken = "tok_c3_super_secret_token_value_987";

    await fs.mkdir(boNaoDir, { recursive: true });
    await fs.mkdir(path.dirname(tokenFile), { recursive: true });
    await fs.writeFile(tokenFile, `${secretToken}\n`, "utf8");
    await fs.writeFile(
      teamFile,
      JSON.stringify({ version: 1, bots: [{ name: "Trợ lý điều hành" }] }),
      "utf8"
    );

    const fixtureCli = path.resolve(process.cwd(), "tests", "fixtures", "fake-openmausbot-cli.mjs");

    const httpRequests: Array<{ method: string; path: string; auth?: string }> = [];
    const createdRoutines: Array<Record<string, unknown>> = [
      { id: "r0", name: "Existing routine", botId: "b1", enabled: false }
    ];

    const fakeServer = http.createServer(async (req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      httpRequests.push({
        method: req.method ?? "GET",
        path: url.pathname,
        auth: req.headers.authorization
      });

      if (url.pathname === "/api/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ app: "openmausbot" }));
        return;
      }
      if (url.pathname === "/api/bots") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            bots: [{ id: "b1", threadId: "t1", name: "Trợ lý điều hành" }]
          })
        );
        return;
      }
      if (url.pathname === "/api/routines") {
        if (req.headers.authorization !== `Bearer ${secretToken}`) {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: `bad token ${secretToken}` }));
          return;
        }
        if (req.method === "GET") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ routines: createdRoutines }));
          return;
        }
        if (req.method === "POST") {
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
          const made = { id: `r${createdRoutines.length}`, ...body };
          createdRoutines.push(made);
          res.writeHead(201, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ routine: made }));
          return;
        }
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => fakeServer.listen(0, "127.0.0.1", resolve));
    const port = (fakeServer.address() as AddressInfo).port;
    cleanups.push(async () => {
      fakeServer.closeAllConnections();
      await new Promise<void>((resolve) => fakeServer.close(() => resolve()));
    });

    process.env.FAKE_CLI_RECORD_FILE = recordFile;
    const cliCalls: string[][] = [];
    const wrappedCli: CliRunner = async (cmd, args, opts) => {
      cliCalls.push([...args]);
      return defaultCliRunner(cmd, args, opts);
    };

    const httpFetchCalls: Array<{ method: string; pathname: string }> = [];
    const wrappedFetch: typeof fetch = async (input, init) => {
      const u = new URL(typeof input === "string" ? input : input.toString());
      httpFetchCalls.push({ method: (init?.method ?? "GET").toUpperCase(), pathname: u.pathname });
      return globalThis.fetch(input, init);
    };

    const writer = new MausBotWriter({
      config: {
        mausbot: {
          enabled: true,
          port,
          cli: ["node", fixtureCli],
          tokenFile
        },
        boNao: { dir: boNaoDir }
      },
      candidatePorts: [port],
      cliRunner: wrappedCli,
      fetchImpl: wrappedFetch
    });

    const models = await writer.docModel();
    expect(models.map((m) => m.id)).toContain("claude/claude-sonnet-5");
    expect(models.map((m) => m.id)).toContain("google/gemini-3");

    const bots = await writer.docBot();
    expect(bots).toHaveLength(1);
    expect(bots[0]!.name).toBe("Trợ lý điều hành");

    const dry = await writer.teamApply(teamFile, { dryRun: true });
    expect(dry.ok).toBe(true);
    expect(dry.dryRun).toBe(true);
    expect(dry.applied).toBe(false);
    expect(dry.plan).toEqual(['bot "Trợ lý điều hành": create']);

    const applied = await writer.teamApply(teamFile, { dryRun: false });
    expect(applied.ok).toBe(true);
    expect(applied.dryRun).toBe(false);
    expect(applied.applied).toBe(true);

    const beforeRoutines = await writer.docLich();
    expect(beforeRoutines).toHaveLength(1);

    const newRoutine = await writer.taoLich({
      name: "VanPhongAI · Tổng kết 21:00",
      prompt: "Nội dung tổng kết",
      target: "bot",
      botId: "b1",
      runOn: "maus",
      enabled: false,
      schedule: { type: "daily", time: "21:00", weekdays: [0, 1, 2, 3, 4, 5, 6] }
    });
    expect(newRoutine.id).toBe("r1");
    expect((await writer.docLich())).toHaveLength(2);

    // Every CLI call contains neither --prune nor --rotate-secrets, only models / team apply
    const recordedLines = (await fs.readFile(recordFile, "utf8"))
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as string[]);
    for (const argv of recordedLines) {
      expect(argv).not.toContain("--prune");
      expect(argv).not.toContain("--rotate-secrets");
      expect(argv.join(" ")).not.toContain(secretToken);
      expect(["models", "team"]).toContain(argv[0]);
    }
    expect(cliCalls.length).toBeGreaterThan(0);

    // HTTP write calls only hit /api/routines with GET or POST, never PATCH/DELETE/send
    for (const c of httpFetchCalls) {
      if (c.pathname !== "/api/health" && c.pathname !== "/api/bots") {
        expect(c.pathname).toBe("/api/routines");
        expect(["GET", "POST"]).toContain(c.method);
      }
    }

    // Token inside CLI error or HTTP 401 is redacted
    const leakingWriter = new MausBotWriter({
      config: {
        mausbot: {
          enabled: true,
          port,
          cli: ["node", fixtureCli, "--force-leak-token-error"],
          tokenFile
        },
        boNao: { dir: boNaoDir }
      },
      candidatePorts: [port],
      fetchImpl: wrappedFetch
    });
    await expect(leakingWriter.teamApply(teamFile, { dryRun: true })).rejects.toThrow(/^\s*Lỗi team apply:/);
    try {
      await leakingWriter.teamApply(teamFile, { dryRun: true });
    } catch (err) {
      const msg = (err as Error).message;
      expect(msg).not.toContain(secretToken);
      expect(msg).toContain("***");
    }

    // Expired/wrong token -> 401 error without leaking token
    await fs.writeFile(tokenFile, "wrong-token-value-999", "utf8");
    await expect(writer.docLich()).rejects.toBeInstanceOf(MausBotHttpError);
    try {
      await writer.docLich();
    } catch (err) {
      expect((err as MausBotHttpError).status).toBe(401);
      expect((err as Error).message).not.toContain("wrong-token-value-999");
      expect((err as Error).message).not.toContain(secretToken);
    }

    expect(redactToken(`Bearer ${secretToken} ${encodeURIComponent(secretToken)}`, secretToken)).not.toContain(
      secretToken
    );

    // Config reads cli and tokenFile cleanly
    await fs.mkdir(path.join(tmpRoot, "workspace"), { recursive: true });
    await fs.writeFile(
      path.join(tmpRoot, "workspace", "vanphongai.config.json"),
      JSON.stringify({
        mausbot: {
          enabled: true,
          port,
          cli: ["node", fixtureCli],
          tokenFile
        },
        boNao: { dir: boNaoDir }
      }),
      "utf8"
    );
    const loadedCfg = await readVanPhongConfig(tmpRoot);
    expect(loadedCfg.mausbot.cli).toEqual(["node", fixtureCli]);
    expect(loadedCfg.mausbot.tokenFile).toBe(tokenFile);
  });
});
