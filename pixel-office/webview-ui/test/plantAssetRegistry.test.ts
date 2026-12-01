import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  GARDEN_ACCENT_GLB_MAP,
  instantiateIndoorPlantGlb,
  instantiateOutdoorTreeGlb,
  mapBotanicalMaterialColor,
  OUTDOOR_TREE_GLB_MAP,
  PLANT_GLB_FILES,
} from '../src/office/diorama/plantAssetRegistry.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLANTS_DIR = path.resolve(__dirname, '../public/assets/models/plants');

describe('plantAssetRegistry', () => {
  it('bundles all 14 CC0 Kenney botanical GLB files offline with valid GLB magic headers', () => {
    expect(PLANT_GLB_FILES.length).toBe(14);
    for (const file of PLANT_GLB_FILES) {
      const fullPath = path.join(PLANTS_DIR, file);
      expect(fs.existsSync(fullPath), `Missing ${file}`).toBe(true);
      const header = fs.readFileSync(fullPath).subarray(0, 4).toString('ascii');
      expect(header).toBe('glTF');
    }
    for (const file of Object.values(OUTDOOR_TREE_GLB_MAP)) {
      expect(PLANT_GLB_FILES).toContain(file);
    }
    for (const file of Object.values(GARDEN_ACCENT_GLB_MAP)) {
      expect(PLANT_GLB_FILES).toContain(file);
    }
  });

  it('remaps raw Kenney botanical material names to warm matte Cozy Soft Clay colors', () => {
    const leaf = mapBotanicalMaterialColor('leafsGreen');
    expect(leaf.isFoliage).toBe(true);
    expect(leaf.roughness).toBeGreaterThanOrEqual(0.85);

    const autumn = mapBotanicalMaterialColor('leafsFall');
    expect(autumn.isFoliage).toBe(true);
    expect(autumn.hex).toBe(0xe6954c);

    const pot = mapBotanicalMaterialColor('wood');
    expect(pot.isFoliage).toBe(false);
    expect(pot.roughness).toBeGreaterThanOrEqual(0.85);
  });

  it('returns null gracefully in headless Node before GLBs load so fallback geometry works', () => {
    const disposables: Array<{ dispose: () => void }> = [];
    expect(instantiateIndoorPlantGlb('large', disposables)).toBeNull();
    expect(instantiateOutdoorTreeGlb('detailed', 1, 0, disposables, [])).toBeNull();
  });
});
