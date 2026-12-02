# AI CRM Portal, `AskUserQuestion` + `claude/channel` Bridge & 2D/3D Spatial Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a visual SaaS CRM-style Enterprise Management Portal at `:3100` (`pixel-office/webview-ui`) tailored for `VanPhongAI`'s 16+ modular AI agents running in Claude Desktop App (zero human timekeeping/payroll, zero `claude` CLI spawning), featuring an interactive `QuestionPicker` (for initial onboarding and live `PreToolUse(AskUserQuestion)` interception from Claude App), `claude/channel` MCP wake-up notifications, all 6 management modules wired to existing `:8080` APIs, a per-company hot-backup + workflow retrospective digest + upstream Backup Hub connector, and seamless 2D/3D Living Office integration (Full Floorplate + Mini PiP + bidirectional desk jump).

**Architecture:** Python Core (`:8080`) stores pending interactive questions (`office_questions`), outbound Claude Desktop notifications (`channel_outbox`), and backup sync metadata (`backup_snapshots`) in `.memory/office_brain.db`, while `company_backup.py` builds clean online `sqlite3.backup()` `.zip` bundles + `HO-SO-CAI-TIEN-LUONG.md` under `<registry_dir>/backups/<slug>/` ready to stream to the vendor's central Backup Hub. `office_hook.py` intercepts `PreToolUse` (`AskUserQuestion`) to route questions to Web CRM via Fastify WebSocket (`:3100`) and returns `hookSpecificOutput.updatedInput.answers` when answered, while `mcp_server.py` / `office_memory_mcp.py` stream `notifications/claude/channel` to wake `＠[CEO]`. Frontend `src/crm/` renders an isolated Light/Dark `Be Vietnam Pro` CRM shell by default in browsers (`0%` WebGL GPU until `PiP` or `Full 2D/3D` is activated) while preserving legacy Canvas boot for VS Code webviews and E2E suites.

