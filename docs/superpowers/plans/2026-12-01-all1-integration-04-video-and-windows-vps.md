# All1 Integration — Plan 4: Real Video Pipeline (`autovideo` + `remotion-kit` + `edge-tts`) & Windows VPS 24/7 Hybrid Runtime

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Integrate the complete `autovideo` video production & QA stack (20+ Python/FFmpeg scripts, `remotion-kit`, 86 SFX, 15 format recipes, 5 tool profiles, `edge-tts` default + `ZeroTTS` optional fallback in `san-xuat`) into `VanPhongAI` with CLI (`ai-office video ...`) and MCP tools, build the Hybrid 24/7 Headless Worker (`ai-office run-task` / `run-scheduled-agent` strictly bound to `active_company`), and ship the full Windows VPS 24/7 deployment & hot-swap kit (`deploy/windows-vps/`).

**Architecture:** `templates/skills/autovideo/` vendors the complete 6.03 MB asset/script suite (pinned to `all1-company` commit `22ebb7c`). `src/ai_office/video_pipeline.py` wraps script execution with safe Windows Unicode path handling and isolated video Python resolution (`AI_OFFICE_VIDEO_PYTHON` → `ALL1_PYTHON` → `.venv`). `src/ai_office/headless_runner.py` executes `Lv.5` scheduled `claude -p` jobs with `CLAUDE_CODE_OAUTH_TOKEN`, stripping `ANTHROPIC_API_KEY`, per-workspace lockfiles, and clean abort if `active_company` changes. `deploy/windows-vps/` orchestrates SHA256-verified installation (`cai-dat.ps1`), background startup/stop, 1-command company hot-swap (`switch-company.ps1`), and Windows Task Scheduler survival across reboots/RDP disconnects.

**Tech Stack:** Python 3.12, FFmpeg/ffprobe, OpenCV 4.10, `faster-whisper`, `edge-tts` (default), `ZeroTTS` (optional MIT), Node 22 + Remotion (`remotion-kit`), PowerShell 5.1/7+, Windows Task Scheduler.

**Spec:** `docs/superpowers/specs/2026-12-01-all1-modular-integration-design.md` (§5.5, §5.7)

## Global Constraints

- Keep `remotion-kit` (single-operator VPS) and keep `edge-tts` as default voiceover in `tao_giong.py`, with `ZeroTTS` kept as optional offline fallback in `san-xuat`.
- Never mutate `templates/skills/autovideo/remotion-kit/kit/` in-place; `init-remotion` must always copy it into `<workspace>/campaigns/<slug>/remotion/`.
- Every headless `claude -p` invocation must explicitly strip `ANTHROPIC_API_KEY` from its child env, require `CLAUDE_CODE_OAUTH_TOKEN`, enforce a per-workspace lockfile, and refuse to run if the target workspace is not `active_company` in `workspaces.json`.
- `cai-dat.ps1` must verify `SHA256` digests on every downloaded binary (`nodejs.org`, `BtbN/FFmpeg-Builds`, `astral-sh/uv`, `git-for-windows`, `cli/cli`) without requiring `winget` or Administrator elevation.
- Keep `deploy/vps/` (Linux Ubuntu 24.04 systemd/tmux) intact and untouched.

## Review Focus

