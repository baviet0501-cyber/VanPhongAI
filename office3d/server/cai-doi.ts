import fsSync from "node:fs";
import fs from "node:fs/promises";
import type http from "node:http";
import path from "node:path";
import {
  docEbookQua01,
  docKhoiEbook,
  timBienTrongVanBan,
  tinhMucDuyetTuLichNac,
  trichDongLichNac,
  type MausBotApprovalLevel
} from "../../doi/ebook.js";
import {
  DEFAULT_GIO_DOC_SO_QUANG_CAO,
  DEFAULT_GIO_LAM_VIEC,
  DEFAULT_GIO_SOAT_DOI,
  EBOOK_LICH_KHOI_IDS,
  LICH_CHO_CHU_VIET,
  TIME_HHMM_RX,
  sinhDanhSachLichEbook,
  taoBodyTaoLich,
  tinhCacMocQuetTasks
} from "../../doi/lich.js";
import {
  CANH_BAO_TRUNG_MAUSBOT,
  MAUSBOT_DEFAULT_BOT_NAME,
  MODEL_SELECTION_RX,
  THONG_BAO_DOI_TEN_MAUSBOT,
  sinhFileDoi,
  tinhMaBamBanSinh,
  type GioLamViec,
  type ThongTinDoi
} from "../../doi/sinh-file-doi.js";
import { readVanPhongConfig, type MausBotWireBot } from "./mausbot-bridge.js";
import {
  MausBotHttpError,
  MausBotWriter,
  assertTokenFileOutsideBoNao,
  isPathInsideDir,
  type MausBotModelOption,
  type MausBotRoutineRecord,
  type MausBotSendResult,
  type TeamApplyResult
} from "./mausbot-ghi.js";
import { formatVietnamTimestamp } from "./sao-luu-bo-nao.js";
import { readJsonBody, sendJson, type OfficeEventBus, type RouteHandler } from "./server.js";

export const PREVIEW_TTL_MS = 10 * 60_000;

export const SAMPLE_FORBIDDEN_BUSINESS = "Doanh Nghiệp Mẫu VanPhongAI";
export const SAMPLE_FORBIDDEN_VALUES: Readonly<Record<string, string>> = {
  business: "Doanh Nghiệp Mẫu VanPhongAI",
  sanPham: "Bộ sản phẩm mẫu dùng để chạy thử đội nhân sự AI",
  khach: "Chủ doanh nghiệp nhỏ muốn xây đội AI vận hành mỗi ngày (mẫu)",
  nganSachQuangCao: "500.000đ/ngày (mẫu)",
  mucDungQuangCao: "1.000.000đ (mẫu)"
};

export const INTERVIEW_PLACEHOLDERS = {
  business: "[ĐIỀN: tên business]",
  sanPham: "{SẢN PHẨM} = sản phẩm chính của bạn",
  khach: "{KHÁCH} = chân dung khách hàng mục tiêu trong 1 câu",
  nganSachQuangCao: "[ĐIỀN] — ngân sách tối đa mỗi đề xuất Ads (VD 500.000đ/ngày)",
  mucDungQuangCao: "[ĐIỀN] — VD tiêu hết 1.000.000đ mà chưa có đơn → tắt",
  gioLamViecBatDau: DEFAULT_GIO_LAM_VIEC.batDau,
  gioLamViecKetThuc: DEFAULT_GIO_LAM_VIEC.ketThuc,
  gioSoatDoi: DEFAULT_GIO_SOAT_DOI,
  gioDocSoQuangCao: DEFAULT_GIO_DOC_SO_QUANG_CAO
} as const;

export interface CaiDoiWriterLike {
  teamApply(file: string, opts: { dryRun: boolean }): Promise<TeamApplyResult>;
  taoLich(input: ReturnType<typeof taoBodyTaoLich>): Promise<MausBotRoutineRecord>;
  docLich(): Promise<MausBotRoutineRecord[]>;
  docModel(): Promise<MausBotModelOption[]>;
  docBot(): Promise<MausBotWireBot[]>;
  docBotMoi(): Promise<MausBotWireBot[]>;
  guiChoTroLy?(
    text: string,
    sendId: string,
    opts?: { dryRun?: boolean }
  ): Promise<MausBotSendResult>;
}

