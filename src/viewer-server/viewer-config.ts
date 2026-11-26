import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

export const VIEWER_DEFAULT_HOST = "127.0.0.1";
export const VIEWER_DEFAULT_PORT = 4186;
export const OFFICE_DEFAULT_PORT = 4173;
export const MAX_VIEWER_USERS = 5;

export const ViewerAuthModeSchema = z.enum(["PASSWORD", "CLOUDFLARE_ACCESS"]);
export type ViewerAuthMode = z.infer<typeof ViewerAuthModeSchema>;

export const ViewerTunnelModeSchema = z.enum(["NONE", "QUICK_TUNNEL", "NAMED_TUNNEL"]);
export type ViewerTunnelMode = z.infer<typeof ViewerTunnelModeSchema>;

export const ViewerHiddenSectionsSchema = z
  .object({
    roles: z.boolean().default(false),
    timeline: z.boolean().default(false),
    posts: z.boolean().default(false),
    ads: z.boolean().default(false),
    competitors: z.boolean().default(false),
    news: z.boolean().default(false),
    scene3d: z.boolean().default(false)
  })
  .default({
    roles: false,
    timeline: false,
    posts: false,
    ads: false,
    competitors: false,
    news: false,
    scene3d: false
  });

export type ViewerHiddenSections = z.infer<typeof ViewerHiddenSectionsSchema>;

export const CloudflareAccessConfigSchema = z.object({
  teamDomain: z.string().min(1),
  aud: z.string().min(1)
});

export const ViewerConfigSchema = z.object({
  version: z.literal(1).default(1),
  enabled: z.boolean().default(true),
  authMode: ViewerAuthModeSchema.default("PASSWORD"),
  host: z.string().default(VIEWER_DEFAULT_HOST),
  port: z
    .number()
    .int()
    .min(1)
    .max(65535)
    .refine((val) => val !== OFFICE_DEFAULT_PORT, {
      message: `VIEWER_PORT_FORBIDDEN: Cổng trang xem không được trùng cổng mặc định của máy chủ văn phòng (${OFFICE_DEFAULT_PORT}).`
    })
    .default(VIEWER_DEFAULT_PORT),
  tunnelMode: ViewerTunnelModeSchema.default("NONE"),
  cloudflareAccess: CloudflareAccessConfigSchema.optional(),
  hiddenSections: ViewerHiddenSectionsSchema
});

export type ViewerConfig = z.infer<typeof ViewerConfigSchema>;

export const ViewerUsernameSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9._-]{2,32}$/, "Tên tài khoản chỉ gồm chữ, số, '.', '_', '-' (2–32 ký tự).");

export const ViewerUserRecordSchema = z.object({
  username: ViewerUsernameSchema,
  salt: z.string().min(16),
  passwordHash: z.string().min(32),
  role: z.literal("VIEWER").default("VIEWER"),
  createdAt: z.string()
});

export type ViewerUserRecord = z.infer<typeof ViewerUserRecordSchema>;

export const ViewerAuthFileSchema = z.object({
  version: z.literal(1).default(1),
  users: z.array(ViewerUserRecordSchema).max(MAX_VIEWER_USERS)
});

export type ViewerAuthFile = z.infer<typeof ViewerAuthFileSchema>;

export function isLoopbackHost(rawHost: string): boolean {
  const norm = rawHost.trim().toLowerCase();
  return norm === "127.0.0.1" || norm === "localhost" || norm === "::1" || norm === "[::1]";
}

export function normalizeCloudflareIssuer(teamDomain: string): string {
  const trimmed = teamDomain.trim().replace(/\/+$/, "");
  if (!trimmed) {
    throw new Error("MISSING_CLOUDFLARE_TEAM_DOMAIN: Thiếu teamDomain trong cấu hình Cloudflare Access.");
  }
  if (/^https?:\/\//i.test(trimmed)) {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") {
      throw new Error("INVALID_CLOUDFLARE_TEAM_DOMAIN: teamDomain phải dùng https://");
    }
    return `${parsed.protocol}//${parsed.host}`;
  }
  return `https://${trimmed}`;
}

export function viewerConfigPath(rootDir: string): string {
  return path.resolve(rootDir, "workspace", "viewer.json");
}

export function viewerAuthPath(rootDir: string): string {
  return path.resolve(rootDir, "workspace", "viewer-auth.json");
}

export function buildDefaultViewerConfig(): ViewerConfig {
  return ViewerConfigSchema.parse({});
}

export async function readViewerConfig(
  rootDir: string
): Promise<{ exists: boolean; config: ViewerConfig }> {
  const filePath = viewerConfigPath(rootDir);
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const parsed = ViewerConfigSchema.parse(JSON.parse(raw));
    return { exists: true, config: parsed };
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      return { exists: false, config: buildDefaultViewerConfig() };
    }
    throw err;
  }
}

export async function readViewerAuthFile(
  rootDir: string
): Promise<{ exists: boolean; data: ViewerAuthFile }> {
  const filePath = viewerAuthPath(rootDir);
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const parsed = ViewerAuthFileSchema.parse(JSON.parse(raw));
    return { exists: true, data: parsed };
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      return { exists: false, data: { version: 1, users: [] } };
    }
    throw err;
  }
}
