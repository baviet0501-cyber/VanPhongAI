# Web Wiki Lifecycle & Claude Desktop Fixed-Chat Approval Bridge Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable business owners on Windows VPS to manage, draft (via fixed per-role Claude Desktop chats over `channel_outbox`), edit, and approve all 13 canonical `wiki/*.md` handbook pages 100% from the Web Portal without false `CHỜ DUYỆT` badges or unrouted drafts.

**Architecture:** Python Core (`wiki_sync.py` + `server.py`) computes a 4-state `content_state` by diffing normalized `wiki/*.md` content against canonical `templates/wiki/*.md`, blocks approving blank templates, pre-seeds initial drafts from non-empty onboarding survey answers, and dispatches draft/revision tickets via `channel_outbox` (`notifications/claude/channel`) to `＠[CEO]` -> fixed employee chats in `ops/so-phien.md`. Portal v2 (`KnowledgeBackupPage.tsx`, `ApprovalsPage.tsx`, `PortalV2App.tsx`) renders accurate 4-state badges, context-aware actions, inline Web editing, and surfaces real `pending_review` wiki pages directly inside the Approvals Center.

**Tech Stack:** Python 3.12, FastAPI, SQLite WAL (`office_brain.db` + `channel_outbox`), React 19, TypeScript 5.9, Tailwind CSS v4, Vitest, Pytest.

**Spec:** `docs/superpowers/specs/2026-12-04-web-wiki-lifecycle-and-approvals-design.md`

## Global Constraints

- Preserve all 13 canonical filenames in `CANONICAL_WIKI_PAGES` (`wiki_sync.py`) for 100% compatibility with existing 40 core + 45 module skills.
- Every Markdown file written to disk must be UTF-8 without BOM, LF (`\n`) line endings, and Unicode NFC normalized.
- Unmodified template pages or pages containing only headings/metadata/`chưa có dữ liệu` must report `has_substantive_content: False` and must NEVER appear as `pending_review` (`Chờ duyệt`) or be promotable to `VERIFIED`.
- When `owner_role` is an inactive module role (`san-pham-dao-tao`, `sale-cskh`), route initial handbook drafting to `ceo` per Step 4a/4f of `dua-doi-vao-viec/SKILL.md`.
- Never place `.env` or secrets inside any company workspace directory.

## Review Focus

1. **Double-clicking "Giao AI soạn trang này" (or batch Step 4 button):** Must reuse/return the existing open `office_tasks` ticket for `wiki/<page_name>` instead of creating duplicate tickets and spamming `channel_outbox`.
2. **All-blank onboarding survey submission (`brand_name=""`, all fields empty) with `approve_wiki=True`:** Must NOT crash with `400` during onboarding; if `ho-so-doanh-nghiep.md` has no substantive fields filled, keep `ho-so-doanh-nghiep.md` in `CHƯA DUYỆT` (`wiki_approved: False`) instead of stamping `VERIFIED` on an empty profile.
3. **Editing an already `ĐÃ DUYỆT` (`VERIFIED`) wiki page via `PUT /api/v4/wiki/page` with `approve_immediately=False`:** Must immediately demote both the file status to `CHƯA DUYỆT` and the SQLite `subject_key="wiki:<stem>"` record to `HYPOTHESIS` (refreshing `CURRENT_RULES.md` if `ho-so-doanh-nghiep.md` or `san-pham.md`) so stale verified claims do not persist.
4. **Re-running onboarding survey after an employee already drafted `khach-hang.md`:** `preseed_wiki_drafts_from_survey` must skip any target page where `has_substantive_wiki_content` is already `True` or status is `ĐÃ DUYỆT`, never clobbering existing work.
5. **SePay webhook path mismatch (`/api/v4/sepay/webhook` vs `/api/v4/webhooks/sepay`):** Both FastAPI (`server.py`) and Fastify reverse proxy (`vnOfficeBridge.ts`) must accept both paths so Cloudflare Tunnel webhook URLs work identically.

---

### Task 1: Backend 4-State Wiki Engine, Empty-Approve Guard, Survey Pre-Seeding & Claude Desktop Outbox Dispatch

**Files:**
- Modify: `src/ai_office/wiki_sync.py`
- Modify: `src/ai_office/webapp/server.py`
- Modify: `pixel-office/server/src/vnOfficeBridge.ts`
- Create: `tests/test_20_web_wiki_lifecycle_and_approvals.py`

