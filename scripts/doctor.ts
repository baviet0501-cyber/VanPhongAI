import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  buildCandidatePorts,
  discoverMausBotPort,
  readVanPhongConfig
} from "../office3d/server/mausbot-bridge.js";
import { DEFAULT_CLI_CMD, isPathInsideDir } from "../office3d/server/mausbot-ghi.js";

const execFileAsync = promisify(execFile);

export const MIN_NODE_MAJOR = 22;
export const MIN_NODE_MINOR = 12;
export const GMT_PLUS_7_OFFSET_MINUTES = -420;

export type TokenApiState = "not_configured" | "inside_bo_nao" | "missing_file" | "unchecked" | "valid" | "expired" | "error";

export interface DoctorCheckResult {
  nodeVersion: string;
  nodeOk: boolean;
  threeOk: boolean;
  mausbotPort: number | null;
  checkedPorts: number[];
  boNaoDir: string | null;
  boNaoExists: boolean;
  boNaoIsGitRepo: boolean;
  boNaoGitRemoteConfigured: boolean;
  mausbotDataDir: string | null;
  mausbotDataDirExists: boolean;
  mausbotCliDisplay: string;
  mausbotCliOk: boolean;
  tokenFile: string | null;
  tokenFileExists: boolean;
  tokenOutsideBoNao: boolean;
  tokenState: TokenApiState;
  timezoneOffsetMinutes: number;
  isGmtPlus7: boolean;
}

export function isNodeVersionSupported(versionString: string): boolean {
  const cleaned = versionString.replace(/^v/i, "");
  const parts = cleaned.split(".");
  const major = Number(parts[0] ?? 0);
  const minor = Number(parts[1] ?? 0);
  if (!Number.isInteger(major) || !Number.isInteger(minor)) return false;
  if (major > MIN_NODE_MAJOR) return true;
  if (major < MIN_NODE_MAJOR) return false;
  return minor >= MIN_NODE_MINOR;
}

async function defaultCheckCli(cliParts: readonly string[]): Promise<boolean> {
  const cmd = cliParts[0];
  if (!cmd) return false;
  const args = [...cliParts.slice(1), "--help"];
  try {
    await execFileAsync(cmd, args, {
      timeout: 5_000,
      windowsHide: true
    });
    return true;
  } catch {
    return false;
  }
}

function formatCliDisplay(cliParts: readonly string[]): string {
  return cliParts
    .map((p) => (/\s/.test(p) ? `"${p}"` : p))
    .join(" ");
}