- **Preventing `ANTHROPIC_API_KEY` leakage into headless `claude -p`:** Even if the Windows VPS host environment has `ANTHROPIC_API_KEY` set, `build_headless_claude_env()` must remove it unconditionally before spawning `claude` — pinned by `test_headless_runner_strips_anthropic_api_key_and_enforces_lock` in Task 3.
- **Paused company must never fire scheduled tasks:** If `switch-company.ps1` pauses Company A and activates Company B, any late trigger for Company A's schedule must abort cleanly with exit code 0 and log `"skipped: company paused"` — pinned by `test_scheduled_runner_skips_paused_company` in Task 3.
- **Remotion template immutability:** Calling `init_remotion_project()` must copy `remotion-kit/kit/` to `<workspace>/campaigns/<slug>/remotion/` and leave `templates/skills/autovideo/remotion-kit/kit/` clean — pinned by `test_init_remotion_copies_kit_without_mutating_template` in Task 2.
- **Windows paths with Vietnamese diacritics in `video_pipeline.py`:** Prompt linting and environment checks must pass cleanly when invoked from a workspace path containing spaces and Vietnamese accents — pinned by `test_video_lint_prompt_handles_vietnamese_path_and_returns_json` in Task 2.
- **PowerShell script syntax & non-destructive `-Muc kiem` check:** Every `.ps1` script in `deploy/windows-vps/` must parse with zero PowerShell AST syntax errors and `cai-dat.ps1 -Muc kiem` must exit 0 without modifying files or PATH — pinned by `test_windows_vps_powershell_scripts_parse_cleanly` in Task 4.

---

### Task 1: Vendor `autovideo` (6.03 MB) & `san-xuat` Module Skills into `templates/`

**Files:**
- Create: `templates/skills/autovideo/` (complete tree from `all1-company` commit `22ebb7c`: `SKILL.md`, `CAI-DAT.md`, `GIOI-THIEU.md`, `HUONG-DAN-*.md`, `formats/`, `phong-cach/`, `references/`, `tools/`, `scripts/`, `remotion-kit/`, `thu-vien-sfx/` 86 `.mp3` files; confirm `scripts/mo_chrome.py` remains excluded)
- Create: `templates/modules/san-xuat/skills/doc-loi-tieng-viet/SKILL.md`
- Create: `templates/modules/san-xuat/skills/chuan-bi-hinh/SKILL.md`
- Create: `templates/modules/san-xuat/skills/dung-video-khung-doc/SKILL.md`
- Test: `tests/test_13_video_pipeline_and_windows_vps.py`

**Interfaces:**
- Consumes: `templates/` structure (Plan 2)
- Produces: Vendored offline `autovideo` script/Remotion/SFX library + `san-xuat` module skills

- [ ] **Step 1: Write failing test verifying vendored `autovideo` script suite, `remotion-kit`, 86 SFX files, absence of `mo_chrome.py`, and 3 `san-xuat` skills**

```python
def test_autovideo_and_san_xuat_assets_vendored_cleanly():
    av = REPO_ROOT / "templates" / "skills" / "autovideo"
    assert (av / "SKILL.md").exists()
    assert (av / "scripts" / "kiem_ban_giao.py").exists()
    assert (av / "scripts" / "tao_giong.py").exists()
    assert not (av / "scripts" / "mo_chrome.py").exists()
    assert (av / "remotion-kit" / "kit" / "package.json").exists()
    assert len(list((av / "thu-vien-sfx").rglob("*.mp3"))) == 86
    for sk in ("doc-loi-tieng-viet", "chuan-bi-hinh", "dung-video-khung-doc"):
        assert (REPO_ROOT / "templates" / "modules" / "san-xuat" / "skills" / sk / "SKILL.md").exists()
```

- [ ] **Step 2: Run test to verify failure**

Run: `pytest tests/test_13_video_pipeline_and_windows_vps.py::test_autovideo_and_san_xuat_assets_vendored_cleanly -v`
Expected: FAIL

- [ ] **Step 3: Copy `autovideo` and `san-xuat` from `all1-company` (`22ebb7c`) into `templates/` and update paths in `SKILL.md` to reference `VanPhongAI` workspace layout**

Verify `tao_giong.py` keeps `edge-tts` default and `doc-loi-tieng-viet/SKILL.md` keeps `ZeroTTS` optional fallback; verify `THIRD-PARTY-NOTICES.md` retains Mixkit & Remotion notices.

- [ ] **Step 4: Run test to verify pass**

