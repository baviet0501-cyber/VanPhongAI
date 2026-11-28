import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const recordFile = process.env.FAKE_CLI_RECORD_FILE;
if (recordFile) {
  fs.appendFileSync(recordFile, JSON.stringify(args) + "\n", "utf8");
}

function flagVal(name) {
  const idx = args.indexOf(name);
  return idx !== -1 && idx + 1 < args.length ? args[idx + 1] : undefined;
}

if (args.includes("--force-leak-token-error")) {
  const tf = flagVal("--token-file");
  const tok = tf ? fs.readFileSync(tf, "utf8").trim() : "secret-token";
  process.stderr.write(`error with token ${tok} Authorization: Bearer ${tok}\n`);
  process.stdout.write(JSON.stringify({ ok: false, error: `Auth failed ${tok}` }));
  process.exit(5);
}

if (args[0] === "models") {
  process.stdout.write(
    JSON.stringify({
      ok: true,
      instances: [
        {
          instanceId: "claude",
          displayName: "Claude",
          snapshot: { state: "available" },
          models: {
            default: "claude-sonnet-5",
            options: [
              { id: "claude-sonnet-5", label: "Claude Sonnet 5" },
              { id: "claude-opus-5", label: "Claude Opus 5" }
            ]
          }
        },
        {
          instanceId: "google",
          displayName: "Gemini",
          snapshot: { state: "available" },
          models: {
            default: "gemini-3",
            options: [{ id: "gemini-3", label: "Gemini 3" }]
          }
        }
      ]
    })
  );
  process.exit(0);
}

if (args[0] === "team" && args[1] === "apply") {
  const file = args[2];
  const dryRun = args.includes("--dry-run");
  const tokenFile = flagVal("--token-file");
  if (!tokenFile || !fs.existsSync(tokenFile)) {
    process.stdout.write(JSON.stringify({ ok: false, error: "missing token file" }));
    process.exit(4);
  }
  const teamJson = JSON.parse(fs.readFileSync(file, "utf8"));
  const bots = Array.isArray(teamJson.bots) ? teamJson.bots : [];
  let created = 0;
  let changed = 0;
  const plan = bots.map((b) => {
    if (typeof b.was === "string" && b.was.trim().length > 0) {
      changed += 1;
      return `bot "${b.name}": update renamed from "${b.was}"`;
    }
    created += 1;
    return `bot "${b.name}": create`;
  });
  process.stdout.write(
    JSON.stringify({
      ok: true,
      file: path.resolve(file),
      plan,
      created,
      changed,
      unchanged: 0,
      deleted: 0,
      applied: !dryRun,
      writes: dryRun ? 0 : created + changed,
      warnings: []
    })
  );
  process.exit(0);
}

if (args[0] === "send") {
  const botId = args[1];
  const tokenFile = flagVal("--token-file");
  const msgFile = flagVal("--message-file");
  const sendId = flagVal("--send-id");
  const task = flagVal("--task");
  const dryRun = args.includes("--dry-run");
  if (!tokenFile || !fs.existsSync(tokenFile)) {
    process.stdout.write(JSON.stringify({ ok: false, error: "missing token file" }));
    process.exit(4);
  }
  if (!msgFile || !fs.existsSync(msgFile)) {
    process.stdout.write(JSON.stringify({ ok: false, error: "missing message file" }));
    process.exit(2);
  }
  const text = fs.readFileSync(msgFile, "utf8");
  const sentLogFile = process.env.FAKE_CLI_SENT_LOG;
  let deduped = false;
  if (sentLogFile && !dryRun) {
    let existing = [];
    if (fs.existsSync(sentLogFile)) {
      existing = fs
        .readFileSync(sentLogFile, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line));
    }
    if (sendId && existing.some((entry) => entry.sendId === sendId)) {
      deduped = true;
    } else {
      fs.appendFileSync(
        sentLogFile,
        JSON.stringify({ botId, task, sendId, text, args }) + "\n",
        "utf8"
      );
    }
  }
  process.stdout.write(
    JSON.stringify({
      ok: true,
      botId,
      taskId: "t-current-1",
      sendId,
      dryRun,
      deduped,
      sent: !dryRun && !deduped
    })
  );
  process.exit(0);
}

process.stdout.write(JSON.stringify({ ok: false, error: "unsupported command" }));
process.exit(2);