export async function runDoctorChecks(options: {
  rootDir?: string;
  nodeVersion?: string;
  candidatePorts?: readonly number[];
  probeTimeoutMs?: number;
  checkCli?: (cliParts: readonly string[]) => Promise<boolean>;
  fetchImpl?: typeof fetch;
  timezoneOffsetMinutes?: number;
} = {}): Promise<DoctorCheckResult> {
  const rootDir = path.resolve(options.rootDir ?? process.cwd());
  const nodeVersion = options.nodeVersion ?? process.versions.node;
  const nodeOk = isNodeVersionSupported(nodeVersion);
  const fetchFn = options.fetchImpl ?? globalThis.fetch;

  const threeModulePath = path.join(rootDir, "node_modules", "three", "build", "three.module.js");
  const threeOk = fs.existsSync(threeModulePath);

  const cfg = await readVanPhongConfig(rootDir);
  const checkedPorts = options.candidatePorts
    ? [...options.candidatePorts]
    : buildCandidatePorts(cfg.mausbot.port);

  const mausbotPort = await discoverMausBotPort(checkedPorts, {
    timeoutMs: options.probeTimeoutMs ?? 1_500,
    fetchImpl: fetchFn
  });

  const boNaoDir = cfg.boNao?.dir ? path.resolve(cfg.boNao.dir) : null;
  const boNaoExists = boNaoDir !== null && fs.existsSync(boNaoDir);
  const boNaoIsGitRepo = boNaoExists && fs.existsSync(path.join(boNaoDir!, ".git"));
  const boNaoGitRemoteConfigured = Boolean(cfg.boNao?.gitRemote?.trim());

  const mausbotDataDir = cfg.mausbot.dataDir ? path.resolve(cfg.mausbot.dataDir) : null;
  const mausbotDataDirExists = mausbotDataDir !== null && fs.existsSync(mausbotDataDir);

  const cliParts = cfg.mausbot.cli && cfg.mausbot.cli.length > 0 ? cfg.mausbot.cli : DEFAULT_CLI_CMD;
  const mausbotCliDisplay = formatCliDisplay(cliParts);
  const mausbotCliOk = await (options.checkCli ?? defaultCheckCli)(cliParts);

  const tokenFileRaw = cfg.mausbot.tokenFile?.trim();
  const tokenFile = tokenFileRaw ? path.resolve(tokenFileRaw) : null;
  const tokenOutsideBoNao =
    tokenFile === null || boNaoDir === null || !isPathInsideDir(tokenFile, boNaoDir);
  const tokenFileExists = tokenFile !== null && fs.existsSync(tokenFile);

  let tokenState: TokenApiState = "not_configured";
  if (tokenFile !== null) {
    if (!tokenOutsideBoNao) {
      tokenState = "inside_bo_nao";
    } else if (!tokenFileExists) {
      tokenState = "missing_file";
    } else if (mausbotPort === null) {
      tokenState = "unchecked";
    } else {
      try {
        const token = fs.readFileSync(tokenFile, "utf8").trim();
        if (!token) {
          tokenState = "expired";
        } else {
          const res = await fetchFn(`http://127.0.0.1:${mausbotPort}/api/routines`, {
            method: "GET",
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(options.probeTimeoutMs ?? 2_000)
          });
          if (res.status === 200) {
            tokenState = "valid";
          } else if (res.status === 401) {
            tokenState = "expired";
          } else {
            tokenState = "error";
          }
        }
      } catch {
        tokenState = "error";
      }
    }
  }

  const timezoneOffsetMinutes =
    options.timezoneOffsetMinutes ?? new Date().getTimezoneOffset();
  const isGmtPlus7 = timezoneOffsetMinutes === GMT_PLUS_7_OFFSET_MINUTES;

  return {
    nodeVersion,
    nodeOk,
    threeOk,
    mausbotPort,
    checkedPorts,
    boNaoDir,
    boNaoExists,
    boNaoIsGitRepo,
    boNaoGitRemoteConfigured,
    mausbotDataDir,
    mausbotDataDirExists,
    mausbotCliDisplay,
    mausbotCliOk,
    tokenFile,
    tokenFileExists,
    tokenOutsideBoNao,
    tokenState,
    timezoneOffsetMinutes,
    isGmtPlus7
  };
}

function formatOffsetLabel(offsetMinutes: number): string {
  const hours = -offsetMinutes / 60;
  const sign = hours >= 0 ? "+" : "";
  return `GMT${sign}${hours}`;
}