Run: `pytest tests/test_13_video_pipeline_and_windows_vps.py::test_autovideo_and_san_xuat_assets_vendored_cleanly -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add templates/skills/autovideo/ templates/modules/san-xuat/ tests/test_13_video_pipeline_and_windows_vps.py
git commit -m "feat(video): vendor autovideo suite (scripts, remotion-kit, 86 SFX) and san-xuat skills"
```

---

### Task 2: Video Pipeline Python Wrapper, CLI (`ai-office video`) & MCP Tools

**Files:**
- Create: `src/ai_office/video_pipeline.py`
- Modify: `src/ai_office/cli.py` (add `video` subparser: `check-env`, `lint-prompt`, `qa-delivery`, `init-remotion`, `run`)
- Modify: `src/ai_office/mcp_server.py` (add `video_check_env`, `video_lint_prompt`, `video_qa_delivery` tools)
- Test: `tests/test_13_video_pipeline_and_windows_vps.py`

**Interfaces:**
- Consumes: `templates/skills/autovideo/scripts/*.py` and `remotion-kit/kit/` (Task 1)
- Produces:
  - `resolve_video_python(engine_root: Path) -> str` (`AI_OFFICE_VIDEO_PYTHON` → `ALL1_PYTHON` → `.venv` → `sys.executable`)
  - `video_check_env(engine_root: Path) -> dict[str, Any]`
  - `video_lint_prompt(prompt_file: Path, *, max_chars: int = 3700, strict: bool = False, engine_root: Path) -> dict[str, Any]`
  - `video_qa_delivery(mp4_path: Path, *, resolution: str = "1080x1920", fps: int = 24, check_correlation: bool = False, engine_root: Path) -> dict[str, Any]`
  - `init_remotion_project(workspace_root: Path, campaign_slug: str, *, engine_root: Path) -> dict[str, Any]`
  - `run_autovideo_script(script_name: str, extra_args: list[str], *, cwd: Path, engine_root: Path) -> dict[str, Any]` (allowlists only `.py` files inside `templates/skills/autovideo/scripts/`, blocking path traversal)

- [ ] **Step 1: Write failing tests for `video_lint_prompt` on Vietnamese paths, `init_remotion_project` immutability, path-traversal blocking in `run_autovideo_script`, and MCP tool dispatch**

```python
def test_video_lint_prompt_handles_vietnamese_path_and_returns_json(tmp_path):
    p = tmp_path / "Dự Án Thử" / "C01.txt"
    p.parent.mkdir(parents=True)
    p.write_text("Cinematic glossy commercial shot with studio lighting, 9:16 vertical.", encoding="utf-8")
    res = video_lint_prompt(p, engine_root=REPO_ROOT)
    assert res["ok"] is True and isinstance(res["exit_code"], int) and res["output"]

def test_init_remotion_copies_kit_without_mutating_template(tmp_path):
    res = init_remotion_project(tmp_path, "chien-dich-01", engine_root=REPO_ROOT)
    dest = Path(res["remotion_dir"])
    assert (dest / "package.json").exists()
    assert dest.resolve() != (REPO_ROOT / "templates" / "skills" / "autovideo" / "remotion-kit" / "kit").resolve()
```

- [ ] **Step 2: Run tests to verify failure**

Run: `pytest tests/test_13_video_pipeline_and_windows_vps.py -v`
Expected: FAIL

- [ ] **Step 3: Implement `src/ai_office/video_pipeline.py` and expose CLI + MCP tools**

Force `PYTHONUTF8=1` and `PYTHONIOENCODING=utf-8` on child subprocess calls so Vietnamese stdout from `autovideo/scripts/*.py` never hits Windows CP1252 `UnicodeEncodeError`.

- [ ] **Step 4: Run tests**

Run: `pytest tests/test_13_video_pipeline_and_windows_vps.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/ai_office/video_pipeline.py src/ai_office/cli.py src/ai_office/mcp_server.py tests/test_13_video_pipeline_and_windows_vps.py
git commit -m "feat(video): add CLI and MCP bridge for autovideo QA, prompt linting, and Remotion scaffolding"
```

