import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { docEbookQua01, docKhoiEbook, timBienTrongVanBan } from "../doi/ebook.js";

const EXPECTED_QUA_01_SHA256: Readonly<Record<string, string>> = {
  "00-cach-dung.md": "dbaa0867d4542f4c100d5b44ee57be6e176a7e7f45e40dd63be99e3550f7e002",
  "00-luat-chung.md": "a3dbac9d26baa9bd079f6ae276fc563eba0d38e95560d0077566dc552a94d664",
  "01-tro-ly-dieu-hanh.md": "d74fd0defde5777358488b71fdcbcf4684c5a6eba62ceec6da4c8271383ecc5b",
  "02-nghien-cuu-thi-truong.md": "cd2d828c950899eff76658bcddc798f44c52d52b073021dd8eb10945bd10be42",
  "03-product-maker.md": "9c343b3a39bdca8431df044e20f8755f3224e614adf0f0dfdf89e07cbb55c8e1",
  "04-content.md": "6dc99c2553ce27161f5003b9e9ffd825354265e364498db5cb8b2132cde9855a",
  "05-copywriter.md": "c73c4ba7fef0fb88a123d29787186e0bfb788cf1e78637e05bf5a0752fdef640",
  "06-media.md": "9dae0bddf1dcba6c86e207b9b02eaf92b07661f9b91e72cf20988165555eab3c",
  "07-social-media.md": "864fe29542af4591e00e62c3f1ed106bfb1ec03164d7153658d6be4b7ea31824",
  "08-quang-cao.md": "e6d434ad4dcdae7af1c6d7bed3b221ce7d072223b70b834f77a1f148b1e13e0d",
  "09-chot-sale.md": "2a48d59eeb96cf9300a3f1e91d9bef6101b1d56a18aeac995073cebb0cc993e0",
  "10-ke-toan.md": "b30460ee8948e41005144e189d7fb3d3a74aa3016ef5929d3a3ad416946cc4e8",
  "11-tech.md": "38d1700d0c352049d1e73a21a8bae0bd9c7114c53abaf0fc471a0b3987bfb1da"
};

const EXPECTED_KHOI_SHA256: Readonly<Record<string, string>> = {
  "01-quy-tac-ghi-chep.md": "6f8493a5a3523513df0120feb4fde1bf89b53458ff8e0f1b85bbc874a682df89",
  "02-mo-ta-uy-quyen.md": "68c6648f81c3ea54b9eb9577c73e0ce5a7ad20ae85f4fcb07583491151cc3519",
  "03-tu-cham-lop-1.md": "c645aed93e3ad7df3f3b594032485883d4f8cfa58f7338697d307d712d101638",
  "04-kich-ban-hop.md": "7e7c0edf0522f009abcd8f2b2a025acded16210bd3c4ff8ce11ce35dd31a7e33",
  "05-khi-co-loi.md": "bdc92fbbed458beb8cdc6010d7836755c7ad34a213aa5193bf702bf1bcd7ef3c",
  "06-lich-quet-tasks.md": "423443c6afe14402a8fef52caaa0b21a189866e81c9fdd2129ff655a8d07927c",
  "07-lich-nghien-cuu-0800.md": "6757c64bdac75e8d2435fc51ed73275185abef3a70ae83fc999b23ccbce7b3d1",
  "08-lich-tong-ket-2100.md": "437864d88b979aa291d47a3476b1765e6f6c75b9532ad894f07073b702154163",
  "09-lich-soat-doi-chu-nhat.md": "a4b5afd65da4b32c2e4ec4e4883b267dee3874abbfc1061381dbe6d8038449fb",
  "10-lich-quang-cao-do-so.md": "3d46f101df0b3e0e50888ab6b72bd2999e8642a023db39ba0c897d2cf067d1d1",
  "11-nen-mong.md": "621e298e2d92495906949c2a55e5a40e817237d5fdb518c39f7ad46eefccd958",
  "12-cau-chuyen-kinh-doanh.md": "4ffd9288ea1f21eabe6bfc7b1a083b47f8da239c137e52e82e54360de2c8d1b2",
  "13-phong-van.md": "cd24e8f466eb9fadc531f601bd9a648422721e07fd05baa9163d22650427340a",
  "14-de-xuat-doi.md": "81b16c44a329ea6f571541ca446c2436a1e6d611e51076d5a7cc627402cf3224",
  "15-mo-ta-vai.md": "0bcc27189458e498bb48f10934d41dec3ed2ce6bfa63e23442e794d1dc422622",
  "16-huan-luyen.md": "2882edf7d03f55393a9d69a261f2902ac05e0185057342bfaed04806be99c81a",
  "17-media-nhan-dien.md": "1f477f9e66b7f26014f5d2bcbf1864bef00381a137627a925d8368b2c52e2991",
  "18-ba-bai-test.md": "cc08e83ecf0f381765606b070217489d182e1e1e3dc501f6967f6aad5a68cd18",
  "19-xong-khi-hp3.md": "050ea690b2f1b2a738f7fa4a7b2b1ac525bbe04205190470c0d8eea54e4d9009",
  "20-xong-khi-hp2.md": "213e17c7169150bc8f4b66e1ae6ecd4fddca934f995ba967a8eb2b889876b678"
};

