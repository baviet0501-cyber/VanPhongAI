import crypto from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { OptionalTelegramAdapter } from "../autopilot/telegram-adapter.js";
import { redactVpChayLogSecrets } from "../autopilot/vp-chay-run-tracker.js";
import { readGlobalConnections } from "../office-server/connections-manager.js";
import {
  CloudflareAccessVerifier,
  ViewerPasswordAuthManager,
  type CloudflareAccessVerifierOptions,
  type PasswordAuthManagerOptions
} from "./viewer-auth.js";
import {
  OFFICE_DEFAULT_PORT,
  VIEWER_DEFAULT_HOST,
  VIEWER_DEFAULT_PORT,
  isLoopbackHost,
  readViewerAuthFile,
  readViewerConfig,
  type ViewerAuthMode
} from "./viewer-config.js";
import { buildViewerSnapshot } from "./viewer-snapshot.js";

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_VIEWER_UI_DIR = path.resolve(MODULE_DIR, "..", "viewer-ui");
const DEFAULT_OFFICE_UI_DIR = path.resolve(MODULE_DIR, "..", "office-ui");
const DEFAULT_THREE_DIR = path.resolve(MODULE_DIR, "..", "..", "node_modules", "three");

const ALLOWED_OFFICE_UI_MODULES = new Set([
  "scene-architecture.js",
  "robots-and-motion.js"
]);

const MIME_MAP: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png"
};

export interface ViewerServerOptions {
  rootDir?: string;
  host?: string;
  port?: number;
  uiDir?: string;
  officeUiDir?: string;
  threeDir?: string;
  authMode?: ViewerAuthMode;
  cloudflareAccess?: CloudflareAccessVerifierOptions;
  passwordAuthOptions?: PasswordAuthManagerOptions;
  telegramApiBaseUrl?: string;
  accessLogPath?: string;
}

export interface RunningViewerServer {
  host: string;
  port: number;
  baseUrl: string;
  authMode: ViewerAuthMode;
  close: () => Promise<void>;
}

function buildSecurityHeaders(importMapSha256: string | null): Record<string, string> {
  const scriptSrc = importMapSha256 ? `'self' 'sha256-${importMapSha256}'` : "'self'";
  return {
    "Content-Security-Policy": `default-src 'self'; script-src ${scriptSrc}; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`,
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  };
}

function computeImportMapHash(htmlText: string): string | null {
  const match = /<script\s+type=["']importmap["'][^>]*>([\s\S]*?)<\/script>/i.exec(htmlText);
  if (!match?.[1]) return null;
  return crypto.createHash("sha256").update(match[1], "utf8").digest("base64");
}

function sendJson(
  res: http.ServerResponse,
  statusCode: number,
  data: unknown,
  securityHeaders: Record<string, string>,
  extraHeaders: Record<string, string> = {}
): void {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    ...securityHeaders,
    ...extraHeaders,
    "Content-Type": "application/json; charset=utf-8"
  });
  res.end(body);
}

async function readJsonBodySmall(
  req: http.IncomingMessage,
  maxBytes = 16 * 1024
): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new Error("BODY_TOO_LARGE");
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