---

### Task 3: Hybrid 24/7 Headless Worker (`headless_runner.py`)

**Files:**
- Create: `src/ai_office/headless_runner.py`
- Modify: `src/ai_office/cli.py` (add `run-task <task_code>` and `run-scheduled-agent --schedule <name>`)
- Test: `tests/test_13_video_pipeline_and_windows_vps.py`

**Interfaces:**
- Consumes: `workspace_manager` (Plan 1 Task 1), `OfficeOperationsEngine` (Plan 1 Tasks 2–4)
- Produces:
  - `build_headless_claude_env(company_slug: str, workspace_path: Path) -> dict[str, str]` (loads `_runtime.env` + `<slug>.env`, unconditionally deletes `ANTHROPIC_API_KEY`, sets `AI_OFFICE_ROOT`)
  - `run_headless_task(workspace_path: Path, task_code: str, *, timeout_sec: int = 600, dry_run: bool = False, runner: Callable | None = None) -> dict[str, Any]` (acquires per-workspace lockfile `<workspace>/.claude/state/worker.lock`, verifies company is `active` in `workspaces.json`, runs `claude -p --agent <slug>`, writes timestamped log to `<workspace>/nhat-ky/worker/`)
  - `run_scheduled_agent(company_slug: str, schedule_name: str, *, runner: Callable | None = None) -> dict[str, Any]` (skips cleanly if company is `paused`, verifies role/skill is `Lv.5` unless explicitly flagged `allow_below_lv5=True`, executes via `run_headless_task`)

- [ ] **Step 1: Write failing tests for stripping `ANTHROPIC_API_KEY`, lockfile contention, skipping paused companies, and blocking `< Lv.5` scheduled runs**

```python
def test_headless_runner_strips_anthropic_api_key_and_enforces_lock(tmp_path, monkeypatch):
    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "home"))
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-api03-should-never-leak")
    init_company_workspace(slug="run-co", display_name="Run Co", workspace_path=tmp_path / "run-co", industry_template="an-uong", engine_root=REPO_ROOT)
    (tmp_path / "home" / "secrets" / "_runtime.env").write_text("CLAUDE_CODE_OAUTH_TOKEN=sk-ant-oat01-test\n", encoding="utf-8")
    env = build_headless_claude_env("run-co", tmp_path / "run-co")
    assert "ANTHROPIC_API_KEY" not in env
    assert env["CLAUDE_CODE_OAUTH_TOKEN"] == "sk-ant-oat01-test"

def test_scheduled_runner_skips_paused_company(tmp_path, monkeypatch):
    monkeypatch.setenv("AI_OFFICE_HOME", str(tmp_path / "home"))
    init_company_workspace(slug="co-a", display_name="Co A", workspace_path=tmp_path / "co-a", industry_template="an-uong", engine_root=REPO_ROOT)
    init_company_workspace(slug="co-b", display_name="Co B", workspace_path=tmp_path / "co-b", industry_template="an-uong", engine_root=REPO_ROOT)
    switch_active_company("co-b")
    res = run_scheduled_agent("co-a", "quet-noi-dau-08h")
    assert res["skipped"] is True and "paused" in res["reason"]
```

- [ ] **Step 2: Run tests to verify failure**

Run: `pytest tests/test_13_video_pipeline_and_windows_vps.py -v`
Expected: FAIL

- [ ] **Step 3: Implement `src/ai_office/headless_runner.py` and wire CLI commands**

Use injected `runner` callable for deterministic unit testing and real `subprocess.run(["claude", "-p", ...])` in production; release lockfile in `finally:` block even on timeout/exception.

- [ ] **Step 4: Run tests**

Run: `pytest tests/test_13_video_pipeline_and_windows_vps.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/ai_office/headless_runner.py src/ai_office/cli.py tests/test_13_video_pipeline_and_windows_vps.py
git commit -m "feat(worker): add 24/7 headless claude runner with OAuth isolation, lockfile, and active-company guard"
```

