import crypto from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";
import { Agent as UndiciAgent, fetch as undiciFetch } from "undici";
import { sanitizeSource } from "../brain/memory/index.js";

export const PUBLIC_READER_USER_AGENT = "VanPhongAI-Reader/1.0";
export const PUBLIC_READER_TIMEOUT_MS = 15_000;
export const PUBLIC_READER_MAX_BYTES = 2 * 1024 * 1024; // 2MB
export const PUBLIC_READER_MAX_REDIRECTS = 3;

export type PublicPageReadErrorCode =
  | "SSRF_BLOCKED"
  | "UNSUPPORTED_PROTOCOL"
  | "UNSUPPORTED_PLATFORM"
  | "BLOCKED_BY_ROBOTS"
  | "TOO_MANY_REDIRECTS"
  | "TIMEOUT"
  | "HTTP_ERROR"
  | "UNSUPPORTED_CONTENT_TYPE"
  | "RESPONSE_TOO_LARGE"
  | "NETWORK_ERROR";

export type PublicPageReadResult =
  | {
      ok: true;
      status: "OK";
      requestedUrl: string;
      finalUrl: string;
      domain: string;
      fetchedAt: string;
      sha256: string;
      contentType: "text/html" | "text/plain";
      text: string;
      hadInjection: boolean;
    }
  | {
      ok: false;
      status: PublicPageReadErrorCode;
      requestedUrl: string;
      httpStatus?: number;
      reason: string;
    };

export interface DnsResolvedAddress {
  address: string;
  family?: number;
}

export interface PublicPageReaderOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  lookupFn?: (hostname: string) => Promise<DnsResolvedAddress[]>;
  fetchFn?: typeof fetch;
}

function isForbiddenIpv4(ip: string): boolean {
  const parts = ip.split(".");
  if (parts.length !== 4) return true;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;

  const [a = 0, b = 0] = nums;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
  if (a >= 224) return true; // 224.0.0.0/4 multicast & 240.0.0.0/4 reserved
  return false;
}