export function formatDoctorReport(result: DoctorCheckResult): string {
  const boNaoLine = !result.boNaoDir
    ? "  [CẢNH BÁO] Chưa cấu hình boNao.dir trong workspace/vanphongai.config.json"
    : !result.boNaoExists
      ? `  [CẢNH BÁO] Thư mục Bộ não chưa tồn tại (${result.boNaoDir}) — hãy chạy: npm run bo-nao:tao`
      : !result.boNaoIsGitRepo
        ? `  [CẢNH BÁO] Thư mục Bộ não chưa phải kho git (${result.boNaoDir}) — hãy chạy: npm run bo-nao:tao`
        : `  [ĐẠT] Bộ não tồn tại và đã có kho git (${result.boNaoDir})`;

  const remoteLine = result.boNaoGitRemoteConfigured
    ? "  [ĐẠT] boNao.gitRemote đã cấu hình"
    : "  [CẢNH BÁO] boNao.gitRemote chưa cấu hình (chỉ tự lưu cục bộ, chưa đẩy lên kho từ xa)";

  const dataDirLine = !result.mausbotDataDir
    ? "  [CẢNH BÁO] Chưa cấu hình mausbot.dataDir (chưa sao lưu được trí nhớ riêng của bot)"
    : result.mausbotDataDirExists
      ? `  [ĐẠT] Thư mục dữ liệu OpenMausBot tồn tại (${result.mausbotDataDir})`
      : `  [CẢNH BÁO] Thư mục mausbot.dataDir chưa tồn tại (${result.mausbotDataDir})`;

  const cliLine = result.mausbotCliOk
    ? `  [ĐẠT] Chạy được mausbot.cli (${result.mausbotCliDisplay})`
    : `  [CẢNH BÁO] Không chạy được mausbot.cli (${result.mausbotCliDisplay}) — kiểm tra trường mausbot.cli trong workspace/vanphongai.config.json`;

  const tokenOutTarget = result.tokenFile ?? "D:\\Viet\\VanPhongAI-Data\\mausbot.token";
  const twoTokenCmds = [
    `      Lệnh 1: ${result.mausbotCliDisplay} login`,
    `      Lệnh 2: ${result.mausbotCliDisplay} token create vanphongai --scope admin --expires 180d --out ${tokenOutTarget}`
  ];

  const tokenOutsideLine = !result.tokenFile
    ? "  [CẢNH BÁO] Chưa kiểm tra vị trí tokenFile (vì chưa cấu hình mausbot.tokenFile)"
    : result.tokenOutsideBoNao
      ? `  [ĐẠT] tokenFile nằm ngoài thư mục Bộ não (${result.tokenFile})`
      : `  [LỖI] tokenFile nằm BÊN TRONG thư mục Bộ não (${result.tokenFile}) — hãy dời ra ngoài để tránh lộ vào git`;

  const tokenLines: string[] = [];
  if (result.tokenState === "not_configured") {
    tokenLines.push("  [CẢNH BÁO] Chưa cấu hình mausbot.tokenFile trong workspace/vanphongai.config.json");
  } else if (result.tokenState === "inside_bo_nao") {
    tokenLines.push("  [CẢNH BÁO] Chưa kiểm tra hiệu lực token vì tokenFile đang nằm trong Bộ não");
  } else if (result.tokenState === "missing_file") {
    tokenLines.push(`  [CẢNH BÁO] Chưa thấy file token (${result.tokenFile}). Chạy 1 lần 2 lệnh sau để tạo:`);
    tokenLines.push(...twoTokenCmds);
  } else if (result.tokenState === "valid") {
    tokenLines.push("  [ĐẠT] Token OpenMausBot còn hiệu lực (GET /api/routines trả 200)");
  } else if (result.tokenState === "expired") {
    tokenLines.push("  [CẢNH BÁO] Token OpenMausBot đã hết hạn hoặc không hợp lệ (401). Chạy lại 2 lệnh sau:");
    tokenLines.push(...twoTokenCmds);
  } else if (result.tokenState === "unchecked") {
    tokenLines.push(`  [CẢNH BÁO] Có file token (${result.tokenFile}) nhưng OpenMausBot chưa mở nên chưa kiểm tra được GET /api/routines`);
  } else {
    tokenLines.push("  [CẢNH BÁO] Không kiểm tra được token qua GET /api/routines");
  }

  const tzLine = result.isGmtPlus7
    ? "  [ĐẠT] Múi giờ máy là GMT+7 (giờ Việt Nam)"
    : `  [CẢNH BÁO] Múi giờ máy hiện là ${formatOffsetLabel(result.timezoneOffsetMinutes)}, khuyến nghị GMT+7 cho lịch chạy ebook`;

  const lines: string[] = [
    "Kiểm tra máy VanPhongAI v2:",
    result.nodeOk
      ? `  [ĐẠT] Node.js v${result.nodeVersion} (yêu cầu >= ${MIN_NODE_MAJOR}.${MIN_NODE_MINOR})`
      : `  [LỖI] Node.js v${result.nodeVersion} quá cũ (cần >= ${MIN_NODE_MAJOR}.${MIN_NODE_MINOR})`,
    result.threeOk
      ? "  [ĐẠT] Thư viện three đã có trong node_modules"
      : "  [LỖI] Thiếu thư viện three trong node_modules (hãy chạy: npm ci)",
    result.mausbotPort !== null
      ? `  [ĐẠT] OpenMausBot đang trả lời tại cổng ${result.mausbotPort}`
      : `  [CẢNH BÁO] Chưa thấy OpenMausBot ở các cổng ${result.checkedPorts.join(", ")} (văn phòng 3D vẫn mở được nhưng robot sẽ đứng chờ)`,
    boNaoLine,
    remoteLine,
    dataDirLine,
    cliLine,
    tokenOutsideLine,
    ...tokenLines,
    tzLine
  ];
  return lines.join("\n");
}

const isDirectEntry =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectEntry) {
  runDoctorChecks()
    .then((result) => {
      console.log(formatDoctorReport(result));
      if (!result.nodeOk || !result.threeOk || !result.tokenOutsideBoNao) {
        process.exit(1);
      }
    })
    .catch((err: unknown) => {
      console.error("Lỗi khi kiểm tra máy:", err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
