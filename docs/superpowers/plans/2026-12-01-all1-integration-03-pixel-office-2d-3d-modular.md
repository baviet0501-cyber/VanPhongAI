# All1 Integration — Plan 3: 2D/3D Living Office 16+ Modular Characters, Visual Models, Dynamic Seating & Onboarding Drawer

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade `pixel-office` (`server/` + `webview-ui/` + `core/`) so the 2D Pixel and 3D Cozy Diorama living office dynamically renders whichever roles are active (`6..16+` modular roles from `GET /api/v4/roster`, falling back cleanly to `NINE_ELITE_VN_STAFF_SEEDS` when standalone), gives every role a distinct 2D wardrobe profile, distinct Voxel 3D skin, distinct 3D Cozy Soft Clay GLB + outfit tint + bone-mounted role accessory, and distinct 96×96 3D mugshot portrait (eliminating `% 9` collisions), and exposes 10-step onboarding progress, per-skill trust levels, and model routing stats in `VnOfficeDrawer.tsx`.

**Architecture:** `office_roster` (Plan 1) serves `visual_profile` per active role at `GET /api/v4/roster`. `vnOfficeBridge.ts` seeds and live-syncs (`POST /api/internal/roster-sync`) active staff with their `roleSlug` and `visualProfile`. Frontend registries (`defaultCharacterProfiles.ts`, `characterAssetRegistry.ts`, `cozyClayMaterials.ts`, `characterModularSockets.ts`, `characterPortraitBaker.ts`) resolve visuals by `roleSlug` / `visualProfile` with deterministic overflow styling for custom roles #17+.

**Tech Stack:** TypeScript, React, Three.js r187, Fastify, Vitest, Playwright Chromium WebGL2, CC0 Kenney Mini Characters 2.0 `.glb`.

**Spec:** `docs/superpowers/specs/2026-12-01-all1-modular-integration-design.md` (§5.2.A, §5.2.B, §5.4 UI Drawer)

## Global Constraints

