# Per-Company GitHub Backup, `ai-learning/` Dataset Export & VPS Rescue Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable zero-git-dependency per-company backup to each client's private GitHub repository (clean text + de-identified `ai-learning/*.jsonl` on `main`, crash-safe atomic `.db` bundle on `Releases/latest-backup`, Web UI configuration with token-expiry alerts, nightly `03:00` Windows VPS sync, and 1-line `restore-github` VPS disaster recovery).

**Architecture:** A pure-Python HTTPS GitHub client (`src/ai_office/github_backup.py`) computes local Git blob SHA-1 hashes against the remote tree to commit only changed text files (`wiki/`, `ops/`, `.claude/`, `ai-learning/*.jsonl`, `company-ledger/*.jsonl`) via `api.github.com` while rotating a hot-backed-up `vps-migrate-*.zip` (containing B-tree `.memory/office_brain.db` without unsafe `vec0` `VACUUM`) onto a rolling `latest-backup` Release via `uploads.github.com`. Secrets live strictly outside the workspace in `<registry_dir>/secrets/<slug>.env`, `ai-learning/` strips secrets and Vietnamese PII (`<SDT>`, `<EMAIL>`, `<SO_TK>`), and `ai-office restore-github` reconstructs a new VPS from the Release `.zip` plus incremental `.jsonl` replay from `main`.

**Tech Stack:** Python 3.12 (`sqlite3.Connection.backup`, `urllib.request`, FastAPI), PowerShell 5.1 (`deploy/windows-vps/run-scheduled-ops.ps1`), React 19 + TypeScript 5.9 + Tailwind v4 (`KnowledgeBackupPage.tsx`), Pytest & Vitest.

**Spec:** `docs/superpowers/specs/2026-12-04-github-backup-and-ai-learning-design.md`

## Global Constraints

- Never initialize `.git` inside the live company workspace or require `git.exe` / outbound SSH port 22.
- Outbound GitHub HTTP requests may target only `https://api.github.com` and `https://uploads.github.com` (plus `127.0.0.1` / `localhost` only when explicitly injected in unit tests), with redirects carrying `Authorization` disabled.
- Never call `VACUUM` on a backed-up SQLite connection unless `sqlite_vec` is loaded or no `USING vec0` virtual table exists in `sqlite_master`.
- Never export `memories_vec`, `memories_fts*`, `choreography_events`, `channel_outbox`, or `backup_snapshots` to `main`.
- Never delete an existing `vps-migrate-*.zip` asset on GitHub Release `latest-backup` until the newly uploaded `.zip` has returned HTTP `201 Created`.
- Store `AI_OFFICE_GITHUB_REPO`, `AI_OFFICE_GITHUB_TOKEN`, and `AI_OFFICE_GITHUB_BRANCH` strictly in `<registry_dir>/secrets/<slug>.env`, never inside workspace files.

## Review Focus

1. **Brand-new empty GitHub repository (`409 Git Repository is empty` / `404` on `git/ref/heads/main`)** — automatically bootstraps `README.md` via `PUT /repos/{owner}/{repo}/contents/README.md` before building the full Git tree commit (pinned in Task 2).
2. **Fine-grained PAT (`github_pat_...`) or Vietnamese customer phone/email accidentally written inside `coaching_lessons` or `memories`** — masked to `«REDACTED_GITHUB_TOKEN»`, `<SDT>`, and `<EMAIL>` in `ai-learning/*.jsonl` so GitHub Push Protection never rejects commits with `409` and Luật BVDLCN 91/2025/QH15 is respected (pinned in Task 1).
3. **Network failure halfway through uploading new `vps-migrate-*.zip` to `uploads.github.com`** — old `vps-migrate-*.zip` asset on `latest-backup` remains untouched and downloadable (pinned in Task 2).
4. **Nightly `03:00` sync when zero workspace files or DB rows changed since the last sync** — local `compute_git_blob_sha1` matches remote tree, creating `0` empty commits on `main` and returning `status == "up_to_date"` (pinned in Task 2).
5. **Complete VPS loss at 16:00 (after `03:00` Release `.zip`, or when Release `.zip` was accidentally deleted)** — `restore_company_from_github` restores the `03:00` `.db` (or initializes a fresh `.db` if missing) and replays newer `company-ledger/*.jsonl` + `ai-learning/domain_knowledge.jsonl` rows from `main` without losing daytime orders or memories (pinned in Task 2).

