import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("K1 smoke check", () => {
  it("keeps the two 3D office modules under office3d/ui/", () => {
    const root = process.cwd();
    expect(fs.existsSync(path.join(root, "office3d", "ui", "scene-architecture.js"))).toBe(true);
    expect(fs.existsSync(path.join(root, "office3d", "ui", "robots-and-motion.js"))).toBe(true);
  });
});
