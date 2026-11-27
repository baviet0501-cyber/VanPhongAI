import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildCandidatePorts,
  discoverMausBotPort,
  readVanPhongConfig
} from "../office3d/server/mausbot-bridge.js";

export const MIN_NODE_MAJOR = 22;
export const MIN_NODE_MINOR = 12;

export interface DoctorCheckResult {
  nodeVersion: string;
  nodeOk: boolean;
  threeOk: boolean;
  mausbotPort: number | null;
  checkedPorts: number[];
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

export async function runDoctorChecks(options: {
  rootDir?: string;
  nodeVersion?: string;
  candidatePorts?: readonly number[];
  probeTimeoutMs?: number;
} = {}): Promise<DoctorCheckResult> {
  const rootDir = path.resolve(options.rootDir ?? process.cwd());
  const nodeVersion = options.nodeVersion ?? process.versions.node;
  const nodeOk = isNodeVersionSupported(nodeVersion);

  const threeModulePath = path.join(rootDir, "node_modules", "three", "build", "three.module.js");
  const threeOk = fs.existsSync(threeModulePath);

  const cfg = await readVanPhongConfig(rootDir);
  const checkedPorts = options.candidatePorts
    ? [...options.candidatePorts]
    : buildCandidatePorts(cfg.mausbot.port);

  const mausbotPort = await discoverMausBotPort(checkedPorts, {
    timeoutMs: options.probeTimeoutMs ?? 1_500
  });

  return {
    nodeVersion,
    nodeOk,
    threeOk,
    mausbotPort,
    checkedPorts
  };
}

export function formatDoctorReport(result: DoctorCheckResult): string {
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
      : `  [CẢNH BÁO] Chưa thấy OpenMausBot ở các cổng ${result.checkedPorts.join(", ")} (văn phòng 3D vẫn mở được nhưng robot sẽ đứng chờ)`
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
      if (!result.nodeOk || !result.threeOk) {
        process.exit(1);
      }
    })
    .catch((err: unknown) => {
      console.error("Lỗi khi kiểm tra máy:", err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