---

### Task 1: Secret/PII Sanitizer Upgrade & Structured `ai-learning/` + `company-ledger/` Exporter

**Files:**
- Modify: `src/ai_office/security.py:31-73`
- Create: `src/ai_office/github_backup.py`
- Test: `tests/test_21_github_backup_and_ai_learning.py`

**Interfaces:**
- Consumes: `OfficeMemoryStore` (`src/ai_office/memory_store.py`), `OfficeOperationsEngine` (`src/ai_office/office_ops.py`), `resolve_company_identity` (`src/ai_office/company_backup.py`).
- Produces:
  - `src/ai_office/security.py`: `deidentify_training_text(text: str) -> str` (masks VN phones `0[35789]\d{8}` / `\+84\d{9,10}` -> `<SDT>`, emails -> `<EMAIL>`, 9–19 digit account/card sequences -> `<SO_TK>`, plus upgraded `redact_secrets` covering `github_pat_[A-Za-z0-9_]{22,}`, `glpat-[A-Za-z0-9_-]{20,}`, and `eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}`).
  - `src/ai_office/github_backup.py`:
    - `parse_github_repo_slug(raw: str) -> str`
    - `compute_git_blob_sha1(data: bytes) -> str`
    - `prune_ephemeral_tables(conn: sqlite3.Connection, *, max_choreo: int = 500, outbox_days: int = 7) -> dict[str, int]`
    - `export_github_tree_files(store: OfficeMemoryStore, ops: OfficeOperationsEngine) -> dict[str, bytes]` (returns POSIX path -> UTF-8 bytes for `README.md`, `manifest.json`, `HO-SO-CAI-TIEN-LUONG.md`, safe workspace files with 30-day/<512KB cap on `nhat-ky/` & `ops/reports/`, `ai-learning/{dpo_preferences,sft_golden_examples,skill_evolutions,eval_rubrics,domain_knowledge}.jsonl`, and `company-ledger/{finance_ledger,operations_state}.jsonl`).

- [ ] **Step 1: Write the failing tests in `tests/test_21_github_backup_and_ai_learning.py`**

Write `test_redact_fine_grained_pat_and_deidentify_pii`, `test_parse_github_repo_slug_validation`, and `test_export_ai_learning_separates_gold_from_ledger_and_drops_noise` verifying:
- `github_pat_11ABCDEFG0123456789abcdef_XYZ0123456789abcdefghij` becomes `«REDACTED_GITHUB_TOKEN»`.
- `"Gọi chị Lan 0912345678 hoặc lan@shop.vn, STK 19034567890123"` becomes `"Gọi chị Lan <SDT> hoặc <EMAIL>, STK <SO_TK>"`.
- `export_github_tree_files` emits TRL-shaped `ai-learning/dpo_preferences.jsonl` (`prompt`, `chosen`, `rejected`, `rule_summary`, `industry_template`) with PII scrubbed, puts `orders_ledger` rows only inside `company-ledger/finance_ledger.jsonl` (never inside `ai-learning/*`), excludes `choreography_events` / `channel_outbox` / `memories_vec`, and produces identical `compute_git_blob_sha1` across two back-to-back calls when nothing changed.