export interface CaiDoiHandlerOptions {
  rootDir: string;
  eventBus: OfficeEventBus;
  writer?: CaiDoiWriterLike;
  now?: () => Date;
  getCurrentBots?: () => MausBotWireBot[];
  botRetryAttempts?: number;
  botRetryDelayMs?: number;
}

interface StoredPreview {
  createdAtMs: number;
  teamFilePath: string;
  teamFileSha256: string;
  thongTin: ThongTinDoi;
  capNhatChiDan: boolean;
  boNaoDir: string;
  soBot: number;
  plan: string[];
  warnings: string[];
  doiTenMausBot: boolean;
  counts: { created: number; changed: number; unchanged: number; deleted: number };
}

function getThongTinPath(rootDir: string): string {
  return path.join(rootDir, "workspace", "doi", "thong-tin.json");
}

async function readSavedThongTin(rootDir: string): Promise<ThongTinDoi | null> {
  try {
    const raw = await fs.readFile(getThongTinPath(rootDir), "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as ThongTinDoi;
  } catch {
    return null;
  }
}

async function writeThongTinAtomic(rootDir: string, thongTin: ThongTinDoi): Promise<void> {
  const target = getThongTinPath(rootDir);
  await fs.mkdir(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, `${JSON.stringify(thongTin, null, 2)}\n`, "utf8");
  await fs.rename(tmp, target);
}

function validateTextValue(raw: unknown, fieldLabel: string, fieldKey: string): string {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    throw new Error(`Vui lòng nhập "${fieldLabel}".`);
  }
  const value = raw.trim();
  if (timBienTrongVanBan(value).length > 0) {
    throw new Error(`Trường "${fieldLabel}" không được chứa ký hiệu mẫu (${value}).`);
  }
  if (SAMPLE_FORBIDDEN_VALUES[fieldKey] && value === SAMPLE_FORBIDDEN_VALUES[fieldKey]) {
    throw new Error(`Trường "${fieldLabel}" vẫn đang là giá trị mẫu — hãy nhập thông tin thật.`);
  }
  return value;
}

function validateHhmm(raw: unknown, label: string, fallback?: string): string {
  const val = typeof raw === "string" && raw.trim() ? raw.trim() : fallback ?? "";
  if (!TIME_HHMM_RX.test(val)) {
    throw new Error(`${label} phải theo định dạng HH:MM (00:00–23:59).`);
  }
  return val;
}

function sanitizeLichBatNgay(raw: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const id of EBOOK_LICH_KHOI_IDS) {
    if ((raw as Record<string, unknown>)[id] === true) {
      out[id] = true;
    }
  }
  return out;
}