- All 1,508+ existing `pixel-office` Vitest & contract tests plus `tests/test_08_playwright_2d_3d_living_office_e2e.py` must remain PASS.
- Keep `seat-staff-01..09` at exact existing coordinates in `default-layout-2.json` (`layoutRevision: 3`) while adding `seat-module-10..16` with zero furniture overlap, full pathfinding reachability, and Greedy Voxel Meshing remaining `< 5ms` median.
- Every active role (including #10..#16 and custom #17+) must have a non-colliding 2D avatar, Voxel 3D skin, 3D GLB + outfit tint, bone accessory, and 3D mugshot portrait key (never `% 9`).
- Standalone `pixel-office` boot (when Python Core `:8080` is unreachable) must gracefully fall back to `NINE_ELITE_VN_STAFF_SEEDS`.
- All 3D character `.glb` assets added must be CC0 1.0 (Kenney Mini Characters 2.0) bundled offline in `public/assets/models/characters/`.

## Review Focus

- **Two agents never share a seat when enabling >16 custom roles:** If a workspace activates a 17th role beyond the 16 pre-placed desks, seat allocation must assign an overflow workstation or report clear capacity without stacking two avatars on one tile — pinned by `test_overflow_role_17_gets_distinct_visual_profile_and_no_seat_collision` in Task 2.
- **GLB outfit tinting must preserve skin/face tones and Cozy Soft Clay matte roughness:** Applying `outfitTintHex` in `stylizeLoadedGlbToSoftClay()` must tint clothing/accent materials gently without turning faces neon or breaking WebGL stencil ref `2` — pinned by `stylizeLoadedGlbToSoftClay applies soft outfit tint without breaking matte clay roughness` in Task 4.
- **Portrait cache invalidation on company hot-swap / roster sync:** Switching from Company A to Company B (`POST /api/internal/roster-sync`) must update active seats and resolve each role's `role-${roleSlug}` portrait key without serving stale Company A avatars — pinned by `roster-sync replaces active agents cleanly on company switch` in Task 2.
- **WebGL error budget on 16 simultaneous rigged 3D characters:** Rendering all 16 roles active in 3D Cozy Diorama mode must produce `0` WebGL errors and stay within draw-call / memory limits — pinned by Task 5 Playwright 16-role check.
- **Legacy numeric `agentId` callers keep working:** Existing Vitest tests calling `selectGlbFileForAgent(1..9, false)` and `getPortraitCacheKey(1..9)` without a `roleSlug` must return identical results to v4.1 — pinned in Task 4 & Task 5.

---

### Task 1: Expand 2D/3D Floor Layout to 16 Workstations (`default-layout-2.json` Rev 3)

**Files:**
- Modify: `pixel-office/webview-ui/public/assets/default-layout-2.json`
- Test: `pixel-office/webview-ui/test/layoutSerializer.test.ts` (or create `pixel-office/webview-ui/test/modularLayout16Seats.test.ts`)

**Interfaces:**
- Consumes: Existing `seat-staff-01..09` layout format (`cols`, `rows`, `tiles`, `furniture`, `areas`, `areaTiles`)
- Produces: 16 valid, reachable workstation seats (`seat-staff-01..09` preserved + `seat-module-10..16` placed in matching department areas, `layoutRevision: 3`)

- [ ] **Step 1: Write failing Vitest geometry test validating all 16 seats exist, have zero overlapping furniture footprints, and have walkable adjacent tiles**

```ts
it('contains all 9 core seats and 7 modular seats with zero overlap and full reachability', () => {
  const seatIds = layout.furniture.filter((f) => f.uid.startsWith('seat-')).map((f) => f.uid);
  for (let i = 1; i <= 9; i++) expect(seatIds).toContain(`seat-staff-0${i}`);
  for (let i = 10; i <= 16; i++) expect(seatIds).toContain(`seat-module-${i}`);
  expect(findOverlappingFurniture(layout)).toEqual([]);
  expect(findUnreachableSeats(layout)).toEqual([]);
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `npm --prefix pixel-office test -- modularLayout16Seats`
Expected: FAIL (`seat-module-10..16` missing)

- [ ] **Step 3: Add 7 modular workstations (`seat-module-10..16` + desks + PCs) in `default-layout-2.json` (`layoutRevision: 3`)**

Expand grid cleanly (keeping `seat-staff-01..09` coordinates intact) and place `seat-module-10..16` in their matching department zones (`Chiến lược & Nội dung`, `Quảng cáo & Số liệu`, `Kỹ thuật`, `Hình ảnh & Video`). Verify `benchmarks/bench_voxel_meshing.py` still runs `< 5ms`.

- [ ] **Step 4: Run Vitest layout & voxel tests**

Run: `npm --prefix pixel-office test -- modularLayout16Seats voxelMesherAndChoreo`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add pixel-office/webview-ui/public/assets/default-layout-2.json pixel-office/webview-ui/test/modularLayout16Seats.test.ts
git commit -m "feat(office-layout): add 7 modular workstations (seat-module-10..16) to 2D/3D layout"
```

---

### Task 2: Dynamic Active Roster Sync & Visual Profile Plumbing (`pixel-office/server`)

**Files:**
- Modify: `pixel-office/server/src/agentState.ts` (add optional `roleSlug?: string` and `visualProfile?: AgentVisualProfile`)
- Modify: `pixel-office/server/src/vnOfficeBridge.ts:21-257`
- Modify: `pixel-office/server/src/cli.ts:335-345`
- Test: `pixel-office/server/__tests__/vnOfficeBridgeRosterSync.test.ts`

**Interfaces:**
- Consumes: `GET /api/v4/roster` from Python Core (`:8080`, Plan 1 Task 7)
- Produces:
  - `AgentVisualProfile` type `{ avatar2dId: number; glbFile: string; outfitTintHex?: number | null; accessoryPreset: string; accentColor: string; seatUid: string }`
  - `syncActiveRosterFromPython(store: AgentStateStore, workspaceRoot: string, pythonBaseUrl: string): Promise<number>` (falls back to `seedNineEliteStaffIfEmpty` if Python Core is unreachable)
  - Loopback-only `POST /api/internal/roster-sync` broadcasting updated `agentCreated` / `agentClosed` + `vnRosterSynced` events to WebSocket clients when roles are enabled/disabled or companies are swapped

- [ ] **Step 1: Write failing server tests for dynamic 6-role boot, 16-role roster sync, company hot-swap replacement, #17 overflow handling, and offline standalone fallback**

```ts
it('roster-sync replaces active agents cleanly on company switch and normalizes snake_case visual_profile', async () => {
  const res1 = await app.inject({ method: 'POST', url: '/api/internal/roster-sync', payload: { roster: SIX_CORE_PY_PAYLOAD } });
  expect(res1.statusCode).toBe(200);
  expect(store.size).toBe(6);
  const res2 = await app.inject({ method: 'POST', url: '/api/internal/roster-sync', payload: { roster: [...SIX_CORE_PY_PAYLOAD, WEB_SEO_PY_PAYLOAD] } });
  expect(res2.statusCode).toBe(200);
  expect(store.size).toBe(7);
  const webSeo = [...store.values()].find((a) => a.roleSlug === 'web-seo');
  expect(webSeo?.visualProfile?.seatUid).toBe('seat-module-15');
});

it('test_overflow_role_17_gets_distinct_visual_profile_and_no_seat_collision', async () => {
  const res = await app.inject({ method: 'POST', url: '/api/internal/roster-sync', payload: { roster: SEVENTEEN_ROLES_PY_PAYLOAD } });
  expect(res.statusCode).toBe(200);
  const seats = [...store.values()].map((a) => a.seatId).filter(Boolean);
  expect(new Set(seats).size).toBe(seats.length);
});

it('falls back to NINE_ELITE_VN_STAFF_SEEDS when Python Core is unavailable', async () => {
  const count = await syncActiveRosterFromPython(store, tmpDir, 'http://127.0.0.1:59998');
  expect(count).toBe(9);
});
```

- [ ] **Step 2: Run server test to verify failure**

Run: `npm --prefix pixel-office test -- vnOfficeBridgeRosterSync`
Expected: FAIL

- [ ] **Step 3: Implement `AgentVisualProfile`, `syncActiveRosterFromPython()`, and `POST /api/internal/roster-sync` in `vnOfficeBridge.ts` + `agentState.ts`**

Ensure `POST /api/internal/roster-sync` enforces loopback-only (`isLoopbackHost`), maps Python snake_case `visual_profile` (`avatar_2d_id`, `glb_file`, `outfit_tint_hex`, `accessory_preset`, `accent_color`, `seat_uid`) cleanly to `AgentVisualProfile` camelCase, cleanly evicts inactive seeded staff without killing live PTY terminals, and guards against duplicate `seatUid` assignment.

- [ ] **Step 4: Run server tests**

Run: `npm --prefix pixel-office test -- vnOfficeBridgeRosterSync`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add pixel-office/server/src/agentState.ts pixel-office/server/src/vnOfficeBridge.ts pixel-office/server/src/cli.ts pixel-office/server/__tests__/vnOfficeBridgeRosterSync.test.ts
git commit -m "feat(pixel-server): sync active modular roster and visual_profile dynamically from Python Core"
```

---

### Task 3: 16 Distinct 2D Wardrobe Profiles & Automatic Voxel 3D Skins

**Files:**
- Modify: `pixel-office/core/src/defaultCharacterProfiles.ts:1-110`
- Modify: `pixel-office/webview-ui/src/office/engine/officeState.ts` (accept `avatar2dId` / `roleSlug` from `visualProfile`)
- Test: `pixel-office/webview-ui/test/modular2DProfiles.test.ts`

**Interfaces:**
- Consumes: `AgentVisualProfile.avatar2dId` (Task 2)
- Produces:
  - `MODULAR_16_CHARACTER_PROFILES: readonly CharacterProfile[]` (16 distinct 2D wardrobe combinations preserving indices `0..5` verbatim so existing tests remain untouched)
  - `resolve2DProfileForRole(roleSlug: string | undefined, avatar2dId: number): CharacterProfile` (deterministic HSL clothing variation for #17+ custom roles)

- [ ] **Step 1: Write failing test verifying 16 visually distinct 2D wardrobe profiles (unique `(hair, top/full, colors)` tuples) + deterministic #17+ generator**

```ts
it('provides 16 distinct 2D character profiles while preserving original 6 cast indices', () => {
  expect(MODULAR_16_CHARACTER_PROFILES).toHaveLength(16);
  const signatures = new Set(MODULAR_16_CHARACTER_PROFILES.map((p) => JSON.stringify([p.body, p.hair, p.top ?? p.full, p.colors])));
  expect(signatures.size).toBe(16);
  const custom17 = resolve2DProfileForRole('livestream-host', 17);
  expect(custom17.name).toBeTruthy();
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `npm --prefix pixel-office test -- modular2DProfiles`
Expected: FAIL

- [ ] **Step 3: Implement `MODULAR_16_CHARACTER_PROFILES` and `resolve2DProfileForRole()`**

Keep original 6 `CAST` entries identical at indices `0..5`; author 10 new role-matched profiles at indices `6..15` using valid wardrobe part IDs from the wardrobe manifest so both 2D Pixel sprites and `GazPrash QUAD Voxel 3D` auto-extrude 16 distinct avatars.

- [ ] **Step 4: Run tests**

Run: `npm --prefix pixel-office test -- modular2DProfiles characterSheet`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add pixel-office/core/src/defaultCharacterProfiles.ts pixel-office/webview-ui/src/office/engine/officeState.ts pixel-office/webview-ui/test/modular2DProfiles.test.ts
git commit -m "feat(2d-sprites): expand 2D wardrobe cast to 16 distinct role profiles plus custom role generator"
```

---

### Task 4: 3D Rigged GLB Expansion, Cozy Soft Clay Outfit Tinting & 16 Bone Accessories

**Files:**
- Add (CC0 1.0 Kenney Mini Characters 2.0): `pixel-office/webview-ui/public/assets/models/characters/character-female-a.glb`, `character-male-b.glb`, `character-male-c.glb` (plus verify `LICENSE-CC0-Kenney.txt`)
- Modify: `pixel-office/webview-ui/src/office/diorama/cozyClayMaterials.ts:5-115` (add optional `outfitTintHex?: number` blended gently onto torso/outfit materials without distorting matte clay roughness or stencilRef `2`)
- Modify: `pixel-office/webview-ui/src/office/diorama/characterAssetRegistry.ts:13-170` (add `ROLE_SLUG_TO_VISUAL_3D` map for all 16 canonical roles + deterministic #17+ fallback while keeping numeric `selectGlbFileForAgent(agentId, isSubagent)` backward compatible)
- Modify: `pixel-office/webview-ui/src/office/diorama/characterModularSockets.ts:16-213` (add `attachRoleAccessoriesByPreset(preset: string, headBone, torsoBone, kit, accentHex?)` covering all 16 role presets + generic department-colored fallback for #17+, keeping `attachRoleAccessoriesToBones(roleIdx, ...)` backward compatible)
- Modify: `pixel-office/webview-ui/src/office/diorama/dioramaCharacters.ts` (pass `roleSlug` & `visualProfile` into GLB instantiation and bone sockets)
- Test: `pixel-office/webview-ui/test/modular3DCharacters.test.ts`

**Interfaces:**
- Consumes: `AgentVisualProfile` (Task 2)
- Produces:
  - `select3DVisualForRole(roleSlug: string | undefined, agentId: number, isSubagent: boolean, visualProfile?: AgentVisualProfile): { glbFile: string; outfitTintHex?: number; accessoryPreset: string; accentColor: number }`
  - `attachRoleAccessoriesByPreset(preset: string, headBone: THREE.Object3D | null, torsoBone: THREE.Object3D | null, kit: CozyClayMaterialKit, accentHex?: number): RoleSocketAttachmentHandle`

- [ ] **Step 1: Write failing tests verifying all 16 canonical slugs resolve to distinct `(glbFile, outfitTintHex, accessoryPreset)` visual tuples, legacy `1..9` calls stay unchanged, and `stylizeLoadedGlbToSoftClay` applies gentle tint with `roughness >= 0.85` & `stencilRef === 2`**

```ts
it('gives every one of 16 canonical roles a distinct 3D visual tuple and accessory preset', () => {
  const keys = SIXTEEN_SLUGS.map((s, i) => JSON.stringify(select3DVisualForRole(s, i + 1, false)));
  expect(new Set(keys).size).toBe(16);
});

it('attaches valid bone accessories for all 16 presets plus unknown #17 fallback', () => {
  for (const preset of [...SIXTEEN_ACCESSORY_PRESETS, 'custom-role-17']) {
    const handle = attachRoleAccessoriesByPreset(preset, headBone, torsoBone, kit, 0x38bdf8);
    expect(headBone.children.length + torsoBone.children.length).toBeGreaterThan(0);
    handle.dispose();
  }
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `npm --prefix pixel-office test -- modular3DCharacters`
Expected: FAIL

- [ ] **Step 3: Bundle additional CC0 Kenney GLBs and implement role-slug 3D visual registry, outfit tinting, and 16 bone accessory presets**

Ensure `preloadAllOfficeCharacterGlbs()` preloads all bundled `.glb` files once; keep `outfitTintHex` subtle (`lerp` factor `0.28` on clay material) so skin/face texture remains warm and natural.

- [ ] **Step 4: Run Vitest 3D character tests**

Run: `npm --prefix pixel-office test -- modular3DCharacters cozyClayAndFace`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add pixel-office/webview-ui/public/assets/models/characters/ pixel-office/webview-ui/src/office/diorama/ pixel-office/webview-ui/test/modular3DCharacters.test.ts
git commit -m "feat(3d-characters): add 16+ role GLB registry, soft-clay outfit tinting, and modular bone accessories"
```

---

### Task 5: Role-Slug 3D Portraits (`Character3DMugShot`) & Onboarding / Model-Router Drawer UI

**Files:**
- Modify: `pixel-office/webview-ui/src/office/diorama/characterPortraitBaker.ts:16-140` (key portraits by `role-${roleSlug}` when `roleSlug` is provided, falling back to `role-${roleIdx}` for legacy numeric callers)
- Modify: `pixel-office/webview-ui/src/components/Character3DMugShot.tsx` (accept optional `roleSlug` & `visualProfile`)
- Modify: `pixel-office/webview-ui/src/vn/VnOfficeDrawer.tsx:1-770` (add 10-step onboarding progress tracker, per-skill `Lv.1–5` list, `complete-ops` live URL submission button for `awaiting_ops` tasks, and Model Routing `Opus/Sonnet/Haiku` table in Finance/ROI tab)
- Test: `pixel-office/webview-ui/test/characterPortraitBaker.test.ts` + `tests/test_08_playwright_2d_3d_living_office_e2e.py`

**Interfaces:**
- Consumes: `select3DVisualForRole()` (Task 4), FastAPI routes `GET /api/v4/roster`, `GET /api/v4/onboarding`, `GET /api/v4/model-eval`, `POST /api/v4/tasks/{code}/complete-ops` (Plan 1 Task 7)
- Produces: Distinct 96×96 baked 3D portraits per `roleSlug` + live owner onboarding/approval controls in `VnOfficeDrawer.tsx`

- [ ] **Step 1: Write failing portrait key tests for roles `10..16` and custom `#17` (verifying zero collision with `1..9`)**

```ts
it('assigns unique portrait cache keys by roleSlug for modular roles 10..16 without colliding with 1..9', () => {
  expect(getPortraitCacheKey(10, false, 'leader')).toBe('role-leader');
  expect(getPortraitCacheKey(1, false, 'ceo')).toBe('role-ceo');
  expect(getPortraitCacheKey(15, false, 'web-seo')).toBe('role-web-seo');
  expect(getPortraitCacheKey(1, false)).toBe('role-1'); // legacy backward compat
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `npm --prefix pixel-office test -- characterPortraitBaker`
Expected: FAIL

- [ ] **Step 3: Update `characterPortraitBaker.ts`, `Character3DMugShot.tsx`, and `VnOfficeDrawer.tsx`**

Wire `VnOfficeDrawer.tsx` to display active modular roster, 10-step onboarding progress bar, `awaiting_ops` live-URL confirmation form, and weekly model-routing recommendations without breaking existing 4-station E2E selectors in `test_08`.

- [ ] **Step 4: Build `pixel-office` and run ALL TypeScript tests + Playwright 2D/3D E2E**

Run: `npm --prefix pixel-office run build && npm --prefix pixel-office test && pytest tests/test_08_playwright_2d_3d_living_office_e2e.py -v`
Expected: Build clean, `1,508+` TS tests PASS, Playwright 2D/3D E2E PASS with `0` WebGL errors.

- [ ] **Step 5: Commit**

```bash
git add pixel-office/ tests/test_08_playwright_2d_3d_living_office_e2e.py
git commit -m "feat(pixel-ui): add roleSlug 3D portrait baking and 10-step onboarding/model-routing drawer"
```