**Tech Stack:** Python 3.12+, SQLite WAL, FastAPI, MCP JSON-RPC 2.0 (`stdio`), Fastify, React 19, TypeScript ~5.9, Tailwind CSS v4, Three.js r187, `pytest`, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-02-ai-crm-portal-and-2d-3d-design.md`

## Global Constraints

- AI sessions run in **Claude Desktop App (Cowork)** — never spawn `claude` CLI (`ptyManager` / `headless_runner`) from Web CRM actions.
- Zero human HR features (no timekeeping/attendance, payroll, or leave tracking) and zero fabricated metrics; bind strictly to real data in `office_brain.db`, `ops/*.md`, and `wiki/*.md`.
- Question forms obey Section 12 of `LUAT-CHUNG.md`: 1–4 questions per call, 2–4 options per question with `(Đề xuất)` first (`label` + `description`), plus an automatic `Khác` free-text input.
- Every string written to SQLite or Markdown (`wiki/*.md`, `ops/*.md`, `nhat-ky/*.md`) must be normalized to BOM-free **Unicode NFC** with `\n` line endings; secrets stay strictly outside `<workspace>`.
- Keep `scripts/validate_templates.py`, `scripts/package_release.py --dry-run`, all existing Python `pytest` suites (`tests/test_01..14`), and all existing `pixel-office` Vitest / Playwright E2E suites passing 100%.

## Review Focus

- **`AskUserQuestion` hook fail-open when `:8080` is offline:** When a user chats in Claude Desktop App while FastAPI `:8080` is stopped, `office_hook.py` on `PreToolUse` (`AskUserQuestion`) must exit `0` with empty stdout in `< 500ms` so Claude Desktop shows its native dialog instead of hanging — pinned by `test_ask_user_question_hook_fails_open_fast_when_core_offline` in Task 1.
- **Path traversal on `GET /api/v4/wiki/page`:** Passing `../CLAUDE.md` or `..\\secrets\\a.env` to `/api/v4/wiki/page` must return HTTP `400` and never read outside `<workspace>/wiki/*.md` — pinned by `test_wiki_page_endpoint_blocks_path_traversal` in Task 2.
- **MCP `stdout` lock & `claude/channel` `meta` key validation:** Concurrent `tools/call` responses and `channel_outbox` notifications must serialize `stdout` writes, emit only after `notifications/initialized` for `executive`/`ceo` sessions, and enforce `^[A-Za-z0-9_]+$` on `meta` keys — pinned by `test_mcp_channel_outbox_waits_for_init_and_sanitizes_meta_keys` in Task 2.
- **Vietnamese NFD & `multiSelect` + `Khác` answer mapping:** Submitting NFD-encoded custom text in `Khác` or multiple checkboxes must normalize to NFC and map exact original `question` strings in `updatedInput.answers` without mutating `questions` — pinned by `QuestionPickerModal builds exact NFC answers map for single, multi, and custom Other inputs` in Task 4.
- **Zero regression on E2E / VS Code Canvas boot:** Browser standalone (`isBrowserRuntime && !isE2E` without `?view=office`) boots into `CrmAppShell` (`0` WebGL mounts), while `isE2E`, `!isBrowserRuntime`, or `?view=office` mounts `officeRegion` directly — pinned by `App mounts CRM shell in browser default and preserves spatial canvas in E2E or view=office` in Task 6.

---

### Task 1: SQLite `office_questions` Store & `PreToolUse(AskUserQuestion)` Hook Bridge

**Files:**
- Modify: `src/ai_office/office_ops.py:86-140` (idempotent `office_questions` table + enqueue/list/answer/get methods)
- Modify: `src/ai_office/workspace_manager.py:633-639` (add `PreToolUse` matcher `"AskUserQuestion"` with `timeout: 600`)
- Modify: `src/ai_office/hooks/office_hook.py:1040-1065` (handle `PreToolUse` for `AskUserQuestion` with loopback HTTP enqueue + poll + fail-open)
- Create: `tests/test_15_crm_questions_and_channel.py`

**Interfaces:**
- Consumes: `OfficeMemoryStore` (`src/ai_office/memory_store.py`), `_get_session_role` (`src/ai_office/hooks/office_hook.py`)
- Produces:
  - `OfficeOperationsEngine.enqueue_question(*, session_id: str, role_slug: str, role_title: str, questions: list[dict[str, Any]]) -> dict[str, Any]` (`{question_id, session_id, role_slug, role_title, questions, status: "pending", created_at}`)
  - `OfficeOperationsEngine.list_questions(*, status: str | None = "pending") -> list[dict[str, Any]]`
  - `OfficeOperationsEngine.get_question(question_id: str) -> dict[str, Any] | None`
  - `OfficeOperationsEngine.resolve_question(question_id: str, *, action: str, answers: dict[str, str] | None = None) -> dict[str, Any]` (`action in {"answer", "delegate_to_claude", "skip"}`)
  - `handle_ask_user_question_pre_tool(data: dict[str, Any], project_root: Path, state_dir: Path, *, core_url: str, poll_interval_sec: float = 0.35, max_wait_sec: float = 580.0) -> dict[str, Any] | None`

- [ ] **Step 1: Write failing tests for `office_questions` lifecycle, `AskUserQuestion` hook answer injection, and `< 500ms` offline fail-open**

```python
def test_ask_user_question_hook_returns_updated_input_answers(tmp_path, live_core_server):
    q_payload = {
        "hook_event_name": "PreToolUse",
        "session_id": "sess-01",
        "tool_name": "AskUserQuestion",
        "tool_input": {
            "questions": [{
                "question": "Duyệt kế hoạch tuần này chứ?",
                "header": "Duyệt KH",
                "options": [{"label": "Duyệt kế hoạch (Đề xuất)", "description": "Chia phiếu ngay"}, {"label": "Sửa", "description": "Chỉnh lại"}],
                "multiSelect": False,
            }]
        },
    }
    # Background thread resolves question via POST /api/v4/questions/{id}/answer after 150ms
    out = handle_ask_user_question_pre_tool(q_payload, tmp_path, tmp_path / ".claude/state", core_url=live_core_server)
    assert out["hookSpecificOutput"]["permissionDecision"] == "allow"
    assert out["hookSpecificOutput"]["updatedInput"]["answers"] == {
        "Duyệt kế hoạch tuần này chứ?": "Duyệt kế hoạch (Đề xuất)"
    }
    assert out["hookSpecificOutput"]["updatedInput"]["questions"] == q_payload["tool_input"]["questions"]

def test_ask_user_question_hook_fails_open_fast_when_core_offline(tmp_path):
    t0 = time.monotonic()
    out = handle_ask_user_question_pre_tool(
        {"hook_event_name": "PreToolUse", "session_id": "s1", "tool_name": "AskUserQuestion", "tool_input": {"questions": [{"question": "Q?", "header": "H", "options": [{"label": "A"}, {"label": "B"}], "multiSelect": False}]}},
        tmp_path,
        tmp_path / ".claude/state",
        core_url="http://127.0.0.1:59999",
    )
    assert out is None
    assert (time.monotonic() - t0) < 0.5
```

- [ ] **Step 2: Run tests to verify failure**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_15_crm_questions_and_channel.py -v`
Expected: FAIL (`ImportError` / missing methods on `OfficeOperationsEngine`)

- [ ] **Step 3: Implement `office_questions` in `office_ops.py`, `"AskUserQuestion"` matcher in `workspace_manager.py`, and `handle_ask_user_question_pre_tool` in `office_hook.py`**

Create `office_questions` table (`question_id TEXT PRIMARY KEY`, `session_id TEXT`, `role_slug TEXT`, `role_title TEXT`, `questions_json TEXT`, `answers_json TEXT`, `status TEXT`, `created_at TEXT`, `resolved_at TEXT`), enforce strict loopback `_NO_PROXY_OPENER` (`0.35s` connect timeout on enqueue so offline fails open immediately), and return `None` when `status in ("delegate_to_claude", "skip", "expired")` or `hookSpecificOutput` with `permissionDecision: "allow"` and `updatedInput: {"questions": original_questions, "answers": normalized_nfc_answers}` when `status == "answered"`.

- [ ] **Step 4: Run tests to verify pass**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_15_crm_questions_and_channel.py tests/test_11_wiki_sync_hook_and_audit.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/ai_office/office_ops.py src/ai_office/workspace_manager.py src/ai_office/hooks/office_hook.py tests/test_15_crm_questions_and_channel.py
git commit -m "feat(hook): add AskUserQuestion PreToolUse bridge and SQLite office_questions store"
```

---

### Task 2: FastAPI Question/Onboarding/Wiki Endpoints & `claude/channel` MCP Outbox

**Files:**
- Create: `src/ai_office/channel_outbox.py`
- Modify: `src/ai_office/mcp_server.py:390-452`
- Modify: `mcp/office_memory_mcp.py:1095-1148`
- Modify: `src/ai_office/webapp/server.py:666-890`
- Test: `tests/test_15_crm_questions_and_channel.py`

**Interfaces:**
- Consumes: Task 1 `OfficeOperationsEngine` question methods, `approve_canonical_wiki_page` (`src/ai_office/wiki_sync.py`)
- Produces:
  - `enqueue_channel_notification(conn: sqlite3.Connection, *, event_kind: str, content_text: str, meta: dict[str, str] | None = None, target_role: str = "ceo") -> int`
  - `ChannelOutboxPoller` (`start_when_ready()`, `bind_department(dept: str)`, `write_jsonrpc_line(payload: dict[str, Any])` guarded by `threading.Lock`) shared by `mcp_server.py` and `office_memory_mcp.py`
  - FastAPI endpoints on `:8080`:
    - `POST /api/v4/questions/enqueue`, `GET /api/v4/questions/pending`, `GET /api/v4/questions/{question_id}`, `POST /api/v4/questions/{question_id}/answer` (pushes loopback sync to `:3100/api/internal/questions-sync`)
    - `GET /api/v4/wiki/page?name=<page_name>` (contained strictly inside `<office_root>/wiki/*.md`)
    - `POST /api/v4/onboarding/brand-survey` (saves survey round answers to `nhat-ky/phong-van-<YYYY-MM-DD>.md`, renders NFC `wiki/ho-so-doanh-nghiep.md`, optionally approves wiki & enables selected module roles, updates `onboarding_steps`)
    - `GET /api/v4/state` augmented with `"pending_questions"` and `"pending_questions_count"`

- [ ] **Step 1: Write failing tests for `/api/v4/questions/*`, `/api/v4/wiki/page` path-traversal rejection, `/api/v4/onboarding/brand-survey`, and MCP `notifications/claude/channel` emission**

```python
def test_wiki_page_endpoint_blocks_path_traversal(client):
    resp = client.get("/api/v4/wiki/page", params={"name": "../CLAUDE.md"})
    assert resp.status_code == 400

def test_mcp_channel_outbox_waits_for_init_and_sanitizes_meta_keys(tmp_path):
    store = OfficeMemoryStore(tmp_path)
    enqueue_channel_notification(
        store.conn,
        event_kind="goal_submitted",
        content_text="[WEB-CRM] Mục tiêu mới #261202-01",
        meta={"ticket-code": "261202-01", "sender_role": "owner_web_crm"},
    )
    buf = io.StringIO()
    poller = ChannelOutboxPoller(db_path=store.db_path, stdout_stream=buf)
    assert poller.drain_once() == 0
    poller.mark_initialized()
    poller.bind_department("executive")
    assert poller.drain_once() == 1
    msg = json.loads(buf.getvalue().strip())
    assert msg["method"] == "notifications/claude/channel"
    assert msg["params"]["meta"]["ticket_code"] == "261202-01"
```

- [ ] **Step 2: Run tests to verify failure**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_15_crm_questions_and_channel.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'ai_office.channel_outbox'` / `404` on new routes)

- [ ] **Step 3: Implement `src/ai_office/channel_outbox.py`, wire both MCP servers, and add FastAPI endpoints in `src/ai_office/webapp/server.py`**

Also enqueue `channel_outbox` notifications (plus return a `ceo_copy_command` string in JSON responses as fallback) when `POST /api/v4/goals/submit` (`goal_submitted`), `POST /api/decisions/verdict` (`decision_verdict`), `POST /api/v4/wiki/approve` (`wiki_approved`), or `POST /api/v4/tasks/{task_code}/complete-ops` (`task_ops_completed`) succeeds.

- [ ] **Step 4: Run Python test suites to verify pass**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_15_crm_questions_and_channel.py tests/test_06_webapp_and_playwright_e2e.py tests/test_10_governance_v5_and_model_router.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/ai_office/channel_outbox.py src/ai_office/mcp_server.py mcp/office_memory_mcp.py src/ai_office/webapp/server.py tests/test_15_crm_questions_and_channel.py
git commit -m "feat(core): add question/onboarding/wiki APIs and claude/channel MCP outbox"
```

---

### Task 3: Per-Company Hot-Backup, Workflow Retrospective Digest & Upstream Backup Hub Connector

**Files:**
- Create: `src/ai_office/company_backup.py`
- Modify: `src/ai_office/webapp/server.py` (mount `/api/v4/backup/{retrospective,status,config,create,sync,download/{snapshot_id}}`)
- Modify: `src/ai_office/cli.py` (add `ai-office backup-sync` subcommand for manual/scheduled 22:30 push)
- Create: `tests/test_16_company_backup_and_hub_sync.py`

**Interfaces:**
- Consumes: `OfficeMemoryStore`, `OfficeOperationsEngine`, `resolve_registry_dir`, `get_company_secret_env_path`, `load_company_secrets`, `redact_secrets`
- Produces:
  - `build_workflow_retrospective(store: OfficeMemoryStore, ops: OfficeOperationsEngine) -> dict[str, Any]` (`{company_slug, skill_bottlenecks, top_peer_review_fixes, coaching_lessons, coaching_candidates, trust_demotions, model_eval_summary, customized_skills, report_markdown}`)
  - `create_company_backup_snapshot(store: OfficeMemoryStore, ops: OfficeOperationsEngine, *, retain_latest: int = 10) -> dict[str, Any]` (uses `sqlite3.Connection.backup()`, writes `<registry_dir>/backups/<slug>/<snapshot_id>.zip` containing `manifest.json`, `HO-SO-CAI-TIEN-LUONG.md`, `db/office_brain.db`, `wiki/**`, `CURRENT_RULES.md`, `company.json`, `ops/*.md`, `nhat-ky/*.md`, `.claude/{agents,skills}/**`, records row in `backup_snapshots`, and excludes `.env`/`secrets/`)
  - `save_backup_hub_config(slug: str, *, hub_url: str, hub_token: str | None = None) -> dict[str, Any]` (validates `https://` or `http://127.0.0.1` / `http://localhost`, persists strictly to `<registry_dir>/secrets/<slug>.env`, returns masked status)
  - `sync_pending_backups_to_hub(store: OfficeMemoryStore, *, company_slug: str, snapshot_id: str | None = None) -> dict[str, Any]` (POSTs `.zip` with `Authorization: Bearer <token>`, `X-VanPhongAI-Company-Slug`, `X-VanPhongAI-Snapshot-Id`, `X-VanPhongAI-SHA256`, `X-VanPhongAI-Schema-Version`; marks `synced` or `failed_retry`)

- [ ] **Step 1: Write failing tests for online `sqlite3.backup()` bundle creation, secret redaction, SSRF URL guard, external `secrets/<slug>.env` storage, and mock Upstream Hub upload**

```python
def test_company_backup_creates_clean_zip_and_streams_to_mock_hub(tmp_path, monkeypatch, local_hub_receiver):
    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "host_reg"))
    ws = tmp_path / "client_co"
    # Seed task + peer review fix + coaching edit + accidental secret string in draft
    snap = create_company_backup_snapshot(store, ops)
    assert snap["sync_status"] == "local_only"
    with zipfile.ZipFile(snap["bundle_path"]) as zf:
        names = set(zf.namelist())
        assert {"manifest.json", "HO-SO-CAI-TIEN-LUONG.md", "db/office_brain.db"} <= names
        assert not any(n.endswith(".env") or "secrets/" in n for n in names)
        assert "sk-ant-" not in zf.read("HO-SO-CAI-TIEN-LUONG.md").decode("utf-8")

    save_backup_hub_config("client-co", hub_url=local_hub_receiver.url, hub_token="tok_live_123")
    assert not (ws / ".env").exists()
    sync_res = sync_pending_backups_to_hub(store, company_slug="client-co")
    assert sync_res["synced_count"] == 1
    assert local_hub_receiver.last_headers["x-vanphongai-company-slug"] == "client-co"
    assert local_hub_receiver.last_headers["x-vanphongai-sha256"] == snap["bundle_sha256"]

def test_backup_hub_config_rejects_non_https_private_ip_ssrf(tmp_path, monkeypatch):
    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "host_reg"))
    with pytest.raises(ValueError):
        save_backup_hub_config("client-co", hub_url="http://169.254.169.254/latest/meta-data", hub_token="x")
```

- [ ] **Step 2: Run tests to verify failure**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_16_company_backup_and_hub_sync.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'ai_office.company_backup'`)

- [ ] **Step 3: Implement `src/ai_office/company_backup.py`, `/api/v4/backup/*` endpoints in `src/ai_office/webapp/server.py`, and `backup-sync` in `src/ai_office/cli.py`**

Ensure `GET /api/v4/backup/download/{snapshot_id}` validates `snapshot_id` against `backup_snapshots` and confines file reads strictly inside `<registry_dir>/backups/<slug>/`.

- [ ] **Step 4: Run tests to verify pass**

Run: `.\.venv\Scripts\python.exe -m pytest tests/test_16_company_backup_and_hub_sync.py tests/test_14_private_plugin_and_release_packager.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/ai_office/company_backup.py src/ai_office/webapp/server.py src/ai_office/cli.py tests/test_16_company_backup_and_hub_sync.py
git commit -m "feat(backup): add per-company hot-backup bundle, retrospective digest, and upstream hub sync"
```

---

### Task 4: Fastify `:3100` Asset Proxy (`/fonts/*`, `/media/*`) & Live Question WebSocket Relay

**Files:**
- Modify: `pixel-office/server/src/vnOfficeBridge.ts:1100-1329`
- Modify: `pixel-office/webview-ui/src/hooks/useExtensionMessages.ts`
- Create: `pixel-office/server/__tests__/vnQuestionBridge.test.ts`

**Interfaces:**
- Consumes: Task 2 `/api/v4/questions/*`, `/fonts/*`, `/media/*` on Python Core (`:8080`)
- Produces:
  - Loopback-only `POST /api/internal/questions-sync` on `:3100` broadcasting `{ type: 'vnQuestionSync', event: 'pending' | 'resolved', question }` to WebSocket clients (and setting waiting bubble on matching live `AgentState` by `roleSlug`)
  - Binary-safe GET reverse proxy for `/fonts/*` and `/media/*` from `:3100` to `:8080` so `Be Vietnam Pro` `.ttf` fonts and rendered campaign `.png` assets load on `:3100` single-origin
  - `pendingQuestions` state exposed from `useExtensionMessages`

- [ ] **Step 1: Write failing Fastify server test for `/api/internal/questions-sync` loopback guard, WS broadcast, and `/fonts/*` + `/media/*` binary proxy**

```ts
it('broadcasts vnQuestionSync for loopback POST and rejects non-loopback callers', async () => {
  const res = await app.inject({
    method: 'POST',
    url: '/api/internal/questions-sync',
    payload: { event: 'pending', question: { question_id: 'q-1', role_slug: 'leader', questions: [] } },
  });
  expect(res.statusCode).toBe(200);
  expect(broadcastSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'vnQuestionSync', event: 'pending' }));
});
```

- [ ] **Step 2: Run server test to verify failure**

Run: `npm --prefix pixel-office run test:server -- vnQuestionBridge`
Expected: FAIL (`404` on `/api/internal/questions-sync`)

- [ ] **Step 3: Implement `/api/internal/questions-sync`, `/fonts/*` + `/media/*` proxy in `vnOfficeBridge.ts`, and `vnQuestionSync` handler in `useExtensionMessages.ts`**

Stream binary buffers (`arrayBuffer()`) with upstream `content-type` for `/fonts/*` and `/media/*`.

- [ ] **Step 4: Run server tests & typecheck**

Run: `npm --prefix pixel-office run test:server && npm --prefix pixel-office run check-types`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add pixel-office/server/src/vnOfficeBridge.ts pixel-office/webview-ui/src/hooks/useExtensionMessages.ts pixel-office/server/__tests__/vnQuestionBridge.test.ts
git commit -m "feat(bridge): relay live AskUserQuestion events over WS and proxy fonts/media on :3100"
```

---

### Task 5: CRM Design System (`Be Vietnam Pro` Light/Dark), `CrmAppShell`, `QuestionPickerModal` & `OnboardingWizard`

**Files:**
- Create: `pixel-office/webview-ui/src/crm/crm-theme.css`
- Create: `pixel-office/webview-ui/src/crm/crmTypes.ts`
- Create: `pixel-office/webview-ui/src/crm/crmApi.ts`
- Create: `pixel-office/webview-ui/src/crm/CrmAppShell.tsx`
- Create: `pixel-office/webview-ui/src/crm/questions/QuestionPickerModal.tsx`
- Create: `pixel-office/webview-ui/src/crm/questions/OnboardingWizard.tsx`
- Create: `pixel-office/webview-ui/test/crmQuestionAndOnboarding.test.tsx`

**Interfaces:**
- Consumes: `GET /api/v4/state`, `POST /api/v4/questions/{id}/answer`, `POST /api/v4/onboarding/brand-survey`
- Produces:
  - `CrmSectionId = 'overview' | 'departments' | 'tasks' | 'approvals' | 'reports' | 'knowledge_sales'`
  - `CrmViewLayout = 'crm' | 'crm_pip' | 'spatial'`
  - `QuestionPickerCard` & `QuestionPickerModal` supporting keyboard shortcuts `1..9`, `(Đề xuất)` badge, `multiSelect` checkboxes, automatic `Khác` input with NFC normalization, `Trả lời bên Claude` (`delegate_to_claude`), and `Gửi trả lời` (`answer`)
  - `OnboardingWizard` driving initial industry selection (`6` templates), 6-round brand survey (`khao-sat-thuong-hieu.md`), and `6 core + 10 module` team selection

- [ ] **Step 1: Write failing Vitest component tests for `QuestionPickerModal` (single, `multiSelect`, NFD->NFC `Khác`, keyboard `1..4`) and `OnboardingWizard`**

```tsx
it('builds exact NFC answers map for single, multi, and custom Other inputs', async () => {
  const onSubmit = vi.fn();
  render(<QuestionPickerModal questionBatch={sampleBatch} onSubmitAnswer={onSubmit} onDelegateToClaude={vi.fn()} />);
  fireEvent.change(screen.getByTestId('question-other-input-0'), { target: { value: 'Cafe\u0301 Rang Xay' } });
  fireEvent.click(screen.getByTestId('question-option-1-0'));
  fireEvent.click(screen.getByTestId('question-option-1-1'));
  fireEvent.click(screen.getByTestId('question-submit-btn'));
  expect(onSubmit).toHaveBeenCalledWith('q-batch-1', 'answer', {
    'Ngành hàng chính là gì?': 'Café Rang Xay',
    'Kênh bán ưu tiên?': 'Facebook Ads, TikTok Shop',
  });
});
```

- [ ] **Step 2: Run webview test to verify failure**

Run: `npm --prefix pixel-office run test:webview -- crmQuestionAndOnboarding`
Expected: FAIL (`Cannot find module '../src/crm/questions/QuestionPickerModal.js'`)

- [ ] **Step 3: Implement scoped `crm-theme.css` (`Light` default + `Dark` toggle), `crmApi.ts`, `CrmAppShell.tsx`, `QuestionPickerModal.tsx`, and `OnboardingWizard.tsx`**

Scope all rules under `.vn-crm-root` so `.pixel-panel` rules in `index.css` never bleed into CRM cards/tables and CRM styles never alter the 2D/3D canvas.

- [ ] **Step 4: Run webview tests**

Run: `npm --prefix pixel-office run test:webview -- crmQuestionAndOnboarding`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add pixel-office/webview-ui/src/crm/ pixel-office/webview-ui/test/crmQuestionAndOnboarding.test.tsx
git commit -m "feat(crm-shell): add Be Vietnam Pro light/dark shell, QuestionPickerModal, and OnboardingWizard"
```

---

### Task 6: Implement All 6 CRM Management Modules Against Existing Repo APIs

**Files:**
- Create: `pixel-office/webview-ui/src/crm/views/OverviewDashboardView.tsx`
- Create: `pixel-office/webview-ui/src/crm/views/DepartmentsRosterView.tsx`
- Create: `pixel-office/webview-ui/src/crm/views/TasksAndGoalsView.tsx`
- Create: `pixel-office/webview-ui/src/crm/views/ApprovalsCenterView.tsx`
- Create: `pixel-office/webview-ui/src/crm/views/ReportsAndFinanceView.tsx`
- Create: `pixel-office/webview-ui/src/crm/views/KnowledgeAndSalesView.tsx`
- Create: `pixel-office/webview-ui/test/crmSixModulesViews.test.tsx`

**Interfaces:**
- Consumes: `crmApi.ts` & `CrmAppShell` props (`v4State`, `overviewData`, `onRefreshState`, `onJumpToAgentDesk(roleSlug, seatUid)`)
- Produces:
  1. `OverviewDashboardView`: 4 KPI cards, pending question banner, 10-step onboarding tracker, 6 quick commands, 07:30 4-signal checkout health, and 1-click `Sao chép lệnh báo ＠[CEO]` helper.
  2. `DepartmentsRosterView`: 6 canonical departments grouped from `GET /api/v4/roster?active_only=false` (`is_department_head` badge, module enable/disable toggle, `Lv.1..Lv.5` promote & circuit-breaker test, per-skill trust chips, `Xem bàn 2D/3D` button).
  3. `TasksAndGoalsView`: 6-line goal intake form, Kanban/Table toggle filtered by department/status, slide-over task inspector (`submit-draft`, `5×2=10` peer-review form with 3 fixes, `awaiting_ops` live URL handoff, 3h stuck scan, rendered `/media/*` campaign gallery).
  4. `ApprovalsCenterView`: 2-column Master-Detail for (a) Red-Lane `ops/DECISIONS.md` + `awaiting_ceo` tasks with live `/api/qa/verify-copy` score, inline Diff-Coaching editor (`/api/coaching/learn`), and `Duyệt / Yêu cầu sửa / Bác bỏ` + note, (b) 13 `wiki/*.md` reader (`/api/v4/wiki/page`) & approver, and (c) blind model-routing change gate (`/api/v4/model-eval/apply`).
  5. `ReportsAndFinanceView`: visual 21:00 daily summary, 22:00 SePay 3 Iron Laws reconciliation + cost entry form, per-AI ROI & hours-saved table, model tier distribution, and workspace safety audit runner.
  6. `KnowledgeAndSalesView`: bi-temporal Vietnamese memory search (`as_of`, `verified_only`) + new `VERIFIED` fact form, **Workflow Retrospective & Company Backup Hub panel** (`/api/v4/backup/{retrospective,status,config,create,sync,download}`), VietQR order generator with inline QR preview, `VN-CHAMP-BANT` lead scorer, and 8-scenario safe inbox reply drafter.

- [ ] **Step 1: Write failing Vitest integration tests covering all 6 CRM views (department grouping, 5-axis peer review, Red-Lane Copy QA + Coaching + Verdict, SePay ROI, and VietQR/Memory)**

```tsx
it('groups 16 modular roles into 6 canonical departments with head badges and zero HR timekeeping UI', () => {
  render(<DepartmentsRosterView roster={sixteenModularRoles} onRefresh={vi.fn()} onJumpToAgentDesk={vi.fn()} />);
  expect(screen.getAllByTestId(/^crm-dept-card-/)).toHaveLength(6);
  expect(screen.queryByText(/chấm công|bảng lương|nghỉ phép/i)).toBeNull();
});

it('runs Copy QA, records Diff-Coaching edit, and submits Red-Lane verdict in ApprovalsCenterView', async () => {
  render(<ApprovalsCenterView v4State={mockStateWithRedLane} onRefresh={vi.fn()} />);
  fireEvent.click(screen.getByTestId('run-copy-qa-btn'));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/qa/verify-copy', expect.anything()));
  fireEvent.click(screen.getByTestId('verdict-approve-btn'));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/decisions/verdict', expect.anything()));
});
```

- [ ] **Step 2: Run webview test to verify failure**

Run: `npm --prefix pixel-office run test:webview -- crmSixModulesViews`
Expected: FAIL (missing view modules)

- [ ] **Step 3: Implement the 6 focused view components under `pixel-office/webview-ui/src/crm/views/` and wire them into `CrmAppShell.tsx`**

Keep each view focused on its single domain, reusing `vnOfficeDrawerHelpers.ts` pure helpers (`canDisableRosterRole`, `buildOpsHandoffPayload`, `resolveSkillTrustLevel`, `summarizeModelDistribution`) to stay DRY.

- [ ] **Step 4: Run webview tests & ESLint**

Run: `npm --prefix pixel-office run test:webview -- crmSixModulesViews && npm --prefix pixel-office run lint`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add pixel-office/webview-ui/src/crm/ pixel-office/webview-ui/test/crmSixModulesViews.test.tsx
git commit -m "feat(crm-views): implement 6 visual CRM modules wired to existing AI Office APIs"
```

---

### Task 7: Phase-2 Spatial 2D/3D Integration (`CRM` / `Mini PiP` / `Full 2D-3D`), Bidirectional Desk Jump & Release Audit

**Files:**
- Create: `pixel-office/webview-ui/src/crm/spatial/SpatialPipOverlay.tsx`
- Modify: `pixel-office/webview-ui/src/vn/VnTopControlBar.tsx:10-68` (add optional `onBackToCrm?: () => void` button `"← Quản Trị CRM"`)
- Modify: `pixel-office/webview-ui/src/App.tsx:713-960` (route `crm` / `crm_pip` / `spatial`, preserve `spatial` default for `!isBrowserRuntime || isE2E || ?view=office`, wire bidirectional desk & approval/question jumps)
- Create: `pixel-office/webview-ui/test/crmSpatialIntegration.test.tsx`

**Interfaces:**
- Consumes: `CrmAppShell` (Tasks 5–6), `OfficeCanvas` & `DioramaCanvas` (`src/office/`)
- Produces:
  - Default `crm` mode in standalone browser (`0` WebGL canvas mounted until user toggles `PiP 2D/3D` or `Văn phòng 2D/3D`)
  - `SpatialPipOverlay` docking live 2D/3D `officeRegion` in bottom-right (`380×260px` collapsible/expandable) with instant `2D Pixel <-> 3D Diorama` switch
  - `jumpToRoleDesk(roleSlug, seatUid)`: switches `crm -> crm_pip` (if in `crm`), selects matching agent in `OfficeState`, and centers 2D pan / 3D orbit target on that workstation
  - Reverse jumps from 2D/3D: clicking CEO Red-Lane beacon opens CRM `approvals`; clicking an agent with a pending `AskUserQuestion` opens `QuestionPickerModal`

- [ ] **Step 1: Write failing Vitest tests for `crm` / `crm_pip` / `spatial` mode routing, E2E/VS Code backward compatibility, and bidirectional desk jump**

```tsx
it('mounts CRM shell by default in standalone browser without mounting canvas, and preserves spatial canvas when isE2E or ?view=office', () => {
  expect(resolveInitialWorkspaceLayout({ isBrowserRuntime: true, isE2E: false, search: '' })).toBe('crm');
  expect(resolveInitialWorkspaceLayout({ isBrowserRuntime: true, isE2E: true, search: '' })).toBe('spatial');
  expect(resolveInitialWorkspaceLayout({ isBrowserRuntime: true, isE2E: false, search: '?view=office' })).toBe('spatial');
  expect(resolveInitialWorkspaceLayout({ isBrowserRuntime: false, isE2E: false, search: '' })).toBe('spatial');
});

it('opens SpatialPipOverlay and selects target agent seat when Xem bàn 2D/3D is clicked in Departments view', () => {
  const onSelectAgent = vi.fn();
  render(<SpatialPipOverlay visible mode="3d" onModeChange={vi.fn()} onExpandFull={vi.fn()} onClose={vi.fn()}><div>CanvasSlot</div></SpatialPipOverlay>);
  expect(screen.getByTestId('spatial-pip-overlay')).toBeTruthy();
  expect(onSelectAgent).not.toThrow();
});
```

- [ ] **Step 2: Run webview test to verify failure**

Run: `npm --prefix pixel-office run test:webview -- crmSpatialIntegration`
Expected: FAIL (`SpatialPipOverlay` missing / `App` still mounts spatial canvas unconditionally)

- [ ] **Step 3: Implement `SpatialPipOverlay.tsx`, add `"← Quản Trị CRM"` to `VnTopControlBar.tsx`, and wire `App.tsx` mode switching + bidirectional jumps**

Rebuild production bundle (`npm --prefix pixel-office run build`) so `pixel-office/dist/webview/` contains the compiled CRM + 2D/3D bundle.

- [ ] **Step 4: Run full verification across Python, TypeScript, Templates, and Commercial `.zip` Packager**

Run:
1. `npm --prefix pixel-office test`
2. `npm --prefix pixel-office run build`
3. `.\.venv\Scripts\python.exe scripts/validate_templates.py`
4. `.\.venv\Scripts\python.exe scripts/package_release.py --dry-run`
5. `.\.venv\Scripts\python.exe -m pytest tests/test_15_crm_questions_and_channel.py tests/test_16_company_backup_and_hub_sync.py tests/test_11_wiki_sync_hook_and_audit.py tests/test_14_private_plugin_and_release_packager.py -v`
Expected: ALL PASS with `0` lint/type errors and `0` forbidden archive leaks.

- [ ] **Step 5: Commit**

```bash
git add pixel-office/webview-ui/src/ pixel-office/webview-ui/test/crmSpatialIntegration.test.tsx pixel-office/dist/
git commit -m "feat(crm-2d-3d): integrate full and Mini PiP 2D/3D living office into AI CRM portal"
```