async function serveSafeStaticFile(
  res: http.ServerResponse,
  baseDir: string,
  subPath: string,
  securityHeaders: Record<string, string>
): Promise<void> {
  let decoded: string;
  try {
    decoded = decodeURIComponent(subPath);
  } catch {
    sendJson(res, 400, { error: "MALFORMED_URI" }, securityHeaders);
    return;
  }

  if (decoded.includes("\0") || decoded.includes("..")) {
    sendJson(res, 403, { error: "PATH_TRAVERSAL_BLOCKED" }, securityHeaders);
    return;
  }

  const normalizedRel = decoded.replace(/^[/\\]+/, "");
  const resolved = path.resolve(baseDir, normalizedRel);
  const relCheck = path.relative(baseDir, resolved);
  if (relCheck.startsWith("..") || path.isAbsolute(relCheck)) {
    sendJson(res, 403, { error: "PATH_ESCAPED" }, securityHeaders);
    return;
  }

  try {
    const stat = await fs.stat(resolved);
    if (!stat.isFile()) {
      sendJson(res, 404, { error: "NOT_FOUND" }, securityHeaders);
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    const contentType = MIME_MAP[ext] ?? "application/octet-stream";
    const buf = await fs.readFile(resolved);
    res.writeHead(200, {
      ...securityHeaders,
      "Content-Type": contentType
    });
    res.end(buf);
  } catch {
    sendJson(res, 404, { error: "NOT_FOUND" }, securityHeaders);
  }
}

async function appendAccessLogSafe(
  logFilePath: string,
  entry: { identity: string; method: string; path: string }
): Promise<void> {
  try {
    await fs.mkdir(path.dirname(logFilePath), { recursive: true });
    const safeId = redactVpChayLogSecrets(entry.identity).replace(/[\r\n]/g, " ");
    const safePath = redactVpChayLogSecrets(entry.path).replace(/[\r\n]/g, " ");
    const line = `${new Date().toISOString()} identity=${safeId} ${entry.method} ${safePath}\n`;
    await fs.appendFile(logFilePath, line, "utf8");
  } catch {
    // Non-fatal access log
  }
}

async function notifyLoginTelegramIfEnabled(
  rootDir: string,
  username: string,
  telegramApiBaseUrl?: string
): Promise<void> {
  try {
    const globalCfg = await readGlobalConnections(rootDir);
    if (
      !globalCfg.telegram.enabled ||
      !globalCfg.telegram.botToken.trim() ||
      !globalCfg.telegram.ownerChatId.trim()
    ) {
      return;
    }
    const adapter = new OptionalTelegramAdapter(globalCfg.telegram, {
      apiBaseUrl: telegramApiBaseUrl
    });
    const safeUser = redactVpChayLogSecrets(username);
    const nowText = new Date().toISOString();
    await adapter.sendPlainDigestIfEnabled(
      `🔐 [VanPhongAI Trang Xem] Tài khoản "${safeUser}" vừa đăng nhập thành công lúc ${nowText}.`
    );
  } catch {
    // Never fail login if Telegram notification fails
  }
}

/**
 * Starts the strictly read-only remote viewer HTTP server.
 * Enforces loopback-only binding, mandatory authentication (PASSWORD or CLOUDFLARE_ACCESS),
 * strict allowlist routing, and security headers on all responses.
 */
export async function startViewerServer(
  opts: ViewerServerOptions = {}
): Promise<RunningViewerServer> {
  const rootDir = path.resolve(opts.rootDir ?? process.cwd());
  const { config: viewerCfg } = await readViewerConfig(rootDir);

  const host = (opts.host ?? viewerCfg.host ?? VIEWER_DEFAULT_HOST).trim();
  if (!isLoopbackHost(host)) {
    throw new Error(
      `VIEWER_NON_LOOPBACK_HOST_FORBIDDEN: Trang xem chỉ được phép nghe trên địa chỉ loopback (127.0.0.1), từ chối "${host}".`
    );
  }

  const requestedPort = opts.port ?? viewerCfg.port ?? VIEWER_DEFAULT_PORT;
  if (requestedPort === OFFICE_DEFAULT_PORT) {
    throw new Error(
      `VIEWER_PORT_FORBIDDEN: Cổng trang xem không được trùng cổng mặc định của máy chủ văn phòng (${OFFICE_DEFAULT_PORT}).`
    );
  }
  const authMode: ViewerAuthMode = opts.authMode ?? viewerCfg.authMode ?? "PASSWORD";
  const uiDir = opts.uiDir ?? DEFAULT_VIEWER_UI_DIR;
  const officeUiDir = opts.officeUiDir ?? DEFAULT_OFFICE_UI_DIR;
  const threeDir = opts.threeDir ?? DEFAULT_THREE_DIR;
  const accessLogPath =
    opts.accessLogPath ?? path.join(rootDir, "workspace", "logs", "viewer-access.log");

  let passwordAuth: ViewerPasswordAuthManager | null = null;
  let accessVerifier: CloudflareAccessVerifier | null = null;

  if (authMode === "PASSWORD") {
    const authData = await readViewerAuthFile(rootDir);
    if (authData.data.users.length === 0) {
      throw new Error(
        'VIEWER_NO_USERS: Chưa có tài khoản trang xem nào trong workspace/viewer-auth.json. Hãy tạo bằng lệnh: npm run vp -- viewer add-user <ten-tai-khoan>'
      );
    }
    passwordAuth = new ViewerPasswordAuthManager(opts.passwordAuthOptions);
  } else {
    const cfCfg = opts.cloudflareAccess ?? viewerCfg.cloudflareAccess;
    if (!cfCfg || !cfCfg.teamDomain?.trim() || !cfCfg.aud?.trim()) {
      throw new Error(
        "VIEWER_MISSING_ACCESS_CONFIG: Chế độ CLOUDFLARE_ACCESS bắt buộc cấu hình cloudflareAccess.teamDomain và cloudflareAccess.aud trong workspace/viewer.json."
      );
    }
    accessVerifier = new CloudflareAccessVerifier(cfCfg);
  }

  let importMapHash: string | null = null;
  try {
    const indexHtml = await fs.readFile(path.join(uiDir, "index.html"), "utf8");
    importMapHash = computeImportMapHash(indexHtml);
  } catch {
    importMapHash = null;
  }
  const securityHeaders = buildSecurityHeaders(importMapHash);

  const server = http.createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url ?? "/", `http://${VIEWER_DEFAULT_HOST}`);
      const pathname = reqUrl.pathname;
      const method = (req.method ?? "GET").toUpperCase();

      // In CLOUDFLARE_ACCESS mode, EVERY request must present a valid Cf-Access-Jwt-Assertion
      if (authMode === "CLOUDFLARE_ACCESS" && accessVerifier) {
        const jwtCheck = await accessVerifier.verifyAssertionHeader(
          req.headers["cf-access-jwt-assertion"]
        );
        if (!jwtCheck.ok) {
          sendJson(res, 403, { error: "CLOUDFLARE_ACCESS_DENIED", detail: jwtCheck.reason }, securityHeaders);
          return;
        }
        await appendAccessLogSafe(accessLogPath, {
          identity: jwtCheck.email,
          method,
          path: pathname
        });
      }

      // 1. POST /viewer/login (PASSWORD mode only)
      if (method === "POST" && pathname === "/viewer/login") {
        if (authMode !== "PASSWORD" || !passwordAuth) {
          sendJson(res, 404, { error: "NOT_FOUND" }, securityHeaders);
          return;
        }
        const ct = String(req.headers["content-type"] ?? "").toLowerCase();
        if (!ct.startsWith("application/json")) {
          sendJson(
            res,
            415,
            { error: "UNSUPPORTED_MEDIA_TYPE" },
            securityHeaders
          );
          return;
        }
        let body: Record<string, unknown>;
        try {
          body = await readJsonBodySmall(req);
        } catch {
          sendJson(res, 400, { error: "INVALID_JSON" }, securityHeaders);
          return;
        }
        const username = typeof body.username === "string" ? body.username : "";
        const password = typeof body.password === "string" ? body.password : "";
        const result = await passwordAuth.login(rootDir, username, password);
        if (!result.ok) {
          sendJson(
            res,
            result.statusCode,
            { error: result.code, message: result.message },
            securityHeaders
          );
          return;
        }
        await notifyLoginTelegramIfEnabled(rootDir, result.username, opts.telegramApiBaseUrl);
        sendJson(
          res,
          200,
          { ok: true, username: result.username },
          securityHeaders,
          { "Set-Cookie": result.setCookieHeader }
        );
        return;
      }

      // 2. POST /viewer/logout
      if (method === "POST" && pathname === "/viewer/logout") {
        if (passwordAuth) {
          passwordAuth.logoutFromHeader(req.headers.cookie);
        }
        sendJson(
          res,
          200,
          { ok: true },
          securityHeaders,
          passwordAuth ? { "Set-Cookie": passwordAuth.buildClearCookieHeader() } : {}
        );
        return;
      }

      // 3. GET /viewer/api/snapshot
      if (method === "GET" && pathname === "/viewer/api/snapshot") {
        if (authMode === "PASSWORD") {
          const sess = await passwordAuth?.verifySessionFromHeader(rootDir, req.headers.cookie);
          if (!sess || !sess.valid) {
            sendJson(res, 401, { error: "UNAUTHORIZED" }, securityHeaders);
            return;
          }
        }
        const snapshot = await buildViewerSnapshot(rootDir);
        sendJson(res, 200, snapshot, securityHeaders);
        return;
      }

      // 4. GET / and viewer-ui static assets
      if (method === "GET") {
        if (pathname === "/") {
          await serveSafeStaticFile(res, uiDir, "index.html", securityHeaders);
          return;
        }

        // Strict 2-file allowlist for 3D scene modules from src/office-ui/ (NEVER app.js!)
        if (pathname.startsWith("/office-ui/")) {
          const modName = pathname.slice("/office-ui/".length);
          if (ALLOWED_OFFICE_UI_MODULES.has(modName)) {
            await serveSafeStaticFile(res, officeUiDir, modName, securityHeaders);
            return;
          }
          sendJson(res, 404, { error: "NOT_FOUND" }, securityHeaders);
          return;
        }

        if (pathname.startsWith("/vendor/three/")) {
          const relThree = pathname.slice("/vendor/three/".length);
          await serveSafeStaticFile(res, threeDir, relThree, securityHeaders);
          return;
        }

        // Only serve files inside src/viewer-ui/ (never viewer/api/* or anything else)
        if (!pathname.startsWith("/viewer/")) {
          await serveSafeStaticFile(res, uiDir, pathname, securityHeaders);
          return;
        }
      }

      // 5. All other routes MUST return 404
      sendJson(res, 404, { error: "NOT_FOUND" }, securityHeaders);
    } catch (err) {
      const safeDetail = redactVpChayLogSecrets(
        err instanceof Error ? err.stack || err.message : String(err)
      );
      console.error(`[viewer-server] INTERNAL_ERROR: ${safeDetail}`);
      sendJson(res, 500, { error: "INTERNAL_ERROR" }, securityHeaders);
    }
  });

  await new Promise<void>((resolve, reject) => {
    const onError = (err: Error) => {
      server.off("listening", onListening);
      reject(err);
    };
    const onListening = () => {
      server.off("error", onError);
      resolve();
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(requestedPort, host);
  });

  const addr = server.address() as AddressInfo;
  const boundPort = addr?.port ?? requestedPort;
  const formattedHost = host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;

  return {
    host,
    port: boundPort,
    baseUrl: `http://${formattedHost}:${boundPort}`,
    authMode,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      })
  };
}
