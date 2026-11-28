import { describe, expect, it } from "vitest";
import { docKhoiEbook, timBienTrongVanBan } from "../doi/ebook.js";
import {
  EBOOK_LICH_KHOI_IDS,
  LICH_CHO_CHU_VIET,
  sinhDanhSachLichEbook,
  taoBodyTaoLich,
  tinhCacMocQuetTasks
} from "../doi/lich.js";

describe("[C2] doi/lich.ts", () => {
  it("generates exactly the 5 ebook routines with verbatim prompts and enabled=false by default", async () => {
    const khoiList = await docKhoiEbook(process.cwd());
    const khoiMap = new Map(khoiList.map((k) => [k.khoi, k]));

    const specs = await sinhDanhSachLichEbook({
      rootDir: process.cwd(),
      thongTin: {
        mucDungQuangCao: "1.200.000đ",
        gioLamViec: { batDau: "08:00", ketThuc: "20:00" },
        gioSoatDoi: "20:00",
        gioDocSoQuangCao: "09:00"
      }
    });

    expect(specs).toHaveLength(5);
    expect(specs.map((s) => s.khoi)).toEqual([...EBOOK_LICH_KHOI_IDS]);
    expect(specs.every((s) => s.enabled === false)).toBe(true);

    const byKhoi = new Map(specs.map((s) => [s.khoi, s]));

    expect(byKhoi.get("lich-quet-tasks")).toMatchObject({
      name: "VanPhongAI · Quét bảng Tasks mỗi 3 giờ",
      botVai: "Trợ lý điều hành",
      prompt: khoiMap.get("lich-quet-tasks")!.noiDung,
      schedule: {
        type: "cron",
        expression: "0 8,11,14,17,20 * * *",
        timeZone: "Asia/Ho_Chi_Minh"
      }
    });

    expect(byKhoi.get("lich-nghien-cuu-0800")).toMatchObject({
      name: "VanPhongAI · Nghiên cứu 3 nỗi đau có link",
      botVai: "Nghiên cứu thị trường",
      prompt: khoiMap.get("lich-nghien-cuu-0800")!.noiDung,
      schedule: {
        type: "daily",
        time: "08:00",
        weekdays: [0, 1, 2, 3, 4, 5, 6]
      }
    });

    expect(byKhoi.get("lich-tong-ket-2100")).toMatchObject({
      name: "VanPhongAI · Tổng kết 21:00",
      botVai: "Trợ lý điều hành",
      prompt: khoiMap.get("lich-tong-ket-2100")!.noiDung,
      schedule: {
        type: "daily",
        time: "21:00",
        weekdays: [0, 1, 2, 3, 4, 5, 6]
      }
    });

    expect(byKhoi.get("lich-soat-doi-chu-nhat")).toMatchObject({
      name: "VanPhongAI · Soát đội Chủ nhật",
      botVai: "Trợ lý điều hành",
      prompt: khoiMap.get("lich-soat-doi-chu-nhat")!.noiDung,
      schedule: {
        type: "daily",
        time: "20:00",
        weekdays: [0]
      }
    });

    const adsSpec = byKhoi.get("lich-quang-cao-do-so")!;
    expect(adsSpec.name).toBe("VanPhongAI · Đọc số video 24–48 giờ");
    expect(adsSpec.botVai).toBe("Quảng cáo");
    expect(adsSpec.schedule).toEqual({
      type: "daily",
      time: "09:00",
      weekdays: [0, 1, 2, 3, 4, 5, 6]
    });
    expect(timBienTrongVanBan(adsSpec.prompt)).toEqual([]);
    expect(adsSpec.prompt).toBe(khoiMap.get("lich-quang-cao-do-so")!.noiDung.replaceAll("[ĐIỀN]", "1.200.000đ"));

    const body = taoBodyTaoLich(adsSpec, "bot-ads-1");
    expect(body).toEqual({
      name: adsSpec.name,
      prompt: adsSpec.prompt,
      target: "bot",
      botId: "bot-ads-1",
      runOn: "maus",
      enabled: false,
      schedule: adsSpec.schedule
    });
  });

  it("computes exact 3-hour work slots and enables only checked routines", async () => {
    expect(tinhCacMocQuetTasks({ batDau: "08:00", ketThuc: "20:00" })).toEqual([
      "08:00",
      "11:00",
      "14:00",
      "17:00",
      "20:00"
    ]);
    expect(tinhCacMocQuetTasks({ batDau: "08:30", ketThuc: "18:00" })).toEqual([
      "08:30",
      "11:30",
      "14:30",
      "17:30"
    ]);

    const specs = await sinhDanhSachLichEbook({
      rootDir: process.cwd(),
      thongTin: {
        mucDungQuangCao: "500.000đ",
        gioLamViec: { batDau: "08:30", ketThuc: "18:00" },
        gioSoatDoi: "19:30",
        gioDocSoQuangCao: "10:15",
        lichBatNgay: { "lich-tong-ket-2100": true }
      }
    });

    expect(specs.find((s) => s.khoi === "lich-quet-tasks")?.schedule).toEqual({
      type: "cron",
      expression: "30 8,11,14,17 * * *",
      timeZone: "Asia/Ho_Chi_Minh"
    });
    expect(specs.filter((s) => s.enabled).map((s) => s.khoi)).toEqual(["lich-tong-ket-2100"]);
    expect(LICH_CHO_CHU_VIET).toHaveLength(5);
    expect(LICH_CHO_CHU_VIET.every((x) => x.trangThai === "chờ Chủ viết nội dung")).toBe(true);
  });
});
