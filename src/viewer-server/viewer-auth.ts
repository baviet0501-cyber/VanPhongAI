import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { Writable } from "node:stream";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { redactVpChayLogSecrets } from "../autopilot/vp-chay-run-tracker.js";
import {
  MAX_VIEWER_USERS,
  ViewerAuthFileSchema,
  ViewerUsernameSchema,
  normalizeCloudflareIssuer,
  readViewerAuthFile,
  viewerAuthPath,
  type ViewerAuthFile
} from "./viewer-config.js";

const DUMMY_SCRYPT_SALT = "76705f7669657765725f64756d6d795f73616c745f32303236";
const DUMMY_SCRYPT_HASH_HEX = "5a".repeat(64);

function runScrypt64(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

export const VIEWER_COOKIE_NAME = "vp_viewer_session";
export const VIEWER_SESSION_TTL_MS = 12 * 3600_000; // 12 hours
export const VIEWER_MAX_FAILED_ATTEMPTS = 5;
export const VIEWER_FAIL_WINDOW_MS = 10 * 60_000; // 10 minutes
export const VIEWER_LOCK_DURATION_MS = 15 * 60_000; // 15 minutes
export const VIEWER_GLOBAL_MAX_ATTEMPTS_PER_MIN = 30;
export const VIEWER_MIN_PASSWORD_LENGTH = 6;

export async function hashViewerPassword(
  password: string,
  salt?: string
): Promise<{ salt: string; passwordHash: string }> {
  if (typeof password !== "string" || password.length < VIEWER_MIN_PASSWORD_LENGTH) {
    throw new Error(
      `WEAK_VIEWER_PASSWORD: Mật khẩu trang xem phải có ít nhất ${VIEWER_MIN_PASSWORD_LENGTH} ký tự.`
    );
  }
  const usedSalt = salt ?? crypto.randomBytes(16).toString("hex");
  const derived = await runScrypt64(password, usedSalt);
  return {
    salt: usedSalt,
    passwordHash: derived.toString("hex")
  };
}

export async function verifyViewerPassword(
  password: string,
  salt: string,
  expectedHexHash: string
): Promise<boolean> {
  if (!password || !salt || !expectedHexHash) return false;
  try {
    const derived = await runScrypt64(password, salt);
    const expected = Buffer.from(expectedHexHash, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

async function writeViewerAuthFileRestricted(rootDir: string, data: ViewerAuthFile): Promise<string> {
  const filePath = viewerAuthPath(rootDir);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const validated = ViewerAuthFileSchema.parse(data);
  await fs.writeFile(filePath, JSON.stringify(validated, null, 2) + "\n", {
    encoding: "utf8",
    mode: 0o600
  });
  await fs.chmod(filePath, 0o600).catch(() => undefined);

  if (process.platform === "win32") {
    try {
      const username = os.userInfo().username;
      await new Promise<void>((resolve) => {
        execFile(
          "icacls",
          [filePath, "/inheritance:r", "/grant:r", `${username}:(R,W)`],
          () => resolve()
        );
      });
    } catch {
      // Best-effort ACL restriction on Windows
    }
  }
  return filePath;
}

export async function addViewerUser(
  rootDir: string,
  rawUsername: string,
  password: string
): Promise<{ username: string; totalUsers: number; authFilePath: string }> {
  const username = ViewerUsernameSchema.parse(rawUsername);
  const { data } = await readViewerAuthFile(rootDir);

  if (data.users.some((u) => u.username === username)) {
    throw new Error(
      `VIEWER_USER_EXISTS: Tài khoản "${username}" đã tồn tại. Dùng "npm run vp -- viewer remove-user ${username}" trước khi tạo lại.`
    );
  }
  if (data.users.length >= MAX_VIEWER_USERS) {
    throw new Error(
      `VIEWER_USER_LIMIT: Đã đạt tối đa ${MAX_VIEWER_USERS} tài khoản chỉ xem.`
    );
  }

  const { salt, passwordHash } = await hashViewerPassword(password);
  const nextData: ViewerAuthFile = {
    version: 1,
    users: [
      ...data.users,
      {
        username,
        salt,
        passwordHash,
        role: "VIEWER",
        createdAt: new Date().toISOString()
      }
    ]
  };
  const authFilePath = await writeViewerAuthFileRestricted(rootDir, nextData);
  return { username, totalUsers: nextData.users.length, authFilePath };
}

export async function removeViewerUser(
  rootDir: string,
  rawUsername: string
): Promise<{ removed: boolean; totalUsers: number }> {
  const username = ViewerUsernameSchema.parse(rawUsername);
  const { data } = await readViewerAuthFile(rootDir);
  const filtered = data.users.filter((u) => u.username !== username);
  if (filtered.length === data.users.length) {
    throw new Error(`VIEWER_USER_NOT_FOUND: Không tìm thấy tài khoản "${username}".`);
  }
  await writeViewerAuthFileRestricted(rootDir, { version: 1, users: filtered });
  return { removed: true, totalUsers: filtered.length };
}

export async function listViewerUsers(
  rootDir: string
): Promise<Array<{ username: string; role: "VIEWER"; createdAt: string }>> {
  const { data } = await readViewerAuthFile(rootDir);
  return data.users.map((u) => ({
    username: u.username,
    role: u.role,
    createdAt: u.createdAt
  }));
}

/**
 * Prompts for a password in the terminal without echoing characters to stdout.
 */
export async function promptHiddenTerminalPassword(promptLabel: string): Promise<string> {
  if (!process.stdin.isTTY) {
    throw new Error(
      "NON_INTERACTIVE_TERMINAL: Cần terminal tương tác để nhập mật khẩu ẩn (tuyệt đối không truyền mật khẩu qua tham số dòng lệnh)."
    );
  }

  return await new Promise<string>((resolve, reject) => {
    let muted = false;
    const mutableStdout = new Writable({
      write(chunk, encoding, callback) {
        if (!muted) {
          process.stdout.write(chunk, encoding);
        }
        callback();
      }
    });

    const rl = readline.createInterface({
      input: process.stdin,
      output: mutableStdout,
      terminal: true
    });

    process.stdout.write(promptLabel);
    muted = true;

    rl.question("", (answer) => {
      muted = false;
      process.stdout.write("\n");
      rl.close();
      resolve(answer);
    });

    rl.on("SIGINT", () => {
      muted = false;
      process.stdout.write("\n");
      rl.close();
      reject(new Error("ABORTED_BY_USER: Đã hủy nhập mật khẩu."));
    });
  });
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const out: Record<string, string> = {};
  for (const part of cookieHeader.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) out[key] = val;
  }
  return out;
}

function computeUserAuthFingerprint(salt: string, passwordHash: string): string {
  return crypto.createHash("sha256").update(`${salt}:${passwordHash}`, "utf8").digest("hex");
}

export interface ViewerSessionRecord {
  username: string;
  authFingerprint: string;
  createdAtMs: number;
  expiresAtMs: number;
}

interface AccountLockState {
  failedTimestamps: number[];
  lockedUntilMs: number;
}

export interface PasswordAuthManagerOptions {
  sessionTtlMs?: number;
  maxFailedAttempts?: number;
  failWindowMs?: number;
  lockDurationMs?: number;
  globalMaxAttemptsPerMin?: number;
  nowFn?: () => number;
}

export class ViewerPasswordAuthManager {
  private readonly sessions = new Map<string, ViewerSessionRecord>();
  private readonly accountLocks = new Map<string, AccountLockState>();
  private globalAttempts: number[] = [];

  private readonly sessionTtlMs: number;
  private readonly maxFailedAttempts: number;
  private readonly failWindowMs: number;
  private readonly lockDurationMs: number;
  private readonly globalMaxAttemptsPerMin: number;
  private readonly nowFn: () => number;

  constructor(opts: PasswordAuthManagerOptions = {}) {
    this.sessionTtlMs = opts.sessionTtlMs ?? VIEWER_SESSION_TTL_MS;
    this.maxFailedAttempts = opts.maxFailedAttempts ?? VIEWER_MAX_FAILED_ATTEMPTS;
    this.failWindowMs = opts.failWindowMs ?? VIEWER_FAIL_WINDOW_MS;
    this.lockDurationMs = opts.lockDurationMs ?? VIEWER_LOCK_DURATION_MS;
    this.globalMaxAttemptsPerMin =
      opts.globalMaxAttemptsPerMin ?? VIEWER_GLOBAL_MAX_ATTEMPTS_PER_MIN;
    this.nowFn = opts.nowFn ?? (() => Date.now());
  }

  async login(
    rootDir: string,
    rawUsername: string,
    password: string
  ): Promise<
    | { ok: true; token: string; username: string; maxAgeSec: number; setCookieHeader: string }
    | { ok: false; statusCode: number; code: string; message: string }
  > {
    const now = this.nowFn();
    const username = rawUsername.trim();

    // 1. Global per-minute rate limit
    this.globalAttempts = this.globalAttempts.filter((ts) => now - ts < 60_000);
    if (this.globalAttempts.length >= this.globalMaxAttemptsPerMin) {
      return {
        ok: false,
        statusCode: 429,
        code: "GLOBAL_RATE_LIMITED",
        message: "Quá nhiều lượt thử đăng nhập trong 1 phút. Vui lòng thử lại sau."
      };
    }
    this.globalAttempts.push(now);

    if (!username || !password) {
      return {
        ok: false,
        statusCode: 401,
        code: "INVALID_CREDENTIALS",
        message: "Thiếu tên đăng nhập hoặc mật khẩu."
      };
    }

    // 2. Per-account brute-force lock check
    const lockState = this.accountLocks.get(username) ?? {
      failedTimestamps: [],
      lockedUntilMs: 0
    };
    if (lockState.lockedUntilMs > now) {
      const remainMin = Math.ceil((lockState.lockedUntilMs - now) / 60_000);
      return {
        ok: false,
        statusCode: 429,
        code: "ACCOUNT_LOCKED",
        message: `Tài khoản bị khóa tạm thời do nhập sai nhiều lần. Vui lòng thử lại sau ${remainMin} phút.`
      };
    }

    // 3. Verify against scrypt hash in workspace/viewer-auth.json (run dummy scrypt + timingSafeEqual when user does not exist)
    const { data } = await readViewerAuthFile(rootDir);
    const user = data.users.find((u) => u.username === username);
    const passwordMatches = user
      ? await verifyViewerPassword(password, user.salt, user.passwordHash)
      : await verifyViewerPassword(password, DUMMY_SCRYPT_SALT, DUMMY_SCRYPT_HASH_HEX);
    const valid = Boolean(user) && passwordMatches;

    if (!valid) {
      lockState.failedTimestamps = lockState.failedTimestamps.filter(
        (ts) => now - ts < this.failWindowMs
      );
      lockState.failedTimestamps.push(now);

      if (lockState.failedTimestamps.length >= this.maxFailedAttempts) {
        lockState.lockedUntilMs = now + this.lockDurationMs;
        lockState.failedTimestamps = [];
        this.accountLocks.set(username, lockState);
        return {
          ok: false,
          statusCode: 429,
          code: "ACCOUNT_LOCKED",
          message: "Sai mật khẩu quá 5 lần trong 10 phút. Tài khoản bị khóa 15 phút."
        };
      }

      this.accountLocks.set(username, lockState);
      return {
        ok: false,
        statusCode: 401,
        code: "INVALID_CREDENTIALS",
        message: "Tên đăng nhập hoặc mật khẩu không đúng."
      };
    }

    // 4. Success — clear lock counter & issue 32-byte random cookie
    this.accountLocks.delete(username);
    const token = crypto.randomBytes(32).toString("hex");
    this.sessions.set(token, {
      username: user!.username,
      authFingerprint: computeUserAuthFingerprint(user!.salt, user!.passwordHash),
      createdAtMs: now,
      expiresAtMs: now + this.sessionTtlMs
    });
    const maxAgeSec = Math.max(1, Math.floor(this.sessionTtlMs / 1000));
    return {
      ok: true,
      token,
      username: user!.username,
      maxAgeSec,
      setCookieHeader: this.buildSetCookieHeader(token, maxAgeSec)
    };
  }

  async verifySessionFromHeader(
    rootDir: string,
    cookieHeader: string | undefined
  ): Promise<{ valid: true; username: string; token: string } | { valid: false }> {
    const cookies = parseCookies(cookieHeader);
    const token = cookies[VIEWER_COOKIE_NAME];
    if (!token) return { valid: false };
    const rec = this.sessions.get(token);
    if (!rec) return { valid: false };
    if (this.nowFn() >= rec.expiresAtMs) {
      this.sessions.delete(token);
      return { valid: false };
    }

    try {
      const { data } = await readViewerAuthFile(rootDir);
      const currentUser = data.users.find((u) => u.username === rec.username);
      if (!currentUser) {
        this.sessions.delete(token);
        return { valid: false };
      }
      const currentFp = Buffer.from(
        computeUserAuthFingerprint(currentUser.salt, currentUser.passwordHash),
        "hex"
      );
      const sessionFp = Buffer.from(rec.authFingerprint, "hex");
      if (currentFp.length !== sessionFp.length || !crypto.timingSafeEqual(currentFp, sessionFp)) {
        this.sessions.delete(token);
        return { valid: false };
      }
    } catch {
      this.sessions.delete(token);
      return { valid: false };
    }

    return { valid: true, username: rec.username, token };
  }

  logoutFromHeader(cookieHeader: string | undefined): void {
    const cookies = parseCookies(cookieHeader);
    const token = cookies[VIEWER_COOKIE_NAME];
    if (token) {
      this.sessions.delete(token);
    }
  }

  buildSetCookieHeader(token: string, maxAgeSec: number): string {
    return `${VIEWER_COOKIE_NAME}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAgeSec}`;
  }

  buildClearCookieHeader(): string {
    return `${VIEWER_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
  }
}

export interface CloudflareAccessVerifierOptions {
  teamDomain: string;
  aud: string;
  keyResolver?: JWTVerifyGetKey;
  jwksUrlOverride?: string;
}

export class CloudflareAccessVerifier {
  private readonly issuer: string;
  private readonly aud: string;
  private readonly keyResolver: JWTVerifyGetKey;

  constructor(opts: CloudflareAccessVerifierOptions) {
    this.issuer = normalizeCloudflareIssuer(opts.teamDomain);
    const cleanAud = opts.aud.trim();
    if (!cleanAud) {
      throw new Error("MISSING_CLOUDFLARE_AUD: Thiếu AUD tag trong cấu hình Cloudflare Access.");
    }
    this.aud = cleanAud;
    if (opts.keyResolver) {
      this.keyResolver = opts.keyResolver;
    } else {
      const jwksUrl = new URL(opts.jwksUrlOverride ?? `${this.issuer}/cdn-cgi/access/certs`);
      this.keyResolver = createRemoteJWKSet(jwksUrl);
    }
  }

  async verifyAssertionHeader(
    jwtHeader: string | string[] | undefined
  ): Promise<{ ok: true; email: string } | { ok: false; reason: string }> {
    const token = Array.isArray(jwtHeader) ? jwtHeader[0]?.trim() : jwtHeader?.trim();
    if (!token) {
      return { ok: false, reason: "Thiếu header Cf-Access-Jwt-Assertion." };
    }
    try {
      const { payload } = await jwtVerify(token, this.keyResolver, {
        issuer: this.issuer,
        audience: this.aud
      });
      const rawIdentity =
        typeof payload.email === "string" && payload.email.trim()
          ? payload.email.trim()
          : typeof payload.sub === "string" && payload.sub.trim()
            ? payload.sub.trim()
            : "unknown";
      return { ok: true, email: redactVpChayLogSecrets(rawIdentity) };
    } catch (err) {
      return {
        ok: false,
        reason: err instanceof Error ? err.message : "JWT không hợp lệ."
      };
    }
  }
}