**Interfaces:**
- Produces in `src/ai_office/wiki_sync.py`:
  - `LIVING_LOG_WIKI_PAGES: frozenset[str]` (`{"ngan-hang-hook.md", "bang-chung.md", "so-bai-hoc.md"}`)
  - `WIKI_DRAFT_SKILL_MAP: dict[str, str | None]`
  - `has_substantive_wiki_content(page_name: str, text_nfc: str, office_root: Path | str | None = None) -> bool`
  - `save_canonical_wiki_page(store: OfficeMemoryStore, page_name: str, content: str, *, editor_role: str = "ceo", approve_immediately: bool = False, approver: str = "CEO", note: str = "") -> dict[str, Any]`
  - `preseed_wiki_drafts_from_survey(store: OfficeMemoryStore, *, products: str, customer: str, why_us: str, competitors: str, channels: str, taboo: str, today: str) -> list[str]`
  - `count_active_desktop_sessions(office_root: Path | str) -> dict[str, Any]`
  - Updated `list_canonical_wiki_status(office_root: Path | str, *, active_roles: set[str] | None = None, open_wiki_tasks: dict[str, str] | None = None) -> list[dict[str, Any]]` emitting `content_state` (`"approved"` | `"drafting"` | `"pending_review"` | `"living_empty"` | `"empty_template"`), `has_substantive_content`, `is_living_log`, `effective_assignee`, `skill_name`, `active_task_code`.
- Produces HTTP endpoints in `src/ai_office/webapp/server.py`:
  - `PUT /api/v4/wiki/page` (`{ page_name, content, approve_immediately?, note? }`)
  - `POST /api/v4/wiki/request-draft` (`{ page_name?, batch_empty_core?, instruction_note? }`)
  - `POST /api/v4/sepay/webhook` alias alongside `/api/v4/webhooks/sepay`.

- [ ] **Step 1: Write failing tests in `tests/test_20_web_wiki_lifecycle_and_approvals.py`**
  Cover: (a) all 13 freshly initialized `init-company` wiki pages report `has_substantive_content is False` (`10` `empty_template` + `3` `living_empty`) and `POST /api/v4/wiki/approve` on an empty template returns `400`; (b) `POST /api/v4/onboarding/brand-survey` with real `target_customer`, `main_products`, `competitors`, `channels_and_budget` approves `ho-so-doanh-nghiep.md` (`approved`) and pre-seeds `san-pham.md`, `khach-hang.md`, `doi-thu.md`, `kenh-tai-nguyen.md` into `pending_review` without overwriting pages that already have content, while all-blank survey keeps `ho-so-doanh-nghiep.md` unapproved without `400`; (c) `PUT /api/v4/wiki/page` saves NFC content, demotes a previously `ĐÃ DUYỆT` page back to `CHƯA DUYỆT` + `HYPOTHESIS`, and supports `approve_immediately=True`; (d) `POST /api/v4/wiki/request-draft` routes inactive `san-pham-dao-tao` to `ceo`, creates an `office_tasks` ticket (`content_state == "drafting"`), enqueues `wiki_draft_requested` in `channel_outbox` for `＠[CEO]`, and deduplicates repeat clicks; (e) `/api/v4/sepay/webhook` alias authenticates identically to `/api/v4/webhooks/sepay`.

- [ ] **Step 2: Run pytest to confirm RED failure**
  Run: `.\.venv\Scripts\python.exe -m pytest tests/test_20_web_wiki_lifecycle_and_approvals.py -v`
  Expected: FAIL (`ImportError` / `404` / `AssertionError`).

- [ ] **Step 3: Implement backend functions in `src/ai_office/wiki_sync.py`, routes in `src/ai_office/webapp/server.py`, and webhook whitelist in `pixel-office/server/src/vnOfficeBridge.ts`**

- [ ] **Step 4: Run pytest across `test_20` and `test_11` to confirm GREEN and zero regressions**
  Run: `.\.venv\Scripts\python.exe -m pytest tests/test_20_web_wiki_lifecycle_and_approvals.py tests/test_11_wiki_sync_hook_and_audit.py -v`
  Expected: PASS (`0` failures).

- [ ] **Step 5: Commit Task 1**
  Commit `src/ai_office/wiki_sync.py`, `src/ai_office/webapp/server.py`, `pixel-office/server/src/vnOfficeBridge.ts`, `tests/test_20_web_wiki_lifecycle_and_approvals.py`.

---

### Task 2: Portal v2 4-State Wiki Tree, Context-Aware Header Actions & Inline Web Editor

**Files:**
- Modify: `pixel-office/webview-ui/src/crm/crmTypes.ts`
- Modify: `pixel-office/webview-ui/src/portal-v2/api/portalApi.ts`
- Modify: `pixel-office/webview-ui/src/portal-v2/components/workspace/WorkspaceFileTree.tsx`
- Modify: `pixel-office/webview-ui/src/portal-v2/features/knowledge-backup/KnowledgeBackupPage.tsx`
- Create: `pixel-office/webview-ui/test/portalV2WikiLifecycle.test.tsx`

**Interfaces:**
- Consumes from Task 1: `content_state`, `has_substantive_content`, `is_living_log`, `effective_assignee`, `active_task_code` on `WikiPageStatusItem`; `PUT /api/v4/wiki/page`; `POST /api/v4/wiki/request-draft`.
- Produces in `portalApi.ts`:
  - `saveWikiPageApi(payload: { page_name: string; content: string; approve_immediately?: boolean; note?: string }, fetchImpl?: typeof fetch)`
  - `requestWikiDraftApi(payload: { page_name?: string; batch_empty_core?: boolean; instruction_note?: string }, fetchImpl?: typeof fetch)`