function parseInterviewInput(body: unknown, roleNames: readonly string[]): {
  thongTin: ThongTinDoi;
  capNhatChiDan: boolean;
} {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error("Dữ liệu phỏng vấn không hợp lệ.");
  }
  const raw = body as Record<string, unknown>;

  const business = validateTextValue(raw.business, "Tên doanh nghiệp (business)", "business");
  const sanPham = validateTextValue(raw.sanPham, "Sản phẩm chính", "sanPham");
  const khach = validateTextValue(raw.khach, "Chân dung khách hàng", "khach");
  const nganSachQuangCao = validateTextValue(
    raw.nganSachQuangCao,
    "Ngân sách tối đa mỗi đề xuất Quảng cáo",
    "nganSachQuangCao"
  );
  const mucDungQuangCao = validateTextValue(
    raw.mucDungQuangCao,
    "Mức tiêu thử tối đa trước khi dừng Quảng cáo",
    "mucDungQuangCao"
  );

  const rawGioLamViec = (
    raw.gioLamViec && typeof raw.gioLamViec === "object" && !Array.isArray(raw.gioLamViec)
      ? raw.gioLamViec
      : {}
  ) as Record<string, unknown>;
  const gioLamViec: GioLamViec = {
    batDau: validateHhmm(
      rawGioLamViec.batDau,
      "Giờ bắt đầu làm việc",
      DEFAULT_GIO_LAM_VIEC.batDau
    ),
    ketThuc: validateHhmm(
      rawGioLamViec.ketThuc,
      "Giờ kết thúc làm việc",
      DEFAULT_GIO_LAM_VIEC.ketThuc
    )
  };
  tinhCacMocQuetTasks(gioLamViec);

  const gioSoatDoi = validateHhmm(raw.gioSoatDoi, "Giờ soát đội Chủ nhật", DEFAULT_GIO_SOAT_DOI);
  const gioDocSoQuangCao = validateHhmm(
    raw.gioDocSoQuangCao,
    "Giờ đọc số Quảng cáo",
    DEFAULT_GIO_DOC_SO_QUANG_CAO
  );

  const modelTheoBot: Record<string, string> = {};
  if (raw.modelTheoBot && typeof raw.modelTheoBot === "object" && !Array.isArray(raw.modelTheoBot)) {
    for (const [k, v] of Object.entries(raw.modelTheoBot as Record<string, unknown>)) {
      if (typeof v === "string" && v.trim()) {
        const cleaned = v.trim();
        if (!MODEL_SELECTION_RX.test(cleaned)) {
          throw new Error(`Model của "${k}" phải có dạng INSTANCE/MODEL.`);
        }
        modelTheoBot[k.trim()] = cleaned;
      }
    }
  }

  let defaultModel = typeof raw.model === "string" ? raw.model.trim() : "";
  if (!defaultModel) {
    const firstSelected = Object.values(modelTheoBot)[0];
    if (firstSelected) defaultModel = firstSelected;
  }
  if (!defaultModel || !MODEL_SELECTION_RX.test(defaultModel)) {
    throw new Error("Vui lòng chọn model hợp lệ (dạng INSTANCE/MODEL) từ danh sách OpenMausBot.");
  }

  for (const vai of roleNames) {
    if (!modelTheoBot[vai]) {
      modelTheoBot[vai] = defaultModel;
    }
  }

  const lichBatNgay = sanitizeLichBatNgay(raw.lichBatNgay);
  const capNhatChiDan = raw.capNhatChiDan === true;

  return {
    thongTin: {
      business,
      sanPham,
      khach,
      nganSachQuangCao,
      mucDungQuangCao,
      model: defaultModel,
      modelTheoBot,
      gioLamViec,
      gioSoatDoi,
      gioDocSoQuangCao,
      lichBatNgay
    },
    capNhatChiDan
  };
}

/**
 * Checks browser-originated POST protection beyond server.ts's Host + x-vanphongai-token checks:
 * Origin must exactly match http://<Host>, X-VanPhongAI: 1 must be present, and Content-Type must be application/json.
 */
export function hasValidCaiDoiPostHeaders(req: http.IncomingMessage): boolean {
  const host = typeof req.headers.host === "string" ? req.headers.host.trim().toLowerCase() : "";
  const origin = typeof req.headers.origin === "string" ? req.headers.origin.trim().toLowerCase() : "";
  if (!host || !origin || origin !== `http://${host}`) {
    return false;
  }

  const vpHeader = req.headers["x-vanphongai"];
  if (typeof vpHeader !== "string" || vpHeader.trim() !== "1") {
    return false;
  }

  const contentType =
    typeof req.headers["content-type"] === "string"
      ? req.headers["content-type"].trim().toLowerCase()
      : "";
  if (!contentType.startsWith("application/json")) {
    return false;
  }

  return true;
}

