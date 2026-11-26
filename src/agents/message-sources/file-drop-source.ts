import fs from "node:fs/promises";
import path from "node:path";
import { resolveBrandPath } from "../../brain/vault.js";
import {
  InboundMessageSchema,
  type InboundMessage,
  type MessageSource
} from "./types.js";

function parseCsvRecords(rawCsv: string): string[][] {
  const clean = rawCsv.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          currentCell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentCell);
      currentCell = "";
    } else if (ch === "\r") {
      if (clean[i + 1] === "\n") i++;
      currentRow.push(currentCell);
      currentCell = "";
      if (currentRow.some((c) => c.trim().length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
    } else if (ch === "\n") {
      currentRow.push(currentCell);
      currentCell = "";
      if (currentRow.some((c) => c.trim().length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
    } else {
      currentCell += ch;
    }
  }

  currentRow.push(currentCell);
  if (currentRow.some((c) => c.trim().length > 0)) {
    rows.push(currentRow);
  }
  return rows;
}

function mapRawRecordToInbound(
  raw: Record<string, unknown>,
  fallbackIndex: number,
  fileName: string
): InboundMessage {
  const pick = (...keys: string[]): string => {
    for (const k of keys) {
      const foundKey = Object.keys(raw).find((rk) => rk.trim().toLowerCase() === k.toLowerCase());
      if (foundKey !== undefined && raw[foundKey] !== undefined && raw[foundKey] !== null) {
        const str = String(raw[foundKey]).trim();
        if (str) return str;
      }
    }
    return "";
  };

  const externalId = pick("externalId", "external_id", "id", "message_id", "ma_tin");
  const channel = pick("channel", "kenh", "source") || "file_drop";
  const sender = pick("sender", "from", "customer", "nguoi_gui", "khach_hang");
  const text = pick("text", "message", "body", "content", "noi_dung");
  const receivedAt =
    pick("receivedAt", "received_at", "timestamp", "created_at", "thoi_gian") ||
    new Date().toISOString();

  return InboundMessageSchema.parse({
    externalId: externalId || `${path.basename(fileName, path.extname(fileName))}-${fallbackIndex + 1}`,
    channel,
    sender,
    text,
    receivedAt
  });
}

/**
 * Part C.2 — `FileDropSource`
 * Reads exported real customer CSV / JSON files placed in `input/inbox/`,
 * validates each row with `InboundMessageSchema`, and moves processed files to `input/inbox/processed/`.
 */
export class FileDropSource implements MessageSource {
  public readonly id = "file_drop";
  public readonly kind = "FILE_DROP";

  constructor(
    private readonly opts: {
      rootDir: string;
      brandSlug: string;
    }
  ) {}

  async fetchNewMessages(
    sinceCursor?: string | null
  ): Promise<{ messages: InboundMessage[]; nextCursor: string | null }> {
    const inboxDir = resolveBrandPath(this.opts.rootDir, this.opts.brandSlug, "input/inbox");
    const processedDir = resolveBrandPath(
      this.opts.rootDir,
      this.opts.brandSlug,
      "input/inbox/processed"
    );
    await fs.mkdir(processedDir, { recursive: true });

    const dirEntries = await fs.readdir(inboxDir, { withFileTypes: true }).catch(() => []);
    const candidateFiles = dirEntries
      .filter((e) => e.isFile() && /\.(csv|json)$/i.test(e.name))
      .map((e) => e.name)
      .sort();

    if (candidateFiles.length === 0) {
      return { messages: [], nextCursor: sinceCursor ?? null };
    }

    const collected: InboundMessage[] = [];
    for (const fileName of candidateFiles) {
      const srcPath = resolveBrandPath(
        this.opts.rootDir,
        this.opts.brandSlug,
        `input/inbox/${fileName}`
      );
      const rawContent = await fs.readFile(srcPath, "utf8");
      const ext = path.extname(fileName).toLowerCase();

      const fileMessages: InboundMessage[] = [];
      if (ext === ".json") {
        const parsedJson = JSON.parse(rawContent) as unknown;
        const arr = Array.isArray(parsedJson)
          ? parsedJson
          : parsedJson &&
              typeof parsedJson === "object" &&
              Array.isArray((parsedJson as { messages?: unknown[] }).messages)
            ? (parsedJson as { messages: unknown[] }).messages
            : null;
        if (!arr) {
          throw new Error(`INVALID_INBOX_JSON: File "${fileName}" phải là mảng tin nhắn JSON.`);
        }
        arr.forEach((row, idx) => {
          if (!row || typeof row !== "object") {
            throw new Error(`INVALID_INBOX_ROW: Dòng ${idx + 1} trong "${fileName}" không hợp lệ.`);
          }
          fileMessages.push(mapRawRecordToInbound(row as Record<string, unknown>, idx, fileName));
        });
      } else {
        const rows = parseCsvRecords(rawContent);
        if (rows.length < 2) {
          throw new Error(
            `INVALID_INBOX_CSV: File "${fileName}" phải có dòng tiêu đề và ít nhất 1 dòng tin nhắn.`
          );
        }
        const headers = rows[0]!.map((h) => h.trim());
        for (let r = 1; r < rows.length; r++) {
          const cols = rows[r]!;
          const obj: Record<string, unknown> = {};
          headers.forEach((h, cIdx) => {
            if (h) obj[h] = cols[cIdx] ?? "";
          });
          fileMessages.push(mapRawRecordToInbound(obj, r - 1, fileName));
        }
      }

      // Move validated file into `input/inbox/processed/` without overwriting previous archives
      const baseName = path.basename(fileName, ext);
      let destPath = resolveBrandPath(
        this.opts.rootDir,
        this.opts.brandSlug,
        `input/inbox/processed/${fileName}`
      );
      try {
        await fs.access(destPath);
        destPath = resolveBrandPath(
          this.opts.rootDir,
          this.opts.brandSlug,
          `input/inbox/processed/${baseName}-${Date.now()}${ext}`
        );
      } catch {
        // Primary processed filename is free
      }
      await fs.rename(srcPath, destPath);
      collected.push(...fileMessages);
    }

    return {
      messages: collected,
      nextCursor: new Date().toISOString()
    };
  }
}