- [ ] **Step 2: Run tests to verify they fail**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_21_github_backup_and_ai_learning.py -v`
Expected: FAIL with `ImportError` / `ModuleNotFoundError: No module named 'ai_office.github_backup'`

- [ ] **Step 3: Implement `deidentify_training_text` in `src/ai_office/security.py` and exporter helpers in `src/ai_office/github_backup.py`**

Ensure `manifest.json` omits wall-clock `created_at` (deriving deterministic content hashes from sorted `files_sha256` and `table_counts`) so unchanged workspaces yield identical tree blob SHAs.

- [ ] **Step 4: Run tests to verify they pass**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_21_github_backup_and_ai_learning.py tests/test_02_security_and_redlane.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```powershell
git add src/ai_office/security.py src/ai_office/github_backup.py tests/test_21_github_backup_and_ai_learning.py
git commit -m "feat(backup-v5): add PII de-identification and structured ai-learning/company-ledger exporter"
```

---

### Task 2: GitHub HTTPS Sync Engine, Crash-Safe Release Rotation & VPS Disaster Restore

**Files:**
- Modify: `src/ai_office/github_backup.py`
- Modify: `src/ai_office/company_backup.py:522-582`
- Test: `tests/test_21_github_backup_and_ai_learning.py`

**Interfaces:**
- Consumes: Task 1 helpers in `src/ai_office/github_backup.py`, `_online_sqlite_backup_bytes` & `get_backup_hub_status` in `src/ai_office/company_backup.py`.
- Produces:
  - `ensure_github_sync_schema(conn: sqlite3.Connection) -> None`
  - `save_github_backup_config(company_slug: str, *, github_repo: str, github_token: str | None = None, github_branch: str = "main") -> dict[str, Any]`
  - `get_github_backup_status(store: OfficeMemoryStore, *, company_slug: str | None = None) -> dict[str, Any]`
  - `test_github_connection(company_slug: str, *, repo_override: str | None = None, token_override: str | None = None, branch_override: str | None = None, api_base: str = "https://api.github.com") -> dict[str, Any]`
  - `sync_company_to_github(store: OfficeMemoryStore, ops: OfficeOperationsEngine, *, company_slug: str | None = None, include_release_zip: bool = True, force: bool = False, api_base: str = "https://api.github.com", uploads_base: str = "https://uploads.github.com") -> dict[str, Any]`
  - `restore_company_from_github(workspace_path: Path, *, github_repo: str, github_token: str | None = None, github_branch: str = "main", api_base: str = "https://api.github.com") -> dict[str, Any]`
  - `get_backup_hub_status(...)` in `company_backup.py` includes `"github": get_github_backup_status(store, company_slug=slug)`.

- [ ] **Step 1: Write failing tests in `tests/test_21_github_backup_and_ai_learning.py` with a local `ThreadingHTTPServer` mock GitHub API**

Add tests covering all Review Focus scenarios:
1. `test_github_connection_parses_permissions_and_token_expiry_warning` (`GitHub-Authentication-Token-Expiration` 5 days ahead -> `token_expiring_soon is True`).
2. `test_sync_bootstraps_empty_repo_skips_unchanged_and_rotates_release_zip_safely` (first sync hits `409 Git Repository is empty` -> auto-PUTs `README.md` -> commits tree + uploads `vps-migrate-*.zip`; second sync with no changes makes `0` new commits and returns `status == "up_to_date"`; simulated `500` on new `.zip` upload leaves previous `.zip` asset intact on `latest-backup`).
3. `test_restore_company_from_github_recovers_full_vps_plus_daytime_delta_and_without_release_zip` (creates orders + memories at `03:00`, syncs with `include_release_zip=True`, adds a `16:00` SePay order + approved `wiki/san-pham.md` + new memory, syncs with `include_release_zip=False`, then restores into a brand-new empty directory — both with the Release `.zip` present AND after deleting the Release `.zip` — asserting all orders, tasks, memories, and wiki pages exist in the restored `OfficeMemoryStore`).

- [ ] **Step 2: Run tests to verify they fail**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_21_github_backup_and_ai_learning.py -v`
Expected: FAIL with `ImportError` on `sync_company_to_github` / `restore_company_from_github`