export function createCaiDoiHandler(options: CaiDoiHandlerOptions): RouteHandler {
  const rootDir = path.resolve(options.rootDir);
  const now = options.now ?? (() => new Date());
  const botRetryAttempts = Math.max(0, options.botRetryAttempts ?? 5);
  const botRetryDelayMs = Math.max(0, options.botRetryDelayMs ?? 1_000);

  let dangChay = false;
  let lastPreview: StoredPreview | null = null;

  const getWriter = async () => {
    const cfg = await readVanPhongConfig(rootDir);
    const writer: CaiDoiWriterLike =
      options.writer ??
      new MausBotWriter({
        config: cfg,
        getBots: options.getCurrentBots
      });
    return { cfg, writer };
  };

  return async (req, res, url) => {
    const method = (req.method ?? "GET").toUpperCase();
    const pathname = url.pathname;

    if (
      pathname !== "/api/cai-doi/trang-thai" &&
      pathname !== "/api/cai-doi/xem-truoc" &&
      pathname !== "/api/cai-doi/cai"
    ) {
      return false;
    }

    if (method === "GET" && pathname === "/api/cai-doi/trang-thai") {
      const [{ cfg, writer }, ebook, khoiList, savedThongTin] = await Promise.all([
        getWriter(),
        docEbookQua01(rootDir),
        docKhoiEbook(rootDir),
        readSavedThongTin(rootDir)
      ]);

      const nenMongKhoi = khoiList.find((k) => k.khoi === "nen-mong");
      const boNaoDir = cfg.boNao?.dir ? path.resolve(cfg.boNao.dir) : null;
      const boNaoTonTai = boNaoDir !== null && fsSync.existsSync(boNaoDir);
      const boNaoCoGit = boNaoTonTai && fsSync.existsSync(path.join(boNaoDir!, ".git"));

      const tokenFileRaw = cfg.mausbot.tokenFile?.trim() ?? null;
      const tokenFileResolved = tokenFileRaw ? path.resolve(tokenFileRaw) : null;
      const tokenFileTonTai = tokenFileResolved !== null && fsSync.existsSync(tokenFileResolved);
      const tokenNgoaiBoNao =
        tokenFileResolved === null || boNaoDir === null || !isPathInsideDir(tokenFileResolved, boNaoDir);

      let mausbotConnected = false;
      let existingBots: MausBotWireBot[] = [];
      let docBotLoi: string | null = null;
      try {
        existingBots = await writer.docBotMoi();
        mausbotConnected = true;
      } catch (err) {
        docBotLoi = err instanceof Error ? err.message : "Chưa kết nối được tới OpenMausBot.";
      }

      let models: MausBotModelOption[] = [];
      let docModelLoi: string | null = null;
      if (mausbotConnected) {
        try {
          models = await writer.docModel();
        } catch (err) {
          docModelLoi = err instanceof Error ? err.message : "Không đọc được danh sách model.";
        }
      }

      let tokenHopLe = false;
      let existingRoutines: MausBotRoutineRecord[] = [];
      let tokenLoi: string | null = null;
      if (!tokenFileResolved) {
        tokenLoi = "Chưa cấu hình mausbot.tokenFile trong workspace/vanphongai.config.json.";
      } else if (!tokenNgoaiBoNao) {
        tokenLoi = "Đường dẫn tokenFile nằm bên trong thư mục Bộ não — hãy dời ra ngoài.";
      } else if (!tokenFileTonTai) {
        tokenLoi = `Chưa có file token tại ${tokenFileResolved}.`;
      } else if (mausbotConnected) {
        try {
          existingRoutines = await writer.docLich();
          tokenHopLe = true;
        } catch (err) {
          if (err instanceof MausBotHttpError && err.status === 401) {
            tokenLoi = "Token OpenMausBot đã hết hạn hoặc bị thu hồi (401).";
          } else {
            tokenLoi = err instanceof Error ? err.message : "Không kiểm tra được token.";
          }
        }
      }

      const existingNameSet = new Set(existingBots.map((b) => b.name.trim().toLowerCase()));
      const existingRoutineNameSet = new Set(existingRoutines.map((r) => r.name.trim()));
      const coMausBotMacDinh = existingNameSet.has(MAUSBOT_DEFAULT_BOT_NAME.toLowerCase());

      const vaiTro = ebook.hoSo.map((h) => {
        const nac = tinhMucDuyetTuLichNac(h.lichNac);
        const goiY = trichDongLichNac(h.lichNac, "Bộ não gợi ý");
        const daCoTrongMausBot = existingNameSet.has(h.vai.trim().toLowerCase());
        return {
          so: h.so,
          phong: h.phong,
          vai: h.vai,
          dongNacKhoiDiem: nac.dongNacKhoiDiem,
          nacNhoNhat: nac.nacNhoNhat,
          mucDuyet: nac.mucDuyet,
          boNaoGoiY: goiY,
          daCoTrongMausBot,
          ...(h.so === 1 && coMausBotMacDinh && !daCoTrongMausBot
            ? { seDoiTenTuMausBot: true }
            : {})
        };
      });

      const previewSpecs = await sinhDanhSachLichEbook({
        rootDir,
        thongTin: {
          mucDungQuangCao: savedThongTin?.mucDungQuangCao || "[chưa điền]",
          gioLamViec: savedThongTin?.gioLamViec ?? DEFAULT_GIO_LAM_VIEC,
          gioSoatDoi: savedThongTin?.gioSoatDoi ?? DEFAULT_GIO_SOAT_DOI,
          gioDocSoQuangCao: savedThongTin?.gioDocSoQuangCao ?? DEFAULT_GIO_DOC_SO_QUANG_CAO,
          lichBatNgay: savedThongTin?.lichBatNgay
        }
      });

      let xemTruocConHan: {
        teamFileSha256: string;
        hetHanLuc: string;
        plan: string[];
        warnings: string[];
        doiTenMausBot: boolean;
        counts: StoredPreview["counts"];
      } | null = null;
      if (lastPreview && now().getTime() - lastPreview.createdAtMs <= PREVIEW_TTL_MS) {
        xemTruocConHan = {
          teamFileSha256: lastPreview.teamFileSha256,
          hetHanLuc: new Date(lastPreview.createdAtMs + PREVIEW_TTL_MS).toISOString(),
          plan: lastPreview.plan,
          warnings: lastPreview.warnings,
          doiTenMausBot: lastPreview.doiTenMausBot,
          counts: lastPreview.counts
        };
      }

      sendJson(res, 200, {
        ok: true,
        dangChay,
        mausbot: {
          connected: mausbotConnected,
          botCount: existingBots.length,
          coBotDaTonTai: vaiTro.some((v) => v.daCoTrongMausBot),
          loi: docBotLoi
        },
        boNao: {
          dir: boNaoDir,
          tonTai: boNaoTonTai,
          coGit: boNaoCoGit
        },
        token: {
          path: tokenFileResolved,
          tonTai: tokenFileTonTai,
          ngoaiBoNao: tokenNgoaiBoNao,
          hopLe: tokenHopLe,
          loi: tokenLoi
        },
        thongTin: savedThongTin,
        placeholders: INTERVIEW_PLACEHOLDERS,
        models,
        docModelLoi,
        vaiTro,
        nenMong: nenMongKhoi
          ? {
              nguon: nenMongKhoi.nguon,
              noiDung: nenMongKhoi.noiDung
            }
          : null,
        lichEbook: previewSpecs.map((s) => ({
          khoi: s.khoi,
          name: s.name,
          tenLich: s.tenLich,
          botVai: s.botVai,
          khiNaoEbook: s.khiNaoEbook,
          moTaLich: s.moTaLich,
          nguon: s.nguon,
          enabled: s.enabled,
          daCo: existingRoutineNameSet.has(s.name.trim())
        })),
        lichChoChuViet: LICH_CHO_CHU_VIET,
        xemTruoc: xemTruocConHan
      });
      return true;
    }

    if (method === "POST" && (pathname === "/api/cai-doi/xem-truoc" || pathname === "/api/cai-doi/cai")) {
      if (!hasValidCaiDoiPostHeaders(req)) {
        sendJson(res, 403, {
          ok: false,
          error: "Yêu cầu bị từ chối: thiếu Origin hợp lệ, X-VanPhongAI: 1 hoặc Content-Type JSON."
        });
        return true;
      }

      if (dangChay) {
        sendJson(res, 409, {
          ok: false,
          error: "Đang có một lượt xem trước hoặc cài đội đang chạy. Vui lòng đợi xong."
        });
        return true;
      }

      let body: unknown;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        const msg =
          err instanceof Error && err.message === "BODY_TOO_LARGE"
            ? "Dữ liệu gửi lên quá lớn."
            : "JSON gửi lên không hợp lệ.";
        sendJson(res, 400, { ok: false, error: msg });
        return true;
      }

      dangChay = true;
      try {
        const { cfg, writer } = await getWriter();
        const boNaoDir = cfg.boNao?.dir?.trim();
        if (!boNaoDir || !path.isAbsolute(boNaoDir)) {
          sendJson(res, 400, {
            ok: false,
            error: "Chưa cấu hình đường dẫn tuyệt đối boNao.dir trong workspace/vanphongai.config.json."
          });
          return true;
        }
        const resolvedBoNaoDir = path.resolve(boNaoDir);
        if (!fsSync.existsSync(resolvedBoNaoDir)) {
          sendJson(res, 400, {
            ok: false,
            error: `Thư mục Bộ não chưa tồn tại (${resolvedBoNaoDir}). Hãy chạy: npm run bo-nao:tao`
          });
          return true;
        }
        const tokenFile = cfg.mausbot.tokenFile?.trim();
        if (!tokenFile) {
          sendJson(res, 400, {
            ok: false,
            error: "Chưa cấu hình mausbot.tokenFile trong workspace/vanphongai.config.json."
          });
          return true;
        }
        assertTokenFileOutsideBoNao(tokenFile, resolvedBoNaoDir);

        if (pathname === "/api/cai-doi/xem-truoc") {
          const [ebook, khoiList] = await Promise.all([
            docEbookQua01(rootDir),
            docKhoiEbook(rootDir)
          ]);
          const roleNames = ebook.hoSo.map((h) => h.vai);

          let parsedInput: { thongTin: ThongTinDoi; capNhatChiDan: boolean };
          try {
            parsedInput = parseInterviewInput(body, roleNames);
          } catch (err) {
            sendJson(res, 400, {
              ok: false,
              error: err instanceof Error ? err.message : "Dữ liệu phỏng vấn không hợp lệ."
            });
            return true;
          }

          await writeThongTinAtomic(rootDir, parsedInput.thongTin);

          const existingBots = await writer.docBotMoi();
          const existingBotNames = new Set(existingBots.map((b) => b.name.trim().toLowerCase()));

          const genResult = await sinhFileDoi({
            rootDir,
            thongTin: parsedInput.thongTin,
            boNaoDir: resolvedBoNaoDir,
            existingBotNames,
            capNhatChiDan: parsedInput.capNhatChiDan,
            ghiBoNao: true
          });

          const dryPlan = await writer.teamApply(genResult.teamFilePath, { dryRun: true });
          const existingRoutines = await writer.docLich();
          const existingRoutineNames = new Set(existingRoutines.map((r) => r.name.trim()));

          const lichSpecs = await sinhDanhSachLichEbook({
            rootDir,
            thongTin: parsedInput.thongTin
          });

          const lichSeTao = lichSpecs
            .filter((s) => !existingRoutineNames.has(s.name.trim()))
            .map((s) => ({
              khoi: s.khoi,
              name: s.name,
              tenLich: s.tenLich,
              botVai: s.botVai,
              moTaLich: s.moTaLich,
              nguon: s.nguon,
              enabled: s.enabled,
              promptPreview: s.prompt
            }));
          const lichDaCo = lichSpecs
            .filter((s) => existingRoutineNames.has(s.name.trim()))
            .map((s) => ({
              khoi: s.khoi,
              name: s.name,
              tenLich: s.tenLich,
              botVai: s.botVai,
              moTaLich: s.moTaLich,
              nguon: s.nguon
            }));

          const nenMongKhoi = khoiList.find((k) => k.khoi === "nen-mong");
          const createdAtMs = now().getTime();
          const planLines = genResult.doiTenMausBot
            ? [THONG_BAO_DOI_TEN_MAUSBOT, ...dryPlan.plan]
            : [...dryPlan.plan];
          const previewWarnings = [...dryPlan.warnings];
          if (genResult.canhBaoTrungMausBot) {
            previewWarnings.push(CANH_BAO_TRUNG_MAUSBOT);
          }

          lastPreview = {
            createdAtMs,
            teamFilePath: genResult.teamFilePath,
            teamFileSha256: genResult.teamFileSha256,
            thongTin: parsedInput.thongTin,
            capNhatChiDan: parsedInput.capNhatChiDan,
            boNaoDir: resolvedBoNaoDir,
            soBot: genResult.soBot,
            plan: planLines,
            warnings: previewWarnings,
            doiTenMausBot: genResult.doiTenMausBot,
            counts: {
              created: dryPlan.created,
              changed: dryPlan.changed,
              unchanged: dryPlan.unchanged,
              deleted: dryPlan.deleted
            }
          };

          sendJson(res, 200, {
            ok: true,
            teamFileSha256: genResult.teamFileSha256,
            hetHanLuc: new Date(createdAtMs + PREVIEW_TTL_MS).toISOString(),
            plan: planLines,
            counts: lastPreview.counts,
            warnings: previewWarnings,
            doiTenMausBot: genResult.doiTenMausBot,
            doiTenThongBao: genResult.doiTenMausBot ? THONG_BAO_DOI_TEN_MAUSBOT : null,
            botDaCo: ebook.hoSo
              .filter((h) => existingBotNames.has(h.vai.trim().toLowerCase()))
              .map((h) => h.vai),
            capNhatChiDan: parsedInput.capNhatChiDan,
            lichSeTao,
            lichDaCo,
            lichChoChuViet: LICH_CHO_CHU_VIET,
            nenMong: nenMongKhoi
              ? {
                  nguon: nenMongKhoi.nguon,
                  noiDung: nenMongKhoi.noiDung
                }
              : null,
            botsMdDaSuaTay: Boolean(genResult.botsMdDaSuaTay)
          });
          return true;
        }

        // POST /api/cai-doi/cai
        if (!lastPreview) {
          sendJson(res, 400, {
            ok: false,
            error: "Bạn cần bấm 'Lưu & xem trước' trước khi cài đội."
          });
          return true;
        }

        const currentTime = now();
        if (currentTime.getTime() - lastPreview.createdAtMs > PREVIEW_TTL_MS) {
          lastPreview = null;
          sendJson(res, 400, {
            ok: false,
            error: "Bản xem trước đã quá 10 phút. Vui lòng bấm 'Lưu & xem trước' lại."
          });
          return true;
        }

        const bodyRec =
          body && typeof body === "object" && !Array.isArray(body)
            ? (body as Record<string, unknown>)
            : {};
        const clientSha =
          typeof bodyRec.teamFileSha256 === "string" ? bodyRec.teamFileSha256.trim() : "";
        if (!clientSha || clientSha !== lastPreview.teamFileSha256) {
          sendJson(res, 400, {
            ok: false,
            error: "Mã bản xem trước không khớp. Vui lòng bấm 'Lưu & xem trước' lại."
          });
          return true;
        }

        let diskSha: string;
        try {
          diskSha = await tinhMaBamBanSinh(lastPreview.teamFilePath);
        } catch {
          sendJson(res, 400, {
            ok: false,
            error: "File đội đã sinh không còn trên đĩa. Vui lòng bấm 'Lưu & xem trước' lại."
          });
          return true;
        }
        if (diskSha !== lastPreview.teamFileSha256) {
          lastPreview = null;
          sendJson(res, 400, {
            ok: false,
            error: "File đội trên đĩa đã thay đổi sau khi xem trước. Vui lòng xem trước lại."
          });
          return true;
        }

        const effectiveThongTin: ThongTinDoi = {
          ...lastPreview.thongTin,
          ...(bodyRec.lichBatNgay !== undefined
            ? { lichBatNgay: sanitizeLichBatNgay(bodyRec.lichBatNgay) }
            : {})
        };
        if (bodyRec.lichBatNgay !== undefined) {
          await writeThongTinAtomic(rootDir, effectiveThongTin);
        }

        const applyRes = await writer.teamApply(lastPreview.teamFilePath, { dryRun: false });

        const lichSpecs = await sinhDanhSachLichEbook({
          rootDir,
          thongTin: effectiveThongTin
        });

        const lichDaTao: Array<{ khoi: string; name: string; enabled: boolean }> = [];
        const lichBoQua: string[] = [];
        const lichLoi: string[] = [];
        let firstErrorStatus: number | null = null;

        try {
          const routinesBefore = await writer.docLich();
          const existingRoutineNames = new Set(routinesBefore.map((r) => r.name.trim()));
          const neededBotNames = new Set(
            lichSpecs
              .filter((s) => !existingRoutineNames.has(s.name.trim()))
              .map((s) => s.botVai.trim().toLowerCase())
          );

          const buildBotMap = (list: readonly MausBotWireBot[]): Map<string, string> => {
            const m = new Map<string, string>();
            for (const b of list) {
              const key = b.name.trim().toLowerCase();
              if (!m.has(key)) {
                m.set(key, b.id);
              }
            }
            return m;
          };

          let botIdByName = buildBotMap(await writer.docBotMoi());
          if (neededBotNames.size > 0) {
            for (let attempt = 0; attempt < botRetryAttempts; attempt += 1) {
              const stillMissing = Array.from(neededBotNames).some((name) => !botIdByName.has(name));
              if (!stillMissing) break;
              if (botRetryDelayMs > 0) {
                await new Promise<void>((resolve) => setTimeout(resolve, botRetryDelayMs));
              }
              botIdByName = buildBotMap(await writer.docBotMoi());
            }
          }

          for (const spec of lichSpecs) {
            if (existingRoutineNames.has(spec.name.trim())) {
              lichBoQua.push(spec.name);
              continue;
            }
            const botId = botIdByName.get(spec.botVai.trim().toLowerCase());
            if (!botId) {
              lichLoi.push(`Không tìm thấy bot "${spec.botVai}" trong OpenMausBot.`);
              continue;
            }
            try {
              await writer.taoLich(taoBodyTaoLich(spec, botId));
              lichDaTao.push({ khoi: spec.khoi, name: spec.name, enabled: spec.enabled });
            } catch (err) {
              if (err instanceof MausBotHttpError && firstErrorStatus === null) {
                firstErrorStatus = err.status;
              }
              lichLoi.push(
                err instanceof Error ? err.message : `Lỗi khi tạo lịch "${spec.name}".`
              );
            }
          }
        } catch (err) {
          if (err instanceof MausBotHttpError) {
            firstErrorStatus = err.status;
          }
          lichLoi.push(err instanceof Error ? err.message : "Lỗi khi đọc danh sách bot/lịch.");
        }

        const soLichDangBat = lichDaTao.filter((l) => l.enabled).length;
        const ts = formatVietnamTimestamp(currentTime);
        const quyetDinhPath = path.join(lastPreview.boNaoDir, "3-Kien-thuc", "Quyet-dinh.md");
        await fs.mkdir(path.dirname(quyetDinhPath), { recursive: true });
        let prevQuyetDinh = "";
        try {
          prevQuyetDinh = await fs.readFile(quyetDinhPath, "utf8");
        } catch {
          prevQuyetDinh = "# Quyết định\n";
        }
        const sep = prevQuyetDinh.length === 0 || prevQuyetDinh.endsWith("\n") ? "" : "\n";
        const decisionLine = `${ts.label} — Chủ cài đội: ${lastPreview.soBot} bot, ${lichDaTao.length} lịch (${soLichDangBat} đang bật)`;
        await fs.writeFile(quyetDinhPath, `${prevQuyetDinh}${sep}${decisionLine}\n`, "utf8");

        const eventPayload = {
          gio: ts.label,
          soBot: lastPreview.soBot,
          created: applyRes.created,
          changed: applyRes.changed,
          unchanged: applyRes.unchanged,
          soLichTao: lichDaTao.length,
          soLichBoQua: lichBoQua.length,
          soLichDangBat
        };

        lastPreview = null;
        options.eventBus.emit("cai_doi", eventPayload);

        if (lichLoi.length > 0) {
          const status = firstErrorStatus === 401 ? 401 : 500;
          sendJson(res, status, {
            ok: false,
            error: `Đội đã cài; đã tạo ${lichDaTao.length}/${lichSpecs.length} lịch; bấm Xem trước rồi Cài đội lại để tạo nốt (lịch đã có sẽ được bỏ qua). Chi tiết: ${lichLoi[0]}`,
            ...eventPayload,
            lichDaTao,
            lichBoQua,
            lichLoi,
            quyetDinhDaGhi: decisionLine
          });
          return true;
        }

        sendJson(res, 200, {
          ok: true,
          ...eventPayload,
          plan: applyRes.plan,
          lichDaTao,
          lichBoQua,
          quyetDinhDaGhi: decisionLine
        });
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Lỗi khi cài đội.";
        const status = err instanceof MausBotHttpError && err.status === 401 ? 401 : 500;
        sendJson(res, status, { ok: false, error: msg });
        return true;
      } finally {
        dangChay = false;
      }
    }

    return false;
  };
}