function expandIpv6ToGroups(rawIpv6: string): number[] | null {
  const noZone = rawIpv6.split("%")[0]!.trim().toLowerCase();
  let working = noZone;

  // Convert trailing dotted-quad IPv4 (e.g. ::ffff:127.0.0.1) into 2 hex groups
  const lastColon = working.lastIndexOf(":");
  if (lastColon >= 0 && working.slice(lastColon + 1).includes(".")) {
    const ipv4Part = working.slice(lastColon + 1);
    if (net.isIP(ipv4Part) !== 4) return null;
    const octets = ipv4Part.split(".").map((x) => Number(x));
    const hi = ((octets[0]! << 8) | octets[1]!).toString(16);
    const lo = ((octets[2]! << 8) | octets[3]!).toString(16);
    working = `${working.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const dblParts = working.split("::");
  if (dblParts.length > 2) return null;

  const parseSide = (s: string): number[] | null => {
    if (!s) return [];
    const segs = s.split(":");
    const out: number[] = [];
    for (const seg of segs) {
      if (!/^[0-9a-f]{1,4}$/.test(seg)) return null;
      out.push(parseInt(seg, 16));
    }
    return out;
  };

  if (dblParts.length === 1) {
    const full = parseSide(dblParts[0]!);
    return full && full.length === 8 ? full : null;
  }

  const left = parseSide(dblParts[0]!);
  const right = parseSide(dblParts[1]!);
  if (!left || !right || left.length + right.length >= 8) return null;
  const zeros = Array.from({ length: 8 - left.length - right.length }, () => 0);
  return [...left, ...zeros, ...right];
}

export function isForbiddenIpAddress(rawIp: string): boolean {
  const clean = rawIp.replace(/^\[|\]$/g, "").split("%")[0]!.trim();
  const family = net.isIP(clean);
  if (family === 4) {
    return isForbiddenIpv4(clean);
  }
  if (family === 6) {
    const groups = expandIpv6ToGroups(clean);
    if (!groups) return true;
    const isAllZero = groups.every((g) => g === 0);
    if (isAllZero) return true; // ::
    const isLoopback = groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1;
    if (isLoopback) return true; // ::1

    // IPv4-mapped IPv6 ::ffff:w.x.y.z or IPv4-compatible ::w.x.y.z
    const isV4Mapped =
      groups.slice(0, 5).every((g) => g === 0) && (groups[5] === 0xffff || groups[5] === 0);
    if (isV4Mapped) {
      const hi = groups[6]!;
      const lo = groups[7]!;
      const v4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isForbiddenIpv4(v4);
    }

    const g0 = groups[0]!;
    if ((g0 & 0xfe00) === 0xfc00) return true; // fc00::/7 Unique Local Address
    if ((g0 & 0xffc0) === 0xfe80) return true; // fe80::/10 Link-Local
    if ((g0 & 0xff00) === 0xff00) return true; // ff00::/8 Multicast
    return false;
  }
  return true;
}

function isBlockedSocialOrLoginHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, "");
  const blockedDomains = [
    "facebook.com",
    "fb.com",
    "messenger.com",
    "zalo.me",
    "chat.zalo.me"
  ];
  return blockedDomains.some((d) => h === d || h.endsWith(`.${d}`));
}

function isLocalHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, "");
  return (
    h === "localhost" ||
    h.endsWith(".localhost") ||
    h.endsWith(".local") ||
    h.endsWith(".internal")
  );
}

async function defaultLookupFn(hostname: string): Promise<DnsResolvedAddress[]> {
  return dns.lookup(hostname, { all: true, verbatim: true });
}

export function createPinnedIpAgent(
  expectedHostname: string,
  pinnedAddress: string,
  pinnedFamily: 4 | 6
): UndiciAgent {
  const normalizedExpected = expectedHostname.replace(/^\[|\]$/g, "").toLowerCase().replace(/\.$/, "");
  return new UndiciAgent({
    connect: {
      lookup: (hostname, opts, callback) => {
        const normHost = String(hostname ?? "")
          .replace(/^\[|\]$/g, "")
          .toLowerCase()
          .replace(/\.$/, "");
        if (normHost !== normalizedExpected) {
          callback(
            new Error(`SSRF_HOST_MISMATCH: Unexpected lookup host "${hostname}".`),
            "",
            4
          );
          return;
        }
        const wantsAll =
          typeof opts === "object" && opts !== null && "all" in opts && Boolean(opts.all);
        if (wantsAll) {
          (
            callback as unknown as (
              err: Error | null,
              addresses: Array<{ address: string; family: number }>
            ) => void
          )(null, [{ address: pinnedAddress, family: pinnedFamily }]);
          return;
        }
        callback(null, pinnedAddress, pinnedFamily);
      }
    }
  });
}

async function validateUrlAgainstSsrf(
  targetUrl: URL,
  lookupFn: (hostname: string) => Promise<DnsResolvedAddress[]>
): Promise<
  | { ok: true; pinnedIp: string; pinnedFamily: 4 | 6 }
  | { ok: false; status: PublicPageReadErrorCode; reason: string }
> {
  if (targetUrl.protocol !== "http:" && targetUrl.protocol !== "https:") {
    return {
      ok: false,
      status: "SSRF_BLOCKED",
      reason: `SSRF_BLOCKED: Giao thức "${targetUrl.protocol}" không được phép (chỉ nhận http/https).`
    };
  }

  if (targetUrl.username || targetUrl.password) {
    return {
      ok: false,
      status: "SSRF_BLOCKED",
      reason: "SSRF_BLOCKED: Không chấp nhận thông tin đăng nhập nhúng trong URL."
    };
  }

  const effectivePort = targetUrl.port
    ? Number(targetUrl.port)
    : targetUrl.protocol === "https:"
      ? 443
      : 80;

  if (effectivePort !== 80 && effectivePort !== 443) {
    return {
      ok: false,
      status: "SSRF_BLOCKED",
      reason: `SSRF_BLOCKED: Cổng ${effectivePort} bị từ chối (chỉ cho phép cổng 80 và 443).`
    };
  }

  const rawHost = targetUrl.hostname.replace(/^\[|\]$/g, "").trim();
  if (!rawHost || isLocalHostname(rawHost)) {
    return {
      ok: false,
      status: "SSRF_BLOCKED",
      reason: `SSRF_BLOCKED: Tên miền nội bộ "${rawHost}" bị từ chối.`
    };
  }

  if (isBlockedSocialOrLoginHost(rawHost)) {
    return {
      ok: false,
      status: "UNSUPPORTED_PLATFORM",
      reason: `UNSUPPORTED_PLATFORM: Không tự động quét trang Facebook/Fanpage/Zalo (${rawHost}).`
    };
  }

  const literalFamily = net.isIP(rawHost);
  if (literalFamily !== 0) {
    if (isForbiddenIpAddress(rawHost)) {
      return {
        ok: false,
        status: "SSRF_BLOCKED",
        reason: `SSRF_BLOCKED: Địa chỉ IP nội bộ/đặc biệt "${rawHost}" bị từ chối.`
      };
    }
    return {
      ok: true,
      pinnedIp: rawHost,
      pinnedFamily: (literalFamily === 6 ? 6 : 4) as 4 | 6
    };
  }

  let addresses: DnsResolvedAddress[];
  try {
    addresses = await lookupFn(rawHost);
  } catch (err) {
    return {
      ok: false,
      status: "NETWORK_ERROR",
      reason: `DNS_LOOKUP_FAILED: Không phân giải được tên miền "${rawHost}" (${err instanceof Error ? err.message : String(err)}).`
    };
  }

  if (!addresses || addresses.length === 0) {
    return {
      ok: false,
      status: "SSRF_BLOCKED",
      reason: `SSRF_BLOCKED: Tên miền "${rawHost}" không trả về địa chỉ IP hợp lệ.`
    };
  }

  for (const addr of addresses) {
    if (isForbiddenIpAddress(addr.address)) {
      return {
        ok: false,
        status: "SSRF_BLOCKED",
        reason: `SSRF_BLOCKED: Tên miền "${rawHost}" phân giải về IP nội bộ/cấm (${addr.address}).`
      };
    }
  }

  const chosen = addresses[0]!;
  const chosenFamily: 4 | 6 =
    chosen.family === 6 || net.isIP(chosen.address) === 6 ? 6 : 4;

  return { ok: true, pinnedIp: chosen.address, pinnedFamily: chosenFamily };
}

function matchesRobotsPattern(pathAndQuery: string, pattern: string): boolean {
  if (!pattern) return false;
  const endsWithDollar = pattern.endsWith("$");
  const rawBody = endsWithDollar ? pattern.slice(0, -1) : pattern;
  const escaped = rawBody
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*");
  const regex = new RegExp(`^${escaped}${endsWithDollar ? "$" : ""}`);
  return regex.test(pathAndQuery);
}

export function isAllowedByRobotsTxt(
  robotsTxt: string,
  pathAndQuery: string,
  userAgentToken = "vanphongai-reader"
): boolean {
  const lines = robotsTxt.split(/\r?\n/);
  interface Rule {
    type: "allow" | "disallow";
    pattern: string;
  }

  const specificRules: Rule[] = [];
  const wildcardRules: Rule[] = [];
  let currentAgents: string[] = [];
  let seenRuleInGroup = false;

  for (const rawLine of lines) {
    const noComment = rawLine.split("#")[0]!.trim();
    if (!noComment) {
      currentAgents = [];
      seenRuleInGroup = false;
      continue;
    }
    const colonIdx = noComment.indexOf(":");
    if (colonIdx < 0) continue;
    const field = noComment.slice(0, colonIdx).trim().toLowerCase();
    const value = noComment.slice(colonIdx + 1).trim();

    if (field === "user-agent") {
      if (seenRuleInGroup) {
        currentAgents = [];
        seenRuleInGroup = false;
      }
      currentAgents.push(value.toLowerCase());
      continue;
    }

    if (field === "allow" || field === "disallow") {
      seenRuleInGroup = true;
      if (!value) {
        // Empty Disallow means allow all
        continue;
      }
      const rule: Rule = { type: field, pattern: value };
      if (currentAgents.some((ua) => ua.includes(userAgentToken.toLowerCase()))) {
        specificRules.push(rule);
      } else if (currentAgents.includes("*")) {
        wildcardRules.push(rule);
      }
    }
  }

  const activeRules = specificRules.length > 0 ? specificRules : wildcardRules;
  if (activeRules.length === 0) return true;

  let bestMatch: Rule | null = null;
  for (const r of activeRules) {
    if (matchesRobotsPattern(pathAndQuery, r.pattern)) {
      if (
        !bestMatch ||
        r.pattern.length > bestMatch.pattern.length ||
        (r.pattern.length === bestMatch.pattern.length && r.type === "allow")
      ) {
        bestMatch = r;
      }
    }
  }

  return bestMatch ? bestMatch.type === "allow" : true;
}

async function readBodyWithByteLimit(res: Response, maxBytes: number): Promise<string> {
  const contentLengthHeader = res.headers.get("content-length");
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new Error("RESPONSE_TOO_LARGE");
    }
  }

  if (!res.body) {
    const txt = await res.text();
    if (Buffer.byteLength(txt, "utf8") > maxBytes) {
      throw new Error("RESPONSE_TOO_LARGE");
    }
    return txt;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new Error("RESPONSE_TOO_LARGE");
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks).toString("utf8");
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    });
}

export function extractMainTextFromHtml(rawHtml: string): string {
  const withoutNoise = rawHtml
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, " ")
    .replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi, " ")
    .replace(/<aside\b[^>]*>[\s\S]*?<\/aside>/gi, " ");

  const withLineBreaks = withoutNoise
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6]|section|article|blockquote|header)>/gi, "\n");

  const strippedTags = withLineBreaks.replace(/<[^>]+>/g, " ");
  const decoded = decodeHtmlEntities(strippedTags);

  return decoded
    .split(/\r?\n/)
    .map((ln) => ln.replace(/[ \t\f\v]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function fetchRobotsTxtForOrigin(
  originUrl: URL,
  opts: {
    lookupFn: (hostname: string) => Promise<DnsResolvedAddress[]>;
    customFetchFn?: typeof fetch;
    usePinnedUndiciAgent: boolean;
    signal: AbortSignal;
    maxRedirects: number;
  }
): Promise<string | null> {
  let currentUrl = new URL("/robots.txt", originUrl.origin);
  for (let hop = 0; hop <= opts.maxRedirects; hop++) {
    const ssrf = await validateUrlAgainstSsrf(currentUrl, opts.lookupFn);
    if (!ssrf.ok) {
      throw new Error(ssrf.reason);
    }
    const pinnedAgent = opts.usePinnedUndiciAgent
      ? createPinnedIpAgent(currentUrl.hostname, ssrf.pinnedIp, ssrf.pinnedFamily)
      : null;

    try {
      const res: Response = pinnedAgent
        ? ((await undiciFetch(currentUrl.toString(), {
            method: "GET",
            redirect: "manual",
            signal: opts.signal,
            dispatcher: pinnedAgent,
            headers: {
              "User-Agent": PUBLIC_READER_USER_AGENT,
              Accept: "text/plain, */*;q=0.1"
            }
          })) as unknown as Response)
        : await opts.customFetchFn!(currentUrl.toString(), {
            method: "GET",
            redirect: "manual",
            signal: opts.signal,
            headers: {
              "User-Agent": PUBLIC_READER_USER_AGENT,
              Accept: "text/plain, */*;q=0.1"
            }
          });

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        await res.body?.cancel().catch(() => undefined);
        if (!loc) return null;
        currentUrl = new URL(loc, currentUrl);
        continue;
      }

      if (res.status >= 200 && res.status < 300) {
        return await readBodyWithByteLimit(res, 512 * 1024);
      }

      await res.body?.cancel().catch(() => undefined);
      return null;
    } finally {
      if (pinnedAgent) {
        await pinnedAgent.close().catch(() => undefined);
      }
    }
  }
  return null;
}

/**
 * Part B.1 — Safe Public Page Reader (`src/bridges/public-page-reader.ts`)
 * - Strictly `http`/`https` on ports 80/443 only
 * - DNS SSRF resolution guard on initial URL AND every redirect (max 3 redirects)
 * - Respects `robots.txt` (`BLOCKED_BY_ROBOTS`)
 * - Generic `User-Agent: VanPhongAI-Reader/1.0`, zero cookies/login
 * - 15s timeout, <=2MB body, `text/html` or `text/plain` only
 * - Strips script/style/nav and sanitizes via `sanitizeSource`
 */
export async function readPublicPage(
  rawUrl: string,
  options?: PublicPageReaderOptions
): Promise<PublicPageReadResult> {
  const requestedUrl = String(rawUrl ?? "").trim();
  const timeoutMs = options?.timeoutMs ?? PUBLIC_READER_TIMEOUT_MS;
  const maxBytes = options?.maxBytes ?? PUBLIC_READER_MAX_BYTES;
  const maxRedirects = options?.maxRedirects ?? PUBLIC_READER_MAX_REDIRECTS;
  const lookupFn = options?.lookupFn ?? defaultLookupFn;
  const customFetchFn = options?.fetchFn;
  const usePinnedUndiciAgent = !customFetchFn;

  let currentUrl: URL;
  try {
    currentUrl = new URL(requestedUrl);
  } catch {
    return {
      ok: false,
      status: "SSRF_BLOCKED",
      requestedUrl,
      reason: `INVALID_URL: Địa chỉ "${requestedUrl}" không phải URL hợp lệ (cần http:// hoặc https://).`
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("TIMEOUT")), timeoutMs);
  const robotsCache = new Map<string, string | null>();

  try {
    for (let redirectHop = 0; redirectHop <= maxRedirects; redirectHop++) {
      const ssrfCheck = await validateUrlAgainstSsrf(currentUrl, lookupFn);
      if (!ssrfCheck.ok) {
        return {
          ok: false,
          status: ssrfCheck.status,
          requestedUrl,
          reason: ssrfCheck.reason
        };
      }

      // Check robots.txt for this origin
      const originKey = currentUrl.origin.toLowerCase();
      if (!robotsCache.has(originKey)) {
        try {
          const robotsContent = await fetchRobotsTxtForOrigin(currentUrl, {
            lookupFn,
            customFetchFn,
            usePinnedUndiciAgent,
            signal: controller.signal,
            maxRedirects
          });
          robotsCache.set(originKey, robotsContent);
        } catch (robErr) {
          const msg = robErr instanceof Error ? robErr.message : String(robErr);
          if (msg.startsWith("SSRF_BLOCKED") || msg.startsWith("UNSUPPORTED_PLATFORM")) {
            return {
              ok: false,
              status: "SSRF_BLOCKED",
              requestedUrl,
              reason: msg
            };
          }
          robotsCache.set(originKey, null);
        }
      }

      const robotsTxt = robotsCache.get(originKey) ?? null;
      const pathAndQuery = `${currentUrl.pathname || "/"}${currentUrl.search || ""}`;
      if (robotsTxt !== null && !isAllowedByRobotsTxt(robotsTxt, pathAndQuery)) {
        return {
          ok: false,
          status: "BLOCKED_BY_ROBOTS",
          requestedUrl,
          reason: `BLOCKED_BY_ROBOTS: Tệp robots.txt của ${currentUrl.hostname} từ chối đọc đường dẫn "${pathAndQuery}".`
        };
      }

      const pinnedAgent = usePinnedUndiciAgent
        ? createPinnedIpAgent(currentUrl.hostname, ssrfCheck.pinnedIp, ssrfCheck.pinnedFamily)
        : null;

      let res: Response;
      let rawBody = "";
      let rawContentType = "";
      try {
        // Always call `fetch` imported from the SAME `undici` package as `UndiciAgent`
        // (avoids cross-major Dispatcher incompatibilities with Node 22/24 built-in undici 6/7!)
        res = pinnedAgent
          ? ((await undiciFetch(currentUrl.toString(), {
              method: "GET",
              redirect: "manual",
              signal: controller.signal,
              dispatcher: pinnedAgent,
              headers: {
                "User-Agent": PUBLIC_READER_USER_AGENT,
                Accept: "text/html, text/plain;q=0.9"
              }
            })) as unknown as Response)
          : await customFetchFn!(currentUrl.toString(), {
              method: "GET",
              redirect: "manual",
              signal: controller.signal,
              headers: {
                "User-Agent": PUBLIC_READER_USER_AGENT,
                Accept: "text/html, text/plain;q=0.9"
              }
            });

        if (res.status >= 300 && res.status < 400) {
          await res.body?.cancel().catch(() => undefined);
          if (redirectHop >= maxRedirects) {
            return {
              ok: false,
              status: "TOO_MANY_REDIRECTS",
              requestedUrl,
              httpStatus: res.status,
              reason: `TOO_MANY_REDIRECTS: Vượt quá giới hạn ${maxRedirects} lần chuyển hướng.`
            };
          }
          const locationHeader = res.headers.get("location");
          if (!locationHeader) {
            return {
              ok: false,
              status: "HTTP_ERROR",
              requestedUrl,
              httpStatus: res.status,
              reason: `HTTP_ERROR: Phản hồi chuyển hướng ${res.status} thiếu trường Location.`
            };
          }
          currentUrl = new URL(locationHeader, currentUrl);
          continue;
        }

        if (!res.ok) {
          await res.body?.cancel().catch(() => undefined);
          return {
            ok: false,
            status: "HTTP_ERROR",
            requestedUrl,
            httpStatus: res.status,
            reason: `HTTP_${res.status}: Trang đích từ chối hoặc báo lỗi HTTP ${res.status}.`
          };
        }

        rawContentType = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
        if (rawContentType !== "text/html" && rawContentType !== "text/plain") {
          await res.body?.cancel().catch(() => undefined);
          return {
            ok: false,
            status: "UNSUPPORTED_CONTENT_TYPE",
            requestedUrl,
            reason: `UNSUPPORTED_CONTENT_TYPE: Định dạng "${rawContentType || "unknown"}" không được hỗ trợ (chỉ nhận text/html hoặc text/plain).`
          };
        }

        rawBody = await readBodyWithByteLimit(res, maxBytes);
      } finally {
        if (pinnedAgent) {
          await pinnedAgent.close().catch(() => undefined);
        }
      }
      const extractedText =
        rawContentType === "text/html"
          ? extractMainTextFromHtml(rawBody)
          : rawBody.replace(/\r\n/g, "\n").trim();

      const { sanitized, hadInjection } = sanitizeSource(extractedText);
      const cleanText = sanitized.trim();
      const sha256 = crypto.createHash("sha256").update(cleanText, "utf8").digest("hex");
      const domain = currentUrl.hostname
        .toLowerCase()
        .replace(/[^a-z0-9.-]+/g, "-")
        .replace(/^-+|-+$/g, "");

      return {
        ok: true,
        status: "OK",
        requestedUrl,
        finalUrl: currentUrl.toString(),
        domain: domain || "external-host",
        fetchedAt: new Date().toISOString(),
        sha256,
        contentType: rawContentType,
        text: cleanText,
        hadInjection
      };
    }

    return {
      ok: false,
      status: "TOO_MANY_REDIRECTS",
      requestedUrl,
      reason: `TOO_MANY_REDIRECTS: Vượt quá giới hạn ${maxRedirects} lần chuyển hướng.`
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (controller.signal.aborted || msg.includes("TIMEOUT") || msg.includes("AbortError")) {
      return {
        ok: false,
        status: "TIMEOUT",
        requestedUrl,
        reason: `TIMEOUT: Quá hạn ${Math.round(timeoutMs / 1000)} giây khi đọc "${requestedUrl}".`
      };
    }
    if (msg === "RESPONSE_TOO_LARGE") {
      return {
        ok: false,
        status: "RESPONSE_TOO_LARGE",
        requestedUrl,
        reason: `RESPONSE_TOO_LARGE: Trang vượt quá giới hạn dung lượng 2MB.`
      };
    }
    return {
      ok: false,
      status: "NETWORK_ERROR",
      requestedUrl,
      reason: `NETWORK_ERROR: Không thể kết nối trang "${requestedUrl}" (${msg}).`
    };
  } finally {
    clearTimeout(timer);
  }
}