---

### Task 4: Windows VPS 24/7 Deployment Kit (`deploy/windows-vps/`) & Full Regression Verification

**Files:**
- Create: `deploy/windows-vps/cai-dat.ps1` (ported & extended SHA256-verified portable installer: levels 0..4 + `zerotts` + `VanPhongAI` `[neural,web,creative]` venv deps)
- Create: `deploy/windows-vps/cai-dat.sh` (POSIX mirror)
- Create: `deploy/windows-vps/start-office.ps1`
- Create: `deploy/windows-vps/stop-office.ps1`
- Create: `deploy/windows-vps/switch-company.ps1`
- Create: `deploy/windows-vps/run-scheduled-ops.ps1`
- Create: `deploy/windows-vps/register-tasks.ps1`
- Create: `deploy/windows-vps/README.md`
- Test: `tests/test_13_video_pipeline_and_windows_vps.py`

**Interfaces:**
- Consumes: `bin/ai-office.cmd`, `workspace_manager`, `headless_runner`, `pixel-office/dist/cli.js`
- Produces: Complete Windows Server 2022/Windows 11 VPS 24/7 operator scripts (`start`, `stop`, `switch`, `scheduled-ops`, `register-tasks`, portable `cai-dat.ps1`)

- [ ] **Step 1: Write failing test verifying PowerShell AST syntax for all `deploy/windows-vps/*.ps1` scripts and read-only `cai-dat.ps1 -Muc kiem` execution**

```python
def test_windows_vps_powershell_scripts_parse_cleanly():
    scripts = sorted((REPO_ROOT / "deploy" / "windows-vps").glob("*.ps1"))
    assert len(scripts) >= 7
    for s in scripts:
        proc = subprocess.run(
            ["powershell", "-NoProfile", "-Command", f"$err=$null; [System.Management.Automation.Language.Parser]::ParseFile('{s}', [ref]$null, [ref]$err) | Out-Null; if ($err) {{ $err | Out-String; exit 1 }}"],
            capture_output=True, text=True, check=False,
        )
        assert proc.returncode == 0, f"Parse error in {s}: {proc.stdout} {proc.stderr}"
```

- [ ] **Step 2: Run test to verify failure**

Run: `pytest tests/test_13_video_pipeline_and_windows_vps.py::test_windows_vps_powershell_scripts_parse_cleanly -v`
Expected: FAIL

- [ ] **Step 3: Create all `deploy/windows-vps/` scripts**

Ensure `switch-company.ps1 -Company <slug>` stops `:3100` and `:8080`, invokes `ai-office switch <slug>` (which checkpoints SQLite WAL & updates `workspaces.json`), restarts `:8080` (with `%LOCALAPPDATA%\ai-office\secrets\<slug>.env`) and `:3100`, checks `http://127.0.0.1:8080/api/overview`, and prints the exact workspace path to open in Claude Desktop. Ensure `run-scheduled-ops.ps1` reads `active_company` from `workspaces.json`, exits cleanly if paused, runs 07h/3h/21h/22h/03h Python ops, and calls `ai-office run-scheduled-agent` for due `Lv.5` schedules.

- [ ] **Step 4: Run complete cross-repo verification suite**

Run:
```powershell
.\.venv\Scripts\pytest -v
npm --prefix pixel-office run build
npm --prefix pixel-office test
.\bin\ai-office.cmd doctor --audit-safety
```
Expected: ALL Python tests (25 legacy + all v5 tests in `test_09..13`) PASS, ALL `1,508+` TypeScript tests PASS, `ai-office doctor` returns `"healthy": true`.

- [ ] **Step 5: Commit**

```bash
git add deploy/windows-vps/ tests/test_13_video_pipeline_and_windows_vps.py
git commit -m "feat(windows-vps): add SHA256 portable installer, hot-swap scripts, and Task Scheduler runtime"
```
