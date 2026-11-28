import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { docEbookQua01, timBienTrongVanBan } from "../doi/ebook.js";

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
});
