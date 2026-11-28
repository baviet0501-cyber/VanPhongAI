import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import {
  docEbookQua01,
  docKhoiEbook,
  timBienTrongVanBan,
  trichDongLichNac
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
  DEFAULT_BOT_APPROVAL,
  MAUSBOT_DEFAULT_BOT_NAME,
  MODEL_SELECTION_RX,
  THONG_BAO_DOI_TEN_MAUSBOT,
  THONG_BAO_QUYEN_FULL,
  parseMoTaVaiEbook,
  sinhFileDoi,
  tinhMaBamBanSinh,
  type GioLamViec,
  type ThongTinDoi
} from "../../doi/sinh-file-doi.js";
import {
  INTERVIEW_PLACEHOLDERS,
  PREVIEW_TTL_MS,
  SAMPLE_FORBIDDEN_VALUES,
  hasValidCaiDoiPostHeaders,
  type CaiDoiWriterLike
} from "./cai-doi.js";
import {
  B4_MAC_DINH_VAI,
  B6_THU_TU_VAI,
  CAU_DUYET_HO_SO_DOANH_NGHIEP,
  CAU_TEST2_CHOT_SALE,
  CAU_TEST3_QUANG_CAO,
  LO_TRINH_STEP_IDS,
  danhGiaLoTrinh,
  docHoacTaoLoTrinhFile,
  ghiLoTrinhFile,
  quetTasksBoNao,
  taoNoiDungBatDauPhongVan,
  taoNoiDungGuiMedia,
  type KetQuaBaiTest,
  type LoTrinhStepId
} from "./lo-trinh.js";
import { readVanPhongConfig, type MausBotWireBot } from "./mausbot-bridge.js";
import {
  MausBotHttpError,
  MausBotWriter,
  assertTokenFileOutsideBoNao,
  isPathInsideDir,
  taoSendIdNgauNhien,
  tinhSendId,
  type MausBotModelOption,
  type MausBotRoutineRecord
} from "./mausbot-ghi.js";
import { formatVietnamTimestamp, toAsciiSlug } from "./sao-luu-bo-nao.js";
import { readJsonBody, sendJson, type OfficeEventBus, type RouteHandler } from "./server.js";

export interface LoTrinhHandlerOptions {
  rootDir: string;
  eventBus: OfficeEventBus;
  writer?: CaiDoiWriterLike;
  now?: () => Date;
  getCurrentBots?: () => MausBotWireBot[];
  botRetryAttempts?: number;
  botRetryDelayMs?: number;
}

interface StoredStepPreview {
  kind: "B1" | "B4";
  createdAtMs: number;
  teamFilePath: string;
  teamFileSha256: string;
  boNaoDir: string;
  soBot: number;
  vaiChon?: string[];
  themVaiMoi?: string[];
  plan: string[];
  warnings: string[];
  doiTenMausBot: boolean;
  counts: { created: number; changed: number; unchanged: number; deleted: number };
}

function getThongTinPath(rootDir: string): string {
  return path.join(rootDir, "workspace", "doi", "thong-tin.json");
}

async function readSavedThongTin(rootDir: string): Promise<Partial<ThongTinDoi> | null> {
  try {
    const raw = await fs.readFile(getThongTinPath(rootDir), "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as Partial<ThongTinDoi>;
  } catch {
    return null;
  }
}

async function writeThongTinAtomic(rootDir: string, thongTin: Partial<ThongTinDoi>): Promise<void> {
  const target = getThongTinPath(rootDir);
  await fs.mkdir(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, `${JSON.stringify(thongTin, null, 2)}\n`, "utf8");
  await fs.rename(tmp, target);
}

async function appendQuyetDinh(boNaoDir: string, line: string): Promise<void> {
  const quyetDinhPath = path.join(boNaoDir, "3-Kien-thuc", "Quyet-dinh.md");
  await fs.mkdir(path.dirname(quyetDinhPath), { recursive: true });
  let prev = "";
  try {
    prev = await fs.readFile(quyetDinhPath, "utf8");
  } catch {
    prev = "# Quyết định\n";
  }
  const sep = prev.length === 0 || prev.endsWith("\n") ? "" : "\n";
  await fs.writeFile(quyetDinhPath, `${prev}${sep}${line}\n`, "utf8");
}

function validateRealText(raw: unknown, label: string, fieldKey: string): string {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    throw new Error(`Vui lòng nhập "${label}".`);
  }
  const value = raw.trim();
  if (timBienTrongVanBan(value).length > 0) {
    throw new Error(`Trường "${label}" không được chứa ký hiệu mẫu (${value}).`);
  }
  if (SAMPLE_FORBIDDEN_VALUES[fieldKey] && value === SAMPLE_FORBIDDEN_VALUES[fieldKey]) {
    throw new Error(`Trường "${label}" vẫn đang là giá trị mẫu — hãy nhập thông tin thật.`);
  }
  return value;
}

function validateHhmm(raw: unknown, label: string, fallback: string): string {
  const val = typeof raw === "string" && raw.trim() ? raw.trim() : fallback;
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

function sanitizeVaiChon(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [...B4_MAC_DINH_VAI];
  const validMap = new Map<string, string>(B4_MAC_DINH_VAI.map((v) => [v.toLowerCase(), v]));
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const canonical = validMap.get(item.trim().toLowerCase());
    if (canonical && !out.includes(canonical)) {
      out.push(canonical);
    }
  }
  return out;
}