- [ ] **Step 3: Implement GitHub REST sync, 2-phase Release asset rotation, and 2-tier restore in `src/ai_office/github_backup.py` and wire `github` status into `src/ai_office/company_backup.py`**

Allow `http://127.0.0.1:<port>` only when passed via `api_base` / `uploads_base` for local test servers while enforcing `https://api.github.com` and `https://uploads.github.com` in production defaults. Verify restored `.db` with `PRAGMA quick_check` on non-virtual tables without invoking `VACUUM`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_21_github_backup_and_ai_learning.py tests/test_17_v2_workspaces_and_skills_api.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```powershell
git add src/ai_office/github_backup.py src/ai_office/company_backup.py tests/test_21_github_backup_and_ai_learning.py
git commit -m "feat(backup-v5): implement pure-Python GitHub sync, safe release rotation, and VPS restore"
```

---

### Task 3: FastAPI Routes, Non-Blocking Approval Sync, CLI Commands & Windows VPS `03:00` Scheduler

**Files:**
- Modify: `src/ai_office/webapp/server.py:404-415,2027-2065`
- Modify: `src/ai_office/cli.py:459-466,1002-1035`
- Modify: `deploy/windows-vps/run-scheduled-ops.ps1:274-314`
- Test: `tests/test_21_github_backup_and_ai_learning.py`

**Interfaces:**
- Consumes: Task 2 functions (`save_github_backup_config`, `test_github_connection`, `sync_company_to_github`, `restore_company_from_github`, `ensure_github_sync_schema`).
- Produces:
  - `POST /api/v4/backup/config` accepting `{ github_repo?, github_token?, github_branch?, hub_url?, hub_token? }`
  - `POST /api/v4/backup/github/test` accepting `{ github_repo?, github_token?, github_branch? }`
  - `POST /api/v4/backup/create` returning `{ ok, snapshot, sync, github_sync }`
  - CLI `ai-office backup-sync [--create]` & `ai-office restore-github --repo <owner/repo> [--token <pat>] [--branch main]`
  - Nightly `03:00` step in `deploy/windows-vps/run-scheduled-ops.ps1` invoking `backup-sync`.

- [ ] **Step 1: Write failing FastAPI & CLI integration tests in `tests/test_21_github_backup_and_ai_learning.py`**

Add `test_fastapi_backup_github_endpoints_and_cli_restore_roundtrip` testing `POST /api/v4/backup/config`, `POST /api/v4/backup/github/test`, `POST /api/v4/backup/create`, `GET /api/v4/backup/status`, and `cli.main(["--workspace", ..., "restore-github", ...])`.