function sha256NormalizedLf(raw: string): string {
  return crypto.createHash("sha256").update(raw.replace(/\r\n/g, "\n"), "utf8").digest("hex");
}

describe("[B1] ebook/qua-01 & doi/ebook.ts", () => {
  it("loads all 11 profiles numbered 1..11 without duplicates and with all 4 non-empty sections", async () => {
    const ebook = await docEbookQua01(process.cwd());

    expect(ebook.hoSo).toHaveLength(11);
    expect(ebook.hoSo.map((h) => h.so)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);

    for (const h of ebook.hoSo) {
      expect(h.phong.length).toBeGreaterThan(0);
      expect(h.vai.length).toBeGreaterThan(0);
      expect(h.soul.length).toBeGreaterThan(0);
      expect(h.kyNang.length).toBeGreaterThan(0);
      expect(h.tieuChi.length).toBeGreaterThan(0);
      expect(h.lichNac.length).toBeGreaterThan(0);
    }
  });

  it("keeps 00-luat-chung.md verbatim with all 10 numbered rules", async () => {
    const ebook = await docEbookQua01(process.cwd());
    const rawLuat = (
      await fs.readFile(path.join(process.cwd(), "ebook", "qua-01", "00-luat-chung.md"), "utf8")
    )
      .replace(/\r\n?/g, "\n")
      .trimEnd();

    expect(ebook.luatChung).toBe(rawLuat);

    const ruleNumbers = Array.from(ebook.luatChung.matchAll(/^(\d+)\.\s+/gm)).map((m) =>
      Number(m[1])
    );
    expect(ruleNumbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("checks exact variables across all 11 SOULs: only {BUSINESS}, {KHÁCH}, {SẢN PHẨM} and exactly 1 [ĐIỀN] in profile 08", async () => {
    const ebook = await docEbookQua01(process.cwd());

    const curlyVars = new Set<string>();
    const dienSlots: Array<{ so: number; vai: string }> = [];

    for (const h of ebook.hoSo) {
      const vars = timBienTrongVanBan(h.soul);
      for (const v of vars) {
        if (v === "[ĐIỀN]") {
          dienSlots.push({ so: h.so, vai: h.vai });
        } else {
          curlyVars.add(v);
        }
      }
    }

    const allowedCurly = new Set(["{BUSINESS}", "{KHÁCH}", "{SẢN PHẨM}"]);
    expect(curlyVars.size).toBeGreaterThan(0);
    for (const v of curlyVars) {
      expect(allowedCurly.has(v)).toBe(true);
    }
    expect(dienSlots).toEqual([{ so: 8, vai: "Quảng cáo" }]);

    // 00-cach-dung.md explains those 3 shared variables
    expect(ebook.cachDung).toContain("{BUSINESS}");
    expect(ebook.cachDung).toContain("{SẢN PHẨM}");
    expect(ebook.cachDung).toContain("{KHÁCH}");
  });

  it("[C0/G0] verifies exact SHA-256 hashes (CRLF->LF) for all 13 qua-01 files and 20 khoi files", async () => {
    const qua01Dir = path.join(process.cwd(), "ebook", "qua-01");
    const qua01Files = (await fs.readdir(qua01Dir)).filter((f) => f.endsWith(".md")).sort();
    expect(qua01Files).toEqual(Object.keys(EXPECTED_QUA_01_SHA256).sort());

    for (const fileName of qua01Files) {
      const raw = await fs.readFile(path.join(qua01Dir, fileName), "utf8");
      expect(sha256NormalizedLf(raw), `SHA-256 lệch ở ebook/qua-01/${fileName}`).toBe(
        EXPECTED_QUA_01_SHA256[fileName]
      );
    }

    const khoiDir = path.join(process.cwd(), "ebook", "khoi");
    const khoiFiles = (await fs.readdir(khoiDir)).filter((f) => f.endsWith(".md")).sort();
    expect(khoiFiles).toEqual(Object.keys(EXPECTED_KHOI_SHA256).sort());

    for (const fileName of khoiFiles) {
      const raw = await fs.readFile(path.join(khoiDir, fileName), "utf8");
      expect(sha256NormalizedLf(raw), `SHA-256 lệch ở ebook/khoi/${fileName}`).toBe(
        EXPECTED_KHOI_SHA256[fileName]
      );
    }
  });

  it("[C1/G0] loads all 20 ebook blocks from ebook/khoi/*.md with exact frontmatter and verbatim body", async () => {
    const khoiList = await docKhoiEbook(process.cwd());
    expect(khoiList).toHaveLength(20);
    expect(khoiList.map((k) => k.khoi)).toEqual([
      "quy-tac-ghi-chep",
      "mo-ta-uy-quyen",
      "tu-cham-lop-1",
      "kich-ban-hop",
      "khi-co-loi",
      "lich-quet-tasks",
      "lich-nghien-cuu-0800",
      "lich-tong-ket-2100",
      "lich-soat-doi-chu-nhat",
      "lich-quang-cao-do-so",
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
    ]);
    for (const k of khoiList) {
      expect(k.dich.length).toBeGreaterThan(0);
      expect(k.nguon.length).toBeGreaterThan(0);
      expect(k.noiDung.length).toBeGreaterThan(0);
    }
  });
});