export function createLoTrinhHandler(options: LoTrinhHandlerOptions): RouteHandler {
  const rootDir = path.resolve(options.rootDir);
  const now = options.now ?? (() => new Date());
  const botRetryAttempts = Math.max(0, options.botRetryAttempts ?? 5);
  const botRetryDelayMs = Math.max(0, options.botRetryDelayMs ?? 1_000);

  let dangChay = false;
  let lastB1Preview: StoredStepPreview | null = null;
  let lastB4Preview: StoredStepPreview | null = null;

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

  const loadLiveMausBotSnapshot = async (
    writer: CaiDoiWriterLike,
    cfg: Awaited<ReturnType<typeof readVanPhongConfig>>
  ) => {
    const boNaoDir = cfg.boNao?.dir ? path.resolve(cfg.boNao.dir) : null;
    const boNaoTonTai = boNaoDir !== null && fsSync.existsSync(boNaoDir);
    const boNaoCoGit = boNaoTonTai && fsSync.existsSync(path.join(boNaoDir!, ".git"));

    const tokenFileRaw = cfg.mausbot.tokenFile?.trim() ?? null;
    const tokenFileResolved = tokenFileRaw ? path.resolve(tokenFileRaw) : null;
    const tokenFileTonTai = tokenFileResolved !== null && fsSync.existsSync(tokenFileResolved);
    const tokenNgoaiBoNao =
      tokenFileResolved === null ||
      boNaoDir === null ||
      !isPathInsideDir(tokenFileResolved, boNaoDir);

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

    return {
      boNaoDir,
      boNaoTonTai,
      boNaoCoGit,
      tokenFileResolved,
      tokenFileTonTai,
      tokenNgoaiBoNao,
      tokenHopLe,
      tokenLoi,
      mausbotConnected,
      existingBots,
      docBotLoi,
      models,
      docModelLoi,
      existingRoutines
    };
  };

  return async (req, res, url) => {
    const method = (req.method ?? "GET").toUpperCase();
    const pathname = url.pathname;

    if (!pathname.startsWith("/api/lo-trinh/")) {
      return false;
    }

    const allowedRoutes = new Set([
      "GET /api/lo-trinh/trang-thai",
      "POST /api/lo-trinh/cau-chuyen",
      "POST /api/lo-trinh/tick",
      "POST /api/lo-trinh/gui",
      "POST /api/lo-trinh/b1/xem-truoc",
      "POST /api/lo-trinh/b1/cai",
      "POST /api/lo-trinh/b4/xem-truoc",
      "POST /api/lo-trinh/b4/cai",
      "POST /api/lo-trinh/hp6/tao-lich"
    ]);
    if (!allowedRoutes.has(`${method} ${pathname}`)) {
      return false;
    }

    if (method === "GET" && pathname === "/api/lo-trinh/trang-thai") {
      const [{ cfg, writer }, ebook, khoiList, savedThongTin] = await Promise.all([
        getWriter(),
        docEbookQua01(rootDir),
        docKhoiEbook(rootDir),
        readSavedThongTin(rootDir)
      ]);
      const snap = await loadLiveMausBotSnapshot(writer, cfg);
      const khoiById = new Map(khoiList.map((k) => [k.khoi, k]));
      const khoi12 = khoiById.get("cau-chuyen-kinh-doanh")!;
      const khoi13 = khoiById.get("phong-van")!;
      const khoi14 = khoiById.get("de-xuat-doi")!;
      const khoi15 = khoiById.get("mo-ta-vai")!;
      const moTaVaiMap = parseMoTaVaiEbook(khoi15.noiDung);

      const existingNameSet = new Set(snap.existingBots.map((b) => b.name.trim().toLowerCase()));
      const existingRoutineNameSet = new Set(snap.existingRoutines.map((r) => r.name.trim()));
      const coMausBotMacDinh = existingNameSet.has(MAUSBOT_DEFAULT_BOT_NAME.toLowerCase());

      const vaiTro = ebook.hoSo.map((h) => {
        const dongNacKhoiDiem = trichDongLichNac(h.lichNac, "Nấc khởi điểm");
        const goiY = trichDongLichNac(h.lichNac, "Bộ não gợi ý");
        const daCoTrongMausBot = existingNameSet.has(h.vai.trim().toLowerCase());
        return {
          so: h.so,
          phong: h.phong,
          vai: h.vai,
          moTa: moTaVaiMap.get(h.vai.trim().toLowerCase()) ?? "",
          dongNacKhoiDiem,
          mucDuyet: DEFAULT_BOT_APPROVAL,
          boNaoGoiY: goiY,
          daCoTrongMausBot,
          ...(h.so === 1 && coMausBotMacDinh && !daCoTrongMausBot
            ? { seDoiTenTuMausBot: true }
            : {})
        };
      });

      const loTrinh =
        snap.boNaoDir && snap.boNaoTonTai
          ? await danhGiaLoTrinh({
              rootDir,
              boNaoDir: snap.boNaoDir,
              existingBots: snap.existingBots,
              existingRoutines: snap.existingRoutines,
              khoiList,
              now: now(),
              dongBoFile: true
            })
          : null;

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

      const khoiForUi: Record<string, { khoi: string; nguon: string; noiDung: string }> = {};
      for (const id of [
        "quy-tac-ghi-chep",
        "mo-ta-uy-quyen",
        "nen-mong",
        "cau-chuyen-kinh-doanh",
        "phong-van",
        "de-xuat-doi",
        "mo-ta-vai",
        "huan-luyen",
        "media-nhan-dien",
        "ba-bai-test",
        "xong-khi-hp3",
        "xong-khi-hp2"
      ]) {
        const k = khoiById.get(id);
        if (k) {
          khoiForUi[id] = { khoi: k.khoi, nguon: k.nguon, noiDung: k.noiDung };
        }
      }

      const b2PreviewText = taoNoiDungBatDauPhongVan(khoi12.noiDung, khoi13.noiDung);

      sendJson(res, 200, {
        ok: true,
        dangChay,
        mausbot: {
          connected: snap.mausbotConnected,
          botCount: snap.existingBots.length,
          coBotDaTonTai: vaiTro.some((v) => v.daCoTrongMausBot),
          loi: snap.docBotLoi
        },
        boNao: {
          dir: snap.boNaoDir,
          tonTai: snap.boNaoTonTai,
          coGit: snap.boNaoCoGit
        },
        token: {
          path: snap.tokenFileResolved,
          tonTai: snap.tokenFileTonTai,
          ngoaiBoNao: snap.tokenNgoaiBoNao,
          hopLe: snap.tokenHopLe,
          loi: snap.tokenLoi
        },
        thongTin: savedThongTin,
        placeholders: INTERVIEW_PLACEHOLDERS,
        models: snap.models,
        docModelLoi: snap.docModelLoi,
        thongBaoQuyenFull: THONG_BAO_QUYEN_FULL,
        vaiTro,
        khoi: khoiForUi,
        loTrinh: loTrinh
          ? {
              buoc: loTrinh.buoc,
              buocHienTai: loTrinh.buocHienTai,
              thuTu: loTrinh.thuTu,
              hoSoDoanhNghiep: loTrinh.hoSoDoanhNghiep,
              docsWiki: loTrinh.docsWiki,
              b6Vai: loTrinh.b6Vai,
              hp3Checklist: loTrinh.hp3Checklist,
              b2DuyetHoSo: loTrinh.luuTru.b2_duyet_ho_so,
              b3GhimTroLy: loTrinh.luuTru.b3_ghim_tro_ly,
              b4VaiChon: loTrinh.luuTru.b4_vai_chon,
              b5DuTriNho: loTrinh.luuTru.b5_du_tri_nho,
              b6MediaCamGiac: loTrinh.luuTru.b6_media_cam_giac,
              b8: {
                test1: loTrinh.luuTru.b8_test1,
                test1ChuDe: loTrinh.luuTru.b8_test1_chu_de,
                test1ThoiDiem: loTrinh.luuTru.b8_test1_thoi_diem,
                test1GhiChu: loTrinh.luuTru.b8_test1_ghi_chu,
                test1MocTask: loTrinh.luuTru.b8_test1_moc_task,
                test2: loTrinh.luuTru.b8_test2,
                test2ThoiDiem: loTrinh.luuTru.b8_test2_thoi_diem,
                test2GhiChu: loTrinh.luuTru.b8_test2_ghi_chu,
                test3: loTrinh.luuTru.b8_test3,
                test3ThoiDiem: loTrinh.luuTru.b8_test3_thoi_diem,
                test3GhiChu: loTrinh.luuTru.b8_test3_ghi_chu
              },
              daGui: loTrinh.luuTru.da_gui,
              soLichDaCo: loTrinh.soLichDaCo,
              tongSoLichEbook: loTrinh.tongSoLichEbook
            }
          : null,
        noiDungGuiDuKien: {
          B2: b2PreviewText,
          B2_DUYET: CAU_DUYET_HO_SO_DOANH_NGHIEP,
          B4: khoi14.noiDung,
          B8_TEST2: CAU_TEST2_CHOT_SALE,
          B8_TEST3: CAU_TEST3_QUANG_CAO
        },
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
        lichChoChuViet: LICH_CHO_CHU_VIET
      });
      return true;
    }

    // All POST routes require Origin + X-VanPhongAI: 1 + application/json + single-flight lock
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
        error: "Đang có một thao tác Lộ trình đang chạy. Vui lòng đợi xong."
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

    const bodyRec =
      body && typeof body === "object" && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};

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

      const khoiList = await docKhoiEbook(rootDir);
      const khoi12 = khoiList.find((k) => k.khoi === "cau-chuyen-kinh-doanh")!;

      const evaluateNow = async () => {
        let bots: MausBotWireBot[] = [];
        let routines: MausBotRoutineRecord[] = [];
        try {
          bots = await writer.docBotMoi();
        } catch {
          bots = [];
        }
        try {
          routines = await writer.docLich();
        } catch {
          routines = [];
        }
        return danhGiaLoTrinh({
          rootDir,
          boNaoDir: resolvedBoNaoDir,
          existingBots: bots,
          existingRoutines: routines,
          khoiList,
          now: now(),
          dongBoFile: true
        });
      };

      // 1. POST /api/lo-trinh/cau-chuyen — đã bỏ bước HP2 ở GĐ4 (H5)
      if (pathname === "/api/lo-trinh/cau-chuyen") {
        sendJson(res, 410, {
          ok: false,
          error:
            'Bước form Câu chuyện kinh doanh (HP2) đã bỏ; hãy bấm "Bắt đầu phỏng vấn" ở Bước 2 trên trang 3D.',
          chuyenToi: "/"
        });
        return true;
      }

      // 2. POST /api/lo-trinh/tick
      if (pathname === "/api/lo-trinh/tick") {
        const before = await evaluateNow();
        const { state } = await docHoacTaoLoTrinhFile(resolvedBoNaoDir);
        const tsLabel = formatVietnamTimestamp(now()).label;

        const checkStepOpen = (stepId: LoTrinhStepId): boolean => {
          if (!before.buoc[stepId].moKhoa) {
            sendJson(res, 400, {
              ok: false,
              error: `Bước ${stepId} đang khoá vì bước trước chưa hoàn thành.`
            });
            return false;
          }
          return true;
        };

        if (typeof bodyRec.b2DuyetHoSo === "boolean") {
          if (!checkStepOpen("B2")) return true;
          if (bodyRec.b2DuyetHoSo && !before.hoSoDoanhNghiep.coNoiDung) {
            sendJson(res, 400, {
              ok: false,
              error:
                "Chưa thể duyệt vì file Docs-Wiki/Ho-so-doanh-nghiep.md vẫn còn là bản mẫu trống."
            });
            return true;
          }
          state.b2_duyet_ho_so = bodyRec.b2DuyetHoSo;
        }

        if (typeof bodyRec.b3GhimTroLy === "boolean") {
          if (!checkStepOpen("B3")) return true;
          state.b3_ghim_tro_ly = bodyRec.b3GhimTroLy;
        }

        if (Array.isArray(bodyRec.b4VaiChon)) {
          if (!checkStepOpen("B4")) return true;
          const cleaned = sanitizeVaiChon(bodyRec.b4VaiChon);
          if (cleaned.length === 0) {
            sendJson(res, 400, { ok: false, error: "Cần tích chọn ít nhất 1 nhân sự để tạo." });
            return true;
          }
          state.b4_vai_chon = cleaned;
        }

        if (typeof bodyRec.b5DuTriNho === "boolean") {
          if (!checkStepOpen("B5")) return true;
          state.b5_du_tri_nho = bodyRec.b5DuTriNho;
        }

        if (typeof bodyRec.b6MediaCamGiac === "string") {
          if (!checkStepOpen("B6")) return true;
          state.b6_media_cam_giac = bodyRec.b6MediaCamGiac.trim();
        }

        if (bodyRec.b6VaiTick && typeof bodyRec.b6VaiTick === "object") {
          if (!checkStepOpen("B6")) return true;
          const reqRole = bodyRec.b6VaiTick as Record<string, unknown>;
          const vaiRaw = typeof reqRole.vai === "string" ? reqRole.vai.trim() : "";
          const canonicalVai = B6_THU_TU_VAI.find(
            (v) => v.toLowerCase() === vaiRaw.toLowerCase()
          );
          if (!canonicalVai) {
            sendJson(res, 400, { ok: false, error: `Vai không hợp lệ ở Bước 6: ${vaiRaw}` });
            return true;
          }
          const slug = toAsciiSlug(canonicalVai);
          const roleStatus = before.b6Vai.find((v) => v.slug === slug);
          if (!roleStatus || !roleStatus.moKhoa) {
            sendJson(res, 400, {
              ok: false,
              error: `Vai "${canonicalVai}" đang khoá — hãy hoàn thành vai trước theo đúng thứ tự ebook.`
            });
            return true;
          }
          const entry = state.b6_vai[slug] ?? {
            vai: canonicalVai,
            trang_thai: "chua",
            thoi_diem: "",
            ghi_chu: ""
          };
          if (typeof reqRole.xong === "boolean") {
            entry.trang_thai = reqRole.xong ? "xong" : "chua";
            entry.thoi_diem = reqRole.xong ? tsLabel : "";
          }
          if (typeof reqRole.ghiChu === "string") {
            entry.ghi_chu = reqRole.ghiChu.trim();
          }
          state.b6_vai[slug] = entry;
        }

        if (bodyRec.b8Test && typeof bodyRec.b8Test === "object") {
          if (!checkStepOpen("B8")) return true;
          const t = bodyRec.b8Test as Record<string, unknown>;
          const so = Number(t.so);
          const kq = t.ketQua;
          const validKq =
            kq === undefined || kq === "chua" || kq === "dat" || kq === "truot";
          if (![1, 2, 3].includes(so) || !validKq) {
            sendJson(res, 400, { ok: false, error: "Thông tin kết quả bài test Bước 8 không hợp lệ." });
            return true;
          }
          const parsedKq = kq as KetQuaBaiTest | undefined;
          if (so === 1) {
            if (parsedKq !== undefined) {
              state.b8_test1 = parsedKq;
              state.b8_test1_thoi_diem = parsedKq === "chua" ? "" : tsLabel;
              if (parsedKq === "truot") {
                const { maxTaskSo } = await quetTasksBoNao(resolvedBoNaoDir);
                if (state.b8_test1_moc_task !== null) {
                  state.b8_test1_moc_task = Math.max(state.b8_test1_moc_task, maxTaskSo);
                }
                if (typeof t.ghiChu !== "string") {
                  state.b8_test1_ghi_chu = "";
                }
              }
            }
            if (typeof t.chuDe === "string") state.b8_test1_chu_de = t.chuDe.trim();
            if (typeof t.ghiChu === "string") state.b8_test1_ghi_chu = t.ghiChu.trim();
          } else if (so === 2) {
            if (parsedKq !== undefined) {
              state.b8_test2 = parsedKq;
              state.b8_test2_thoi_diem = parsedKq === "chua" ? "" : tsLabel;
            }
            if (typeof t.ghiChu === "string") state.b8_test2_ghi_chu = t.ghiChu.trim();
          } else {
            if (parsedKq !== undefined) {
              state.b8_test3 = parsedKq;
              state.b8_test3_thoi_diem = parsedKq === "chua" ? "" : tsLabel;
            }
            if (typeof t.ghiChu === "string") state.b8_test3_ghi_chu = t.ghiChu.trim();
          }
        }

        if (Array.isArray(bodyRec.hp3Checks)) {
          if (!checkStepOpen("HP3-XONG")) return true;
          for (let i = 0; i < 6; i += 1) {
            if (typeof bodyRec.hp3Checks[i] === "boolean") {
              state.hp3_checks[i] = bodyRec.hp3Checks[i] === true;
            }
          }
        }

        if (bodyRec.ghiChuBuoc && typeof bodyRec.ghiChuBuoc === "object") {
          const gc = bodyRec.ghiChuBuoc as Record<string, unknown>;
          const stepId = typeof gc.buoc === "string" ? gc.buoc.trim() : "";
          if (!(LO_TRINH_STEP_IDS as readonly string[]).includes(stepId)) {
            sendJson(res, 400, { ok: false, error: `Mã bước không hợp lệ: ${stepId}` });
            return true;
          }
          if (!checkStepOpen(stepId as LoTrinhStepId)) return true;
          if (typeof gc.ghiChu === "string") {
            state.buoc[stepId as LoTrinhStepId].ghi_chu = gc.ghiChu.trim();
          }
        }

        await ghiLoTrinhFile(resolvedBoNaoDir, state);
        const after = await evaluateNow();
        sendJson(res, 200, {
          ok: true,
          buoc: after.buoc,
          b6Vai: after.b6Vai,
          hp3Checklist: after.hp3Checklist
        });
        return true;
      }

      // Routes touching MausBot CLI/token require valid tokenFile outside boNao
      const tokenFile = cfg.mausbot.tokenFile?.trim();
      if (!tokenFile) {
        sendJson(res, 400, {
          ok: false,
          error: "Chưa cấu hình mausbot.tokenFile trong workspace/vanphongai.config.json."
        });
        return true;
      }
      assertTokenFileOutsideBoNao(tokenFile, resolvedBoNaoDir);

      // 2b. POST /api/lo-trinh/gui (Luật 2: gửi khối ebook / lệnh lộ trình tới đúng bot đích)
      if (pathname === "/api/lo-trinh/gui") {
        const buoc = typeof bodyRec.buoc === "string" ? bodyRec.buoc.trim().toUpperCase() : "";
        const allowedKeysByBuoc: Record<string, Set<string>> = {
          B2: new Set(["buoc"]),
          B2_DUYET: new Set(["buoc"]),
          B2_SUA: new Set(["buoc", "ghiChuSua"]),
          B4: new Set(["buoc"]),
          B6_MEDIA: new Set(["buoc", "camGiac"]),
          B8: new Set(["buoc", "chuDe"]),
          B8_TEST1: new Set(["buoc", "chuDe"]),
          B8_TEST2: new Set(["buoc"]),
          B8_TEST3: new Set(["buoc"])
        };

        const allowedKeys = allowedKeysByBuoc[buoc];
        if (!allowedKeys) {
          sendJson(res, 400, {
            ok: false,
            error: `Mã bước gửi không hợp lệ: "${buoc}".`
          });
          return true;
        }

        for (const k of Object.keys(bodyRec)) {
          if (!allowedKeys.has(k)) {
            sendJson(res, 400, {
              ok: false,
              error: `KHONG_NHAN_VAN_BAN_TU_DO: Không chấp nhận trường "${k}" cho bước ${buoc}.`
            });
            return true;
          }
        }

        if (typeof writer.guiTinChoBot !== "function") {
          sendJson(res, 500, { ok: false, error: "Writer không hỗ trợ gửi tin cho bot." });
          return true;
        }

        const before = await evaluateNow();
        const lockStep: LoTrinhStepId =
          buoc === "B2" || buoc === "B2_DUYET" || buoc === "B2_SUA"
            ? "B2"
            : buoc === "B4"
              ? "B4"
              : buoc === "B6_MEDIA"
                ? "B6"
                : "B8";
        if (!before.buoc[lockStep].moKhoa) {
          sendJson(res, 400, {
            ok: false,
            error: `Bước ${lockStep} đang khoá — hãy hoàn thành bước trước rồi mới gửi.`
          });
          return true;
        }

        let targetBotName = "Trợ lý điều hành";
        let requireChief = true;
        let noiDung = "";
        let useRandomSendId = false;
        let chuDeLuu: string | null = null;
        let camGiacLuu: string | null = null;

        if (buoc === "B2") {
          const khoi13 = khoiList.find((k) => k.khoi === "phong-van")!;
          noiDung = taoNoiDungBatDauPhongVan(khoi12.noiDung, khoi13.noiDung);
        } else if (buoc === "B2_DUYET") {
          if (!before.hoSoDoanhNghiep.coNoiDung) {
            sendJson(res, 400, {
              ok: false,
              error:
                "Chưa thể duyệt vì file Docs-Wiki/Ho-so-doanh-nghiep.md vẫn còn là bản mẫu trống."
            });
            return true;
          }
          noiDung = CAU_DUYET_HO_SO_DOANH_NGHIEP;
        } else if (buoc === "B2_SUA") {
          const ghiChuSua = typeof bodyRec.ghiChuSua === "string" ? bodyRec.ghiChuSua.trim() : "";
          if (!ghiChuSua || ghiChuSua.length > 4000) {
            sendJson(res, 400, {
              ok: false,
              error: "Vui lòng nhập nội dung cần sửa (1–4.000 ký tự)."
            });
            return true;
          }
          noiDung = ghiChuSua;
          useRandomSendId = true;
        } else if (buoc === "B4") {
          const khoi14 = khoiList.find((k) => k.khoi === "de-xuat-doi")!;
          noiDung = khoi14.noiDung;
        } else if (buoc === "B6_MEDIA") {
          const khoi17 = khoiList.find((k) => k.khoi === "media-nhan-dien")!;
          const savedInfo = (await readSavedThongTin(rootDir)) ?? {};
          const camGiac =
            typeof bodyRec.camGiac === "string" && bodyRec.camGiac.trim()
              ? bodyRec.camGiac.trim()
              : before.luuTru.b6_media_cam_giac.trim();
          try {
            noiDung = taoNoiDungGuiMedia(khoi17.noiDung, {
              business: savedInfo.business ?? "",
              khach: savedInfo.khach ?? "",
              camGiac
            });
          } catch (err) {
            sendJson(res, 400, {
              ok: false,
              error: err instanceof Error ? err.message : "Chưa đủ thông tin để gửi cho Media."
            });
            return true;
          }
          camGiacLuu = camGiac;
          targetBotName = "Media";
          requireChief = false;
        } else if (buoc === "B8" || buoc === "B8_TEST1") {
          const chuDe = typeof bodyRec.chuDe === "string" ? bodyRec.chuDe.trim() : "";
          if (
            !chuDe ||
            chuDe.length > 200 ||
            /[\r\n]/.test(chuDe) ||
            chuDe.includes("[chủ đề]") ||
            timBienTrongVanBan(chuDe).length > 0
          ) {
            sendJson(res, 400, {
              ok: false,
              error: "Vui lòng nhập [chủ đề] ngắn gọn (1 dòng, ≤ 200 ký tự) cho Test 1."
            });
            return true;
          }
          chuDeLuu = chuDe;
          noiDung = `Viết giúp anh một kịch bản video về ${chuDe}`;
        } else if (buoc === "B8_TEST2") {
          noiDung = CAU_TEST2_CHOT_SALE;
          targetBotName = "Chốt sale";
          requireChief = false;
        } else if (buoc === "B8_TEST3") {
          noiDung = CAU_TEST3_QUANG_CAO;
          targetBotName = "Quảng cáo";
          requireChief = false;
        }

        const liveBots = await writer.docBotMoi();
        const matches = liveBots.filter((b) => {
          const sameName = b.name.trim().toLowerCase() === targetBotName.toLowerCase();
          return requireChief ? sameName && b.chiefOfStaff === true : sameName;
        });
        if (matches.length !== 1) {
          sendJson(res, 400, {
            ok: false,
            error: requireChief
              ? 'KHONG_THAY_TRO_LY: Cần có đúng 1 bot tên "Trợ lý điều hành" có chiefOfStaff=true trong OpenMausBot.'
              : `KHONG_THAY_BOT: Không tìm thấy bot "${targetBotName}" trong OpenMausBot.`
          });
          return true;
        }

        const mocTaskTruocKhiGuiTest1 =
          buoc === "B8" || buoc === "B8_TEST1"
            ? (await quetTasksBoNao(resolvedBoNaoDir)).maxTaskSo
            : null;
        const targetBot = matches[0]!;
        const sendId = useRandomSendId
          ? taoSendIdNgauNhien(`vp-${buoc.toLowerCase()}`)
          : tinhSendId(buoc, noiDung);
        const sendRes = await writer.guiTinChoBot(targetBot.id, noiDung, sendId);
        const tsLabel = formatVietnamTimestamp(now()).label;

        const { state } = await docHoacTaoLoTrinhFile(resolvedBoNaoDir);
        const recordKey = buoc === "B8_TEST1" ? "B8" : buoc;
        state.da_gui[recordKey] = {
          send_id: sendRes.sendId,
          thoi_diem: tsLabel,
          ky_tu: sendRes.kyTu
        };
        if (buoc === "B2_DUYET") {
          state.b2_duyet_ho_so = true;
        }
        if (chuDeLuu !== null) {
          state.b8_test1_chu_de = chuDeLuu;
          state.b8_test1_moc_task = mocTaskTruocKhiGuiTest1;
          if (state.b8_test1 === "truot") {
            state.b8_test1 = "chua";
            state.b8_test1_thoi_diem = "";
            state.b8_test1_ghi_chu = "";
          }
        }
        if (camGiacLuu !== null) {
          state.b6_media_cam_giac = camGiacLuu;
        }
        await ghiLoTrinhFile(resolvedBoNaoDir, state);
        const after = await evaluateNow();

        sendJson(res, 200, {
          ok: true,
          buoc,
          botId: sendRes.botId,
          botName: targetBot.name,
          ...(sendRes.taskId ? { taskId: sendRes.taskId } : {}),
          sendId: sendRes.sendId,
          kyTu: sendRes.kyTu,
          ...(sendRes.deduped ? { deduped: true } : {}),
          ...(buoc === "B2_DUYET" ? { buocB2: after.buoc.B2 } : {}),
          buocHienTai: after.buocHienTai
        });
        return true;
      }

      // 3. POST /api/lo-trinh/b1/xem-truoc
      if (pathname === "/api/lo-trinh/b1/xem-truoc") {
        const before = await evaluateNow();
        if (!before.buoc.B1.moKhoa) {
          sendJson(res, 400, {
            ok: false,
            error: "Bước 1 đang khoá — hãy hoàn thành Học phần 2 (đủ 7 mục và tick đủ checklist) trước."
          });
          return true;
        }

        let business: string;
        let model: string;
        try {
          business = validateRealText(bodyRec.business, "Tên doanh nghiệp (business)", "business");
          model = typeof bodyRec.model === "string" ? bodyRec.model.trim() : "";
          if (!model || !MODEL_SELECTION_RX.test(model)) {
            throw new Error("Vui lòng chọn model hợp lệ (dạng INSTANCE/MODEL) cho Trợ lý điều hành.");
          }
        } catch (err) {
          sendJson(res, 400, {
            ok: false,
            error: err instanceof Error ? err.message : "Dữ liệu Bước 1 không hợp lệ."
          });
          return true;
        }

        const prevSaved = (await readSavedThongTin(rootDir)) ?? {};
        await writeThongTinAtomic(rootDir, {
          ...prevSaved,
          business,
          model,
          modelTheoBot: {
            ...(prevSaved.modelTheoBot ?? {}),
            "Trợ lý điều hành": model
          }
        });

        const existingBots = await writer.docBotMoi();
        const existingBotNames = new Set(existingBots.map((b) => b.name.trim().toLowerCase()));
        const outDir = path.join(rootDir, "workspace", "doi", "ban-sinh-b1");

        const genResult = await sinhFileDoi({
          rootDir,
          thongTinTroLy: { business, model },
          boNaoDir: resolvedBoNaoDir,
          outDir,
          existingBotNames,
          capNhatChiDan: bodyRec.capNhatChiDan === true,
          ghiBoNao: true,
          chiTroLy: true
        });

        const dryPlan = await writer.teamApply(genResult.teamFilePath, { dryRun: true });
        const planLines = genResult.doiTenMausBot
          ? [THONG_BAO_DOI_TEN_MAUSBOT, ...dryPlan.plan]
          : [...dryPlan.plan];
        const previewWarnings = [...dryPlan.warnings];
        if (genResult.canhBaoTrungMausBot) {
          previewWarnings.push(CANH_BAO_TRUNG_MAUSBOT);
        }

        const createdAtMs = now().getTime();
        lastB1Preview = {
          kind: "B1",
          createdAtMs,
          teamFilePath: genResult.teamFilePath,
          teamFileSha256: genResult.teamFileSha256,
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
          counts: lastB1Preview.counts,
          warnings: previewWarnings,
          doiTenMausBot: genResult.doiTenMausBot,
          doiTenThongBao: genResult.doiTenMausBot ? THONG_BAO_DOI_TEN_MAUSBOT : null,
          soBot: genResult.soBot
        });
        return true;
      }

      // 4. POST /api/lo-trinh/b1/cai
      if (pathname === "/api/lo-trinh/b1/cai") {
        if (!lastB1Preview) {
          sendJson(res, 400, {
            ok: false,
            error: "Bạn cần bấm 'Lưu & xem trước' ở Bước 1 trước khi cài Trợ lý."
          });
          return true;
        }
        const currentTime = now();
        if (currentTime.getTime() - lastB1Preview.createdAtMs > PREVIEW_TTL_MS) {
          lastB1Preview = null;
          sendJson(res, 400, {
            ok: false,
            error: "Bản xem trước Bước 1 đã quá 10 phút. Vui lòng xem trước lại."
          });
          return true;
        }
        const clientSha =
          typeof bodyRec.teamFileSha256 === "string" ? bodyRec.teamFileSha256.trim() : "";
        if (!clientSha || clientSha !== lastB1Preview.teamFileSha256) {
          sendJson(res, 400, {
            ok: false,
            error: "Mã bản xem trước Bước 1 không khớp. Vui lòng xem trước lại."
          });
          return true;
        }
        const diskSha = await tinhMaBamBanSinh(lastB1Preview.teamFilePath).catch(() => "");
        if (diskSha !== lastB1Preview.teamFileSha256) {
          lastB1Preview = null;
          sendJson(res, 400, {
            ok: false,
            error: "File đội Bước 1 trên đĩa đã đổi. Vui lòng xem trước lại."
          });
          return true;
        }

        const applyRes = await writer.teamApply(lastB1Preview.teamFilePath, { dryRun: false });
        const ts = formatVietnamTimestamp(currentTime);
        const decisionLine = `${ts.label} — Chủ cài Trợ lý điều hành (Bước 1): 1 bot, 4 phòng ban, 0 lịch`;
        await appendQuyetDinh(lastB1Preview.boNaoDir, decisionLine);

        const eventPayload = {
          gio: ts.label,
          buoc: "B1",
          soBot: 1,
          created: applyRes.created,
          changed: applyRes.changed,
          unchanged: applyRes.unchanged,
          soLichTao: 0,
          soLichBoQua: 0,
          soLichDangBat: 0
        };
        lastB1Preview = null;
        options.eventBus.emit("cai_doi", eventPayload);

        const after = await evaluateNow();
        sendJson(res, 200, {
          ok: true,
          ...eventPayload,
          quyetDinhDaGhi: decisionLine,
          buocB1: after.buoc.B1
        });
        return true;
      }

      // 5. POST /api/lo-trinh/b4/xem-truoc
      if (pathname === "/api/lo-trinh/b4/xem-truoc") {
        const before = await evaluateNow();
        if (!before.buoc.B4.moKhoa) {
          sendJson(res, 400, {
            ok: false,
            error: "Bước 4 đang khoá — hãy hoàn thành Bước 3 trước."
          });
          return true;
        }

        const prevSaved = (await readSavedThongTin(rootDir)) ?? {};
        const vaiChon = sanitizeVaiChon(bodyRec.vaiChon);
        if (vaiChon.length === 0) {
          sendJson(res, 400, { ok: false, error: "Vui lòng chọn ít nhất 1 nhân sự để tạo." });
          return true;
        }

        let thongTin: ThongTinDoi;
        try {
          const business = validateRealText(
            bodyRec.business ?? prevSaved.business,
            "Tên doanh nghiệp (business)",
            "business"
          );
          const sanPham = validateRealText(bodyRec.sanPham, "Sản phẩm chính", "sanPham");
          const khach = validateRealText(bodyRec.khach, "Chân dung khách hàng", "khach");
          const nganSachQuangCao = validateRealText(
            bodyRec.nganSachQuangCao,
            "Ngân sách tối đa mỗi đề xuất Quảng cáo",
            "nganSachQuangCao"
          );
          const mucDungQuangCao = validateRealText(
            bodyRec.mucDungQuangCao,
            "Mức tiêu thử tối đa trước khi dừng Quảng cáo",
            "mucDungQuangCao"
          );

          const modelTheoBot: Record<string, string> = { ...(prevSaved.modelTheoBot ?? {}) };
          if (
            bodyRec.modelTheoBot &&
            typeof bodyRec.modelTheoBot === "object" &&
            !Array.isArray(bodyRec.modelTheoBot)
          ) {
            for (const [k, v] of Object.entries(bodyRec.modelTheoBot as Record<string, unknown>)) {
              if (typeof v === "string" && v.trim()) {
                const cleaned = v.trim();
                if (!MODEL_SELECTION_RX.test(cleaned)) {
                  throw new Error(`Model của "${k}" phải có dạng INSTANCE/MODEL.`);
                }
                modelTheoBot[k.trim()] = cleaned;
              }
            }
          }
          let defaultModel =
            typeof bodyRec.model === "string" && bodyRec.model.trim()
              ? bodyRec.model.trim()
              : prevSaved.model?.trim() || Object.values(modelTheoBot)[0] || "";
          if (!defaultModel || !MODEL_SELECTION_RX.test(defaultModel)) {
            throw new Error("Vui lòng chọn model hợp lệ (dạng INSTANCE/MODEL).");
          }
          for (const vai of vaiChon) {
            if (!modelTheoBot[vai]) modelTheoBot[vai] = defaultModel;
          }

          thongTin = {
            business,
            sanPham,
            khach,
            nganSachQuangCao,
            mucDungQuangCao,
            model: defaultModel,
            modelTheoBot,
            gioLamViec: prevSaved.gioLamViec ?? DEFAULT_GIO_LAM_VIEC,
            gioSoatDoi: prevSaved.gioSoatDoi ?? DEFAULT_GIO_SOAT_DOI,
            gioDocSoQuangCao: prevSaved.gioDocSoQuangCao ?? DEFAULT_GIO_DOC_SO_QUANG_CAO,
            lichBatNgay: prevSaved.lichBatNgay ?? {}
          };
        } catch (err) {
          sendJson(res, 400, {
            ok: false,
            error: err instanceof Error ? err.message : "Dữ liệu Bước 4 không hợp lệ."
          });
          return true;
        }

        const existingBots = await writer.docBotMoi();
        const existingBotNames = new Set(existingBots.map((b) => b.name.trim().toLowerCase()));
        const { state } = await docHoacTaoLoTrinhFile(resolvedBoNaoDir);
        const b4AlreadyDone = before.buoc.B4.trangThai === "xong";
        const mergedRoleSet = new Set<string>(
          b4AlreadyDone
            ? [
                ...state.b4_vai_chon.map((v) => v.trim().toLowerCase()),
                ...vaiChon.map((v) => v.trim().toLowerCase()),
                ...B4_MAC_DINH_VAI.filter((v) => existingBotNames.has(v.toLowerCase())).map((v) =>
                  v.toLowerCase()
                )
              ]
            : vaiChon.map((v) => v.trim().toLowerCase())
        );
        const effectiveVaiChon = B4_MAC_DINH_VAI.filter((v) =>
          mergedRoleSet.has(v.toLowerCase())
        );
        for (const vai of effectiveVaiChon) {
          if (!thongTin.modelTheoBot?.[vai]) {
            thongTin.modelTheoBot = { ...(thongTin.modelTheoBot ?? {}), [vai]: thongTin.model };
          }
        }

        await writeThongTinAtomic(rootDir, thongTin);
        if (!b4AlreadyDone) {
          state.b4_vai_chon = effectiveVaiChon;
          await ghiLoTrinhFile(resolvedBoNaoDir, state);
        }

        const capNhatChiDan = bodyRec.capNhatChiDan === true;
        const themVaiMoi = effectiveVaiChon.filter(
          (v) => !existingBotNames.has(v.trim().toLowerCase())
        );

        const genResult = await sinhFileDoi({
          rootDir,
          thongTin,
          boNaoDir: resolvedBoNaoDir,
          existingBotNames,
          capNhatChiDan,
          ghiBoNao: true,
          vaiChon: effectiveVaiChon
        });

        const dryPlan = await writer.teamApply(genResult.teamFilePath, { dryRun: true });
        const planLines = genResult.doiTenMausBot
          ? [THONG_BAO_DOI_TEN_MAUSBOT, ...dryPlan.plan]
          : [...dryPlan.plan];
        const previewWarnings = [...dryPlan.warnings];
        if (genResult.canhBaoTrungMausBot) {
          previewWarnings.push(CANH_BAO_TRUNG_MAUSBOT);
        }

        const createdAtMs = now().getTime();
        lastB4Preview = {
          kind: "B4",
          createdAtMs,
          teamFilePath: genResult.teamFilePath,
          teamFileSha256: genResult.teamFileSha256,
          boNaoDir: resolvedBoNaoDir,
          soBot: genResult.soBot,
          vaiChon: effectiveVaiChon,
          themVaiMoi,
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
          counts: lastB4Preview.counts,
          warnings: previewWarnings,
          vaiChon: effectiveVaiChon,
          themVaiMoi,
          soBot: genResult.soBot
        });
        return true;
      }

      // 6. POST /api/lo-trinh/b4/cai
      if (pathname === "/api/lo-trinh/b4/cai") {
        if (!lastB4Preview) {
          sendJson(res, 400, {
            ok: false,
            error: "Bạn cần bấm 'Lưu & xem trước' ở Bước 4 trước khi tạo đội."
          });
          return true;
        }
        const currentTime = now();
        if (currentTime.getTime() - lastB4Preview.createdAtMs > PREVIEW_TTL_MS) {
          lastB4Preview = null;
          sendJson(res, 400, {
            ok: false,
            error: "Bản xem trước Bước 4 đã quá 10 phút. Vui lòng xem trước lại."
          });
          return true;
        }
        const clientSha =
          typeof bodyRec.teamFileSha256 === "string" ? bodyRec.teamFileSha256.trim() : "";
        if (!clientSha || clientSha !== lastB4Preview.teamFileSha256) {
          sendJson(res, 400, {
            ok: false,
            error: "Mã bản xem trước Bước 4 không khớp. Vui lòng xem trước lại."
          });
          return true;
        }
        const diskSha = await tinhMaBamBanSinh(lastB4Preview.teamFilePath).catch(() => "");
        if (diskSha !== lastB4Preview.teamFileSha256) {
          lastB4Preview = null;
          sendJson(res, 400, {
            ok: false,
            error: "File đội Bước 4 trên đĩa đã đổi. Vui lòng xem trước lại."
          });
          return true;
        }

        const applyRes = await writer.teamApply(lastB4Preview.teamFilePath, { dryRun: false });
        if (lastB4Preview.vaiChon && lastB4Preview.vaiChon.length > 0) {
          const { state: b4State } = await docHoacTaoLoTrinhFile(lastB4Preview.boNaoDir);
          const unionSet = new Set([
            ...b4State.b4_vai_chon.map((v) => v.trim().toLowerCase()),
            ...lastB4Preview.vaiChon.map((v) => v.trim().toLowerCase())
          ]);
          b4State.b4_vai_chon = B4_MAC_DINH_VAI.filter((v) => unionSet.has(v.toLowerCase()));
          await ghiLoTrinhFile(lastB4Preview.boNaoDir, b4State);
        }
        const ts = formatVietnamTimestamp(currentTime);
        const addedNames = lastB4Preview.themVaiMoi ?? [];
        const isAddingExtraRoles =
          addedNames.length > 0 && addedNames.length + 1 < lastB4Preview.soBot;
        const decisionLine = isAddingExtraRoles
          ? `${ts.label} — Chủ thêm vai ở Bước 4 (${addedNames.join(", ")}): ${lastB4Preview.soBot} bot, 0 lịch`
          : `${ts.label} — Chủ tạo đội (Bước 4): ${lastB4Preview.soBot} bot, 0 lịch`;
        await appendQuyetDinh(lastB4Preview.boNaoDir, decisionLine);

        const eventPayload = {
          gio: ts.label,
          buoc: "B4",
          soBot: lastB4Preview.soBot,
          created: applyRes.created,
          changed: applyRes.changed,
          unchanged: applyRes.unchanged,
          soLichTao: 0,
          soLichBoQua: 0,
          soLichDangBat: 0
        };
        lastB4Preview = null;
        options.eventBus.emit("cai_doi", eventPayload);

        const after = await evaluateNow();
        sendJson(res, 200, {
          ok: true,
          ...eventPayload,
          quyetDinhDaGhi: decisionLine,
          buocB4: after.buoc.B4
        });
        return true;
      }

      // 7. POST /api/lo-trinh/hp6/tao-lich
      if (pathname === "/api/lo-trinh/hp6/tao-lich") {
        const before = await evaluateNow();
        if (!before.buoc["HP6-LICH"].moKhoa) {
          sendJson(res, 400, {
            ok: false,
            error:
              "Bước tạo lịch (Học phần 6) đang khoá — hãy hoàn thành đủ checklist Xong khi của Học phần 3 trước."
          });
          return true;
        }

        const prevSaved = (await readSavedThongTin(rootDir)) ?? {};
        let gioLamViec: GioLamViec;
        let gioSoatDoi: string;
        let gioDocSoQuangCao: string;
        let mucDungQuangCao: string;
        try {
          const rawGio = (
            bodyRec.gioLamViec && typeof bodyRec.gioLamViec === "object"
              ? bodyRec.gioLamViec
              : prevSaved.gioLamViec ?? {}
          ) as Record<string, unknown>;
          gioLamViec = {
            batDau: validateHhmm(rawGio.batDau, "Giờ bắt đầu làm việc", DEFAULT_GIO_LAM_VIEC.batDau),
            ketThuc: validateHhmm(rawGio.ketThuc, "Giờ kết thúc làm việc", DEFAULT_GIO_LAM_VIEC.ketThuc)
          };
          tinhCacMocQuetTasks(gioLamViec);
          gioSoatDoi = validateHhmm(
            bodyRec.gioSoatDoi ?? prevSaved.gioSoatDoi,
            "Giờ soát đội Chủ nhật",
            DEFAULT_GIO_SOAT_DOI
          );
          gioDocSoQuangCao = validateHhmm(
            bodyRec.gioDocSoQuangCao ?? prevSaved.gioDocSoQuangCao,
            "Giờ đọc số Quảng cáo",
            DEFAULT_GIO_DOC_SO_QUANG_CAO
          );
          mucDungQuangCao = validateRealText(
            bodyRec.mucDungQuangCao ?? prevSaved.mucDungQuangCao,
            "Mức tiêu thử tối đa trước khi dừng Quảng cáo",
            "mucDungQuangCao"
          );
        } catch (err) {
          sendJson(res, 400, {
            ok: false,
            error: err instanceof Error ? err.message : "Thông số lịch chạy không hợp lệ."
          });
          return true;
        }

        const lichBatNgay = sanitizeLichBatNgay(bodyRec.lichBatNgay);
        await writeThongTinAtomic(rootDir, {
          ...prevSaved,
          gioLamViec,
          gioSoatDoi,
          gioDocSoQuangCao,
          mucDungQuangCao,
          lichBatNgay
        });

        const lichSpecs = await sinhDanhSachLichEbook({
          rootDir,
          thongTin: {
            gioLamViec,
            gioSoatDoi,
            gioDocSoQuangCao,
            mucDungQuangCao,
            lichBatNgay
          }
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
              const k = b.name.trim().toLowerCase();
              if (!m.has(k)) m.set(k, b.id);
            }
            return m;
          };

          let botIdByName = buildBotMap(await writer.docBotMoi());
          if (neededBotNames.size > 0) {
            for (let attempt = 0; attempt < botRetryAttempts; attempt += 1) {
              const missing = Array.from(neededBotNames).some((n) => !botIdByName.has(n));
              if (!missing) break;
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
          if (err instanceof MausBotHttpError) firstErrorStatus = err.status;
          lichLoi.push(err instanceof Error ? err.message : "Lỗi khi đọc danh sách bot/lịch.");
        }

        const soLichDangBat = lichDaTao.filter((l) => l.enabled).length;
        const ts = formatVietnamTimestamp(now());
        const decisionLine = `${ts.label} — Chủ tạo lịch (Học phần 6): ${lichDaTao.length} lịch mới (${soLichDangBat} đang bật), bỏ qua ${lichBoQua.length} lịch đã có`;
        await appendQuyetDinh(resolvedBoNaoDir, decisionLine);
        const after = await evaluateNow();

        if (lichLoi.length > 0) {
          sendJson(res, firstErrorStatus === 401 ? 401 : 500, {
            ok: false,
            error: `Đã tạo ${lichDaTao.length}/${lichSpecs.length} lịch; bấm Tạo lịch lại để tạo nốt (lịch đã có sẽ được bỏ qua). Chi tiết: ${lichLoi[0]}`,
            lichDaTao,
            lichBoQua,
            lichLoi,
            quyetDinhDaGhi: decisionLine
          });
          return true;
        }

        sendJson(res, 200, {
          ok: true,
          soLichTao: lichDaTao.length,
          soLichBoQua: lichBoQua.length,
          soLichDangBat,
          lichDaTao,
          lichBoQua,
          quyetDinhDaGhi: decisionLine,
          buocHP6: after.buoc["HP6-LICH"]
        });
        return true;
      }

      return false;
    } catch (err) {
      const status = err instanceof MausBotHttpError && err.status === 401 ? 401 : 500;
      sendJson(res, status, {
        ok: false,
        error: err instanceof Error ? err.message : "Lỗi máy chủ khi xử lý Lộ trình."
      });
      return true;
    } finally {
      dangChay = false;
    }
  };
}