- [ ] **Step 1: Write failing component tests in `pixel-office/webview-ui/test/portalV2WikiLifecycle.test.tsx`**
  Assert: (a) `empty_template` pages render `Chưa soạn` (never `Chờ duyệt`) and hide the `Xác nhận thông tin chuẩn` button in favor of `Giao ... soạn trang này` + `Tự điền trực tiếp`; (b) `approved` pages render static `Đã xác nhận chuẩn` badge + `Sửa nội dung` instead of an active approve button; (c) `pending_review` pages render `Chờ duyệt` badge + active `Xác nhận thông tin chuẩn` button; (d) `living_empty` pages render `Tự tích lũy`.

- [ ] **Step 2: Run Vitest on `portalV2WikiLifecycle.test.tsx` to confirm RED failure**
  Run: `Set-Location d:\Viet\VanPhongAI\pixel-office\webview-ui; npx vitest run test/portalV2WikiLifecycle.test.tsx`
  Expected: FAIL.

- [ ] **Step 3: Implement types, API helpers, `'muted'` badge support in `WorkspaceFileTree.tsx`, and 4-state UI + inline editor + batch Step 4 trigger in `KnowledgeBackupPage.tsx`**

- [ ] **Step 4: Run Vitest on `portalV2WikiLifecycle.test.tsx` and `portalV2AppAndModules.test.tsx` to confirm GREEN**
  Run: `Set-Location d:\Viet\VanPhongAI\pixel-office\webview-ui; npx vitest run test/portalV2WikiLifecycle.test.tsx test/portalV2AppAndModules.test.tsx`
  Expected: PASS.

- [ ] **Step 5: Commit Task 2**

---

### Task 3: Surface Pending Wiki Drafts in Approvals Center & Sidebar Notification Badge

**Files:**
- Modify: `pixel-office/webview-ui/src/portal-v2/PortalV2App.tsx`
- Modify: `pixel-office/webview-ui/src/portal-v2/features/approvals/ApprovalsPage.tsx`
- Modify: `pixel-office/webview-ui/test/portalV2WikiLifecycle.test.tsx`

**Interfaces:**
- Consumes from Task 1 & Task 2: `v4State.wiki_pages` (`content_state === 'pending_review'`), `requestWikiDraftApi`, `fetchWikiPageContent`.
- Produces on `PortalV2Context`: `onOpenWikiDoc?: (pageName: string) => void`.

- [ ] **Step 1: Add failing tests in `pixel-office/webview-ui/test/portalV2WikiLifecycle.test.tsx`**
  Assert: (a) `ApprovalsPage` counts and renders `pending_review` wiki pages in `"Cần Bạn Quyết Định"` with 1-click approve, request revision, and jump-to-doc controls while ignoring `empty_template`, `living_empty`, `drafting`, and `approved` wiki pages; (b) `PortalV2App` sidebar badge on `Phê duyệt` includes `pending_review` wiki count (`0` when all unapproved pages are `empty_template`).

- [ ] **Step 2: Run Vitest to confirm RED failure**
  Run: `Set-Location d:\Viet\VanPhongAI\pixel-office\webview-ui; npx vitest run test/portalV2WikiLifecycle.test.tsx`
  Expected: FAIL.

- [ ] **Step 3: Implement `pendingReviewWikiPages` counter & `onOpenWikiDoc` navigation in `PortalV2App.tsx` and Wiki Review cards in `ApprovalsPage.tsx`**

- [ ] **Step 4: Run Vitest across all Portal v2 suites to confirm GREEN**
  Run: `Set-Location d:\Viet\VanPhongAI\pixel-office\webview-ui; npx vitest run test/portalV2WikiLifecycle.test.tsx test/portalV2AppAndModules.test.tsx test/portalV2DualOrgAndContainers.test.tsx`
  Expected: PASS.

- [ ] **Step 5: Commit Task 3**

---

### Task 4: Production Bundle Build, Full Regression Suite & Commercial Release Archive

**Files:**
- Modify (build artifacts on disk): `pixel-office/dist/*`, `dist/VanPhongAI-v5.0.0.zip`, `dist/VanPhongAI-v5.0.0.zip.sha256`

- [ ] **Step 1: Run `check-types` + full Vitest (`server` + `webview-ui`) + Pytest (`test_11`, `test_14`, `test_17`, `test_18`, `test_19`, `test_20`)**
  Expected: `0` errors, `100%` pass.

- [ ] **Step 2: Rebuild `pixel-office` production bundle & `dist/VanPhongAI-v5.0.0.zip` via `scripts/package_release.py` and re-verify `test_14`**
  Expected: `ok: true`, matching `.sha256`, `test_14` `8/8` pass.