- [ ] **Step 2: Run test to verify it fails**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_21_github_backup_and_ai_learning.py::test_fastapi_backup_github_endpoints_and_cli_restore_roundtrip -v`
Expected: FAIL (`404` on `/api/v4/backup/github/test`)

- [ ] **Step 3: Implement FastAPI endpoints + daemon background tree sync on Wiki/Skill approval in `server.py`, CLI commands in `cli.py`, and `03h` `backup-sync` call in `run-scheduled-ops.ps1`**

In `server.py`, the background approval helper opens its own short-lived `OfficeMemoryStore(db_path=effective_db, office_root=root, enable_neural=False)` inside `threading.Thread(..., daemon=True)` and calls `sync_company_to_github(..., include_release_zip=False)` swallowing background network errors into `github_sync_state.last_error` so HTTP approval responses never slow down or fail.

- [ ] **Step 4: Run tests to verify they pass**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_21_github_backup_and_ai_learning.py tests/test_20_web_wiki_lifecycle_and_approvals.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```powershell
git add src/ai_office/webapp/server.py src/ai_office/cli.py deploy/windows-vps/run-scheduled-ops.ps1 tests/test_21_github_backup_and_ai_learning.py
git commit -m "feat(backup-v5): wire FastAPI GitHub backup routes, CLI restore-github, and 03h VPS scheduler"
```

---

### Task 4: Web Portal v2 GitHub Cloud Backup UI, Token Expiry Alert & Release Packaging

**Files:**
- Modify: `pixel-office/webview-ui/src/crm/crmTypes.ts:140-150`
- Modify: `pixel-office/webview-ui/src/crm/crmApi.ts:122-135`
- Modify: `pixel-office/webview-ui/src/portal-v2/api/portalApi.ts`
- Modify: `pixel-office/webview-ui/src/portal-v2/features/knowledge-backup/KnowledgeBackupPage.tsx:392-425,1055-1186`
- Create: `pixel-office/webview-ui/test/portalV2GithubBackup.test.tsx`

**Interfaces:**
- Consumes: `GET /api/v4/backup/status` (`github` block), `POST /api/v4/backup/config`, `POST /api/v4/backup/github/test`, `POST /api/v4/backup/create`.
- Produces:
  - `GithubBackupStatusInfo` & extended `BackupHubStatusPayload` in `crmTypes.ts`
  - `testGithubBackupConnectionApi` & `saveBackupConfigApi` in `crmApi.ts` / `portalApi.ts`
  - Non-tech Vietnamese GitHub Cloud Backup setup & status UI in `KnowledgeBackupPage.tsx` + freshly built `dist/VanPhongAI-v5.0.0.zip`.

- [ ] **Step 1: Write failing UI tests in `pixel-office/webview-ui/test/portalV2GithubBackup.test.tsx`**

Test:
1. Rendering `KnowledgeBackupPage` on the `Sao Lưu Dữ Liệu` tab displays `Kho GitHub Riêng Của Doanh Nghiệp`, the 3-step Token guide, and an amber warning alert when `github.token_expiring_soon === true` (`token_days_remaining: 6`).
2. Entering repo + token and clicking `Kiểm tra kết nối` calls `POST /api/v4/backup/github/test` and displays connection confirmation; clicking `Sao lưu lên GitHub ngay` calls `POST /api/v4/backup/create` and renders the synced commit link.

- [ ] **Step 2: Run Vitest to verify it fails**

Run: `Set-Location pixel-office\webview-ui; npx vitest run test/portalV2GithubBackup.test.tsx`
Expected: FAIL (`Unable to find element` for GitHub backup controls)

- [ ] **Step 3: Implement typed API helpers and GitHub Cloud Backup UI in `KnowledgeBackupPage.tsx`, rebuild bundles, and repackage `VanPhongAI-v5.0.0.zip`**

Keep legacy `hub_url` under an optional `<details>` disclosure so existing custom Hub users lose nothing while GitHub Private Repo is the primary front-and-center card. Build production webview + server bundles and run `scripts/package_release.py`.

- [ ] **Step 4: Run full frontend, backend, and release packager test suites**

Run:
- `Set-Location pixel-office; npm run check-types; node esbuild.js --production; npm run build:webview; npm run test:webview`
- `.\.venv\Scripts\python.exe -m pytest tests/test_21_github_backup_and_ai_learning.py tests/test_20_web_wiki_lifecycle_and_approvals.py tests/test_14_private_plugin_and_release_packager.py -v`
- `.\.venv\Scripts\python.exe scripts/package_release.py`
Expected: `0` TypeScript errors, all webview Vitest suites PASS, all Pytest suites PASS, `dist/VanPhongAI-v5.0.0.zip` generated cleanly.

- [ ] **Step 5: Commit**

```powershell
git add pixel-office/webview-ui/src/crm/crmTypes.ts pixel-office/webview-ui/src/crm/crmApi.ts pixel-office/webview-ui/src/portal-v2/api/portalApi.ts pixel-office/webview-ui/src/portal-v2/features/knowledge-backup/KnowledgeBackupPage.tsx pixel-office/webview-ui/test/portalV2GithubBackup.test.tsx
git commit -m "feat(portal-v2): add per-company GitHub Cloud Backup UI, connection test, and token expiry alerts"
```
