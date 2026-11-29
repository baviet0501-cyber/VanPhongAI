# Wave 3 (W3-1): Exact Machine-Verifiable Protocol Specifications

> **Scope & Provenance**
> 1. **Paperclip Portable Company Specification (`agentcompanies/v1` + `paperclip/v1`, Bundle `schemaVersion: 7`)** — Extracted directly from `paperclipai/companies` (`CONTRIBUTING.md`, `README.md`, `default/`, `taches-creative/`, `product-compass-consulting/`, `skills/company-creator/`) and `paperclipai/paperclip` (`docs/companies/companies-spec.md`, `server/src/services/company-portability.ts`, `server/src/services/company-skills.ts`, `server/src/services/agent-runner-selection.ts`, `server/src/services/native-runtime/provider-profile.ts`, `server/src/services/heartbeat/timer-policy.ts`, `packages/shared/src/validators/company-portability.ts`, `packages/shared/src/constants.ts`, `packages/adapters/claude-local/`).
> 2. **Claude Code `claude/channel` MCP Protocol Specification (Nov 2026)** — Extracted directly from `https://code.claude.com/docs/en/channels-reference`, `https://code.claude.com/docs/en/channels`, `https://code.claude.com/docs/en/mcp`, `https://code.claude.com/docs/en/plugins/manifest-reference`, and `anthropics/claude-plugins-official` (`telegram`, `discord`, `fakechat`).

---

# Part 1: Paperclip Portable Company Specification (`agentcompanies/v1`)

## 1.1 Canonical Package Directory Layout & Reserved Paths

A portable Paperclip company package is a directory (or GitHub repository / subdirectory / `.zip` archive) rooted at `COMPANY.md` with an optional `.paperclip.yaml` (or `.paperclip.yml`) vendor extension sidecar:

```text
<company-slug>/
├── COMPANY.md                          # REQUIRED: Package root entrypoint & company metadata
├── .paperclip.yaml                     # OPTIONAL (Recommended for Paperclip): Vendor fidelity sidecar (schema: paperclip/v1)
├── README.md                           # Human-readable overview, org chart, import command
├── LICENSE                             # SPDX license text (e.g., MIT)
├── images/
│   ├── org-chart.png                   # Auto-generated or static org chart image
│   └── company-logo.<png|jpg|svg|webp|gif> # Optional company logo referenced by .paperclip.yaml company.logoPath
├── agents/
│   └── <agent-slug>/
│       ├── AGENTS.md                   # REQUIRED per agent: YAML frontmatter + canonical system/role prompt body
│       ├── HEARTBEAT.md                # OPTIONAL: Sibling execution checklist copied into agent managed bundle ($AGENT_HOME/HEARTBEAT.md)
│       ├── SOUL.md                     # OPTIONAL: Sibling persona/voice doc ($AGENT_HOME/SOUL.md)
│       └── TOOLS.md                    # OPTIONAL: Sibling tools doc ($AGENT_HOME/TOOLS.md)
├── skills/
│   └── <skill-slug>/
│       ├── SKILL.md                    # Agent Skills-compatible skill definition (inline managed OR upstream referenced)
│       ├── references/                 # OPTIONAL: Markdown/text reference docs (kind: "reference")
│       ├── assets/                     # OPTIONAL: Static assets/templates (kind: "asset")
│       └── scripts/                    # OPTIONAL (ONLY for inline managed skills; FORBIDDEN when metadata.sources points to github/url!)
├── teams/
│   └── <team-slug>/
│       └── TEAM.md                     # OPTIONAL: Reusable org subtree metadata (used by @paperclipai/teams-catalog)
├── projects/
│   └── <project-slug>/
│       └── PROJECT.md                  # OPTIONAL: Starter project definition
├── tasks/
│   └── <task-slug>/
│       ├── TASK.md                     # OPTIONAL: Starter issue OR recurring routine (when recurring: true)
│       └── documents/<key>.md          # OPTIONAL: Issue documents (referenced in .paperclip.yaml tasks.<slug>.documents)
└── blobs/
    └── <sha256>                        # OPTIONAL: Content-addressed binary blobs for attachments & embedded /api/assets/<uuid>/content images
```

### Empirical Layout Observations Across Official `paperclipai/companies` Packages
- **`default/`** (`default/ceo/{AGENTS.md,HEARTBEAT.md,SOUL.md,TOOLS.md}` and `default/default/{AGENTS.md,HEARTBEAT.md,SOUL.md,TOOLS.md}`): Baseline role templates (not a full `COMPANY.md` package) demonstrating the multi-file `$AGENT_HOME` instruction bundle (`AGENTS.md` without frontmatter + `HEARTBEAT.md` + `SOUL.md` + `TOOLS.md`) and `para-memory-files` + `paperclip` skill conventions.
- **`taches-creative/`**: 6 agents (`ceo`, `strategy-director`, `research-lead`, `skills-architect`, `workflow-designer`, `quality-auditor`), 2 `teams/` (`strategy/TEAM.md`, `engineering/TEAM.md`), 35 referenced `skills/*/SKILL.md` pinned to a 40-char Git SHA, and minimal `.paperclip.yaml` (`schema: paperclip/v1`).
- **`product-compass-consulting/`**: 48 agents (CEO + 8 VPs/Directors + 39 specialists in a 3-tier hierarchy: `battlecard-writer` -> `reportsTo: director-gtm` -> `reportsTo: ceo` -> `reportsTo: null`), 8 `teams/*/TEAM.md` subtrees, 65 referenced `skills/*/SKILL.md`, and `skills: [paperclip]` on managers to invoke Paperclip's built-in coordination skill.
- **`agentsys-engineering/` & `donchitos-game-studio/`**: Demonstrate per-agent `claude_local` model tiering (`claude-opus-4-6`, `claude-sonnet-4-6`, `claude-haiku-4-5-20251001`) and `inputs.env` (`GH_TOKEN`) inside `.paperclip.yaml`.

---

## 1.2 CRITICAL: Paperclip Custom YAML Parser Rules (`company-portability.ts`)

> **WARNING — MACHINE-VERIFIABLE PARSER CONSTRAINTS**
> Paperclip has **two** frontmatter parsers in its codebase:
> 1. `server/src/services/company-portability.ts` (`parseFrontmatterMarkdown` / `parseYamlBlock` / `parseYamlScalar`, lines 2754–2902) — parses **`COMPANY.md`**, **`.paperclip.yaml`**, **`AGENTS.md`**, **`PROJECT.md`**, **`TASK.md`**, and scans **`SKILL.md`** during package manifest building (`buildManifestFromPackageFiles`).
> 2. `@paperclipai/shared` (`packages/shared/src/frontmatter.ts`) — used by `company-skills.ts` (`upsertImportedSkills`) when persisting `SKILL.md` into the database.
>
> Because `company-portability.ts` uses a **custom lightweight line-oriented YAML parser** (not `js-yaml`), **ALL generated YAML frontmatter and `.paperclip.yaml` files MUST obey these 6 exact lexical rules**:

1. **Exact Frontmatter Fence & Trailing Newline**:
   - Markdown frontmatter is detected via `normalized.startsWith("---\n")` and `normalized.indexOf("\n---\n", 4)` (`company-portability.ts:2889-2893`).
   - **Every Markdown file with frontmatter MUST start with `---\n` on line 1 AND have a newline `\n` immediately after the closing `---` (`\n---\n`)**, even when the Markdown body is empty! If a file ends at `---` with EOF and no trailing `\n`, `frontmatter` silently parses as `{}`!
2. **Strict 2-Space Indentation (`indentLevel + 2`)**:
   - Nested objects and nested arrays in `parseYamlBlock` (`company-portability.ts:2810, 2828, 2859`) recurse with **`indentLevel + 2`**, using spaces only (`line.match(/^ */)`). Never use tabs or 4-space indentation.
3. **NO Multiline Block Scalars (`|` or `>`) in `COMPANY.md`, `AGENTS.md`, `PROJECT.md`, `TASK.md`, or `.paperclip.yaml`**:
   - `parseYamlBlock` splits `key: value` on the first `:` and passes `remainder` to `parseYamlScalar`. Writing `description: >` or `description: |` sets `description` to the literal string `">"` or `"|"` and **silently skips** the indented continuation lines!
   - Always format strings as single-line unquoted text or JSON-escaped double-quoted strings (`"..."`). (Even in `SKILL.md`, where `company-skills.ts` supports `>`, `company-portability.ts` still scans `SKILL.md` for preview manifests — so single-line `"..."` strings are 100% compatible with both parsers.)
4. **Use Double Quotes (`"..."`), NEVER Single Quotes (`'...'`)**:
   - `parseYamlScalar` (`company-portability.ts:2754-2775`) parses `null`/`~`, `true`, `false`, `[]`, `{}`, `/^-?\d+(\.\d+)?$/`, and calls `JSON.parse()` ONLY when `trimmed` starts with `"`, `[`, or `{`. Single-quoted YAML strings like `'foo'` are returned **with literal single quotes included** (`"'foo'"`). Quote strings containing `:`, `#`, quotes, or leading/trailing spaces using standard JSON double quotes (`"TÂCHES Creative"`).
5. **NO Inline `#` Comments**:
   - `prepareYamlLines` (`company-portability.ts:2784`) only strips full-line comments where `line.trim().startsWith("#")`. Inline comments like `model: claude-opus-4-6 # primary` are parsed as part of the string value (`"claude-opus-4-6 # primary"`). Put comments on their own `# ...` lines only.
6. **Slug Normalization Algorithm (`normalizeAgentUrlKey`)**:
   - Defined in `packages/shared/src/agent-url-key.ts:10-18`:
     ```ts
     value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
     ```
   - Valid canonical slugs match `/^[a-z0-9]+(?:-[a-z0-9]+)*$/` (lowercase ASCII letters, digits, single hyphens).

---

## 1.3 `COMPANY.md` Specification

**Path**: `COMPANY.md` at package root (if missing, Paperclip throws HTTP 422 `"Company package is missing COMPANY.md"`).
**Body**: Markdown overview of the company's mission, workflow architecture, and attribution footer.

### Frontmatter Schema (`COMPANY.md`)

| Field | Required | Type | Parser / Spec Rules & Import Behavior |
| :--- | :--- | :--- | :--- |
| `name` | **Yes** (Spec) | `string` | Human-readable company name. Parser fallback if omitted: `sourceLabel.companyName ?? "Imported Company"`. On `new_company` board imports, duplicate names are suffixed `" (2)"`, `" (3)"`, etc. (`dedupeImportedCompanyName`). |
| `description` | **Yes** (Spec) | `string \| null` | Short company summary stored on `companies.description`. |
| `slug` | **Yes** (Spec) | `string` | URL-safe lowercase hyphenated slug (`/^[a-z0-9]+(?:-[a-z0-9]+)*$/`). Parser fallback: `normalizeAgentUrlKey(name) ?? "company"`. |
| `schema` | **Yes** (Spec) | `"agentcompanies/v1"` | Canonical Agent Companies specification identifier. |
| `version` | Recommended | `string` | Semver version string (e.g., `"1.0.0"`). Informational metadata. |
| `license` | Recommended | `string` | SPDX license identifier (e.g., `"MIT"`, `"Apache-2.0"`). |
| `authors` | Recommended | `Array<{ name: string; url?: string; email?: string }>` | Package authors list (e.g., `- name: Example Org`). |
| `goals` | Recommended | `string[]` | High-level company goals list in `agentcompanies/v1` packages. |
| `includes` | Optional | `Array<string \| { path: string }>` | Explicit relative paths (or GitHub URLs) to `AGENTS.md`, `PROJECT.md`, `TASK.md`, or `SKILL.md`. Local files under `agents/`, `skills/`, `projects/`, `tasks/` are discovered **implicitly** even when `includes` is omitted (`company-portability.ts:3176-3191`). |
| `homepage` | Optional | `string` | Documentation or repository URL. |
| `tags` | Optional | `string[]` | Discovery tags (e.g., `["engineering", "security"]`). |
| `requirements` | Optional | `{ secrets?: string[] }` | Human-facing hint in `agentcompanies/v1`; Paperclip runtime reads actual env inputs from `.paperclip.yaml`. |
| `metadata` | Optional | `Record<string, unknown>` | Vendor-neutral extension map (`metadata.paperclip` for inline Paperclip metadata). |
| `sources` | Optional | `SourceEntry[]` | Provenance array (same shape as Section 1.7 `sources`). |

### Verbatim Valid `COMPANY.md` Example
```markdown
---
name: "Autonomous Engineering Corp"
description: "Full-lifecycle AI engineering company with Claude Code agents and MCP bridges"
slug: autonomous-engineering-corp
schema: agentcompanies/v1
version: 1.0.0
license: MIT
authors:
  - name: "Engineering Platform Team"
goals:
  - "Deliver production-verified software autonomously with clear review gates"
  - "Maintain real-time operator visibility and human-in-the-loop governance"
---

Autonomous Engineering Corp coordinates product architecture, implementation, verification, and release management across specialized Claude Code agents.
```

---

## 1.4 `.paperclip.yaml` Vendor Extension Specification (`paperclip/v1`)

**Path**: `.paperclip.yaml` (or `.paperclip.yml`) at package root.
**Purpose**: Sidecar holding all Paperclip-specific runtime, adapter, permission, budget, workspace, env input, and routine trigger fidelity without polluting portable Markdown files.

### Top-Level Schema (`.paperclip.yaml`)

| Field | Required | Type | Default / Validation Rules |
| :--- | :--- | :--- | :--- |
| `schema` | **Yes** | `"paperclip/v1"` | Paperclip vendor extension identifier. |
| `schemaVersion` | Optional | `integer` (`1..7`) | Bundle format version. Current Paperclip exporter writes `7` (`BUNDLE_SCHEMA_VERSION = 7`). Unstamped hand-authored files default to `5` (`UNSTAMPED_BUNDLE_SCHEMA_VERSION = 5`). **Values `> 7` fail closed with HTTP 422** (`"Company package declares schemaVersion X, which was produced by a newer Paperclip"`). |
| `company` | Optional | `PaperclipCompanyExt` | Company-level Paperclip settings (see below). |
| `sidebar` | Optional | `{ agents?: string[]; projects?: string[] }` | Ordered arrays of agent slugs and project slugs for UI sidebar ordering. |
| `labels` | Optional | `Array<{ name: string; color: string }> \| Record<string, string \| { color: string }>` | Issue label definitions; missing colors default to `"#6366f1"`. |
| `blobs` | Optional | `Array<{ sha256: string; byteSize: number; contentType?: string }>` | Content-addressed binary index for `blobs/<sha256>`. Verified via SHA-256 before any DB write; mismatch throws HTTP 422. |
| `embeddedAssets` | Optional | `Array<{ assetId: string; sha256: string; contentType?: string; originalFilename?: string \| null; ownedBy?: string[] }>` | Maps `/api/assets/<uuid>/content` URLs in Markdown to `blobs/<sha256>` so imports mint fresh asset IDs and rewrite URLs. |
| `agents` | Optional | `Record<AgentSlug, PaperclipAgentExt>` | Per-agent runtime/adapter/env/permission overrides keyed by `<agent-slug>`. Agents with no overrides may be omitted. |
| `projects` | Optional | `Record<ProjectSlug, PaperclipProjectExt>` | Per-project settings, workspaces, and env inputs keyed by `<project-slug>`. |
| `tasks` | Optional | `Record<TaskSlug, PaperclipTaskExt>` | Per-task issue metadata, comments, blockers, documents, attachments keyed by `<task-slug>`. |
| `routines` | Optional | `Record<TaskSlug, PaperclipRoutineExt>` | Per-routine schedule/webhook/api triggers & policies for recurring `TASK.md` entries keyed by `<task-slug>`. |

### `company` Object in `.paperclip.yaml`
```yaml
company:
  logoPath: "images/company-logo.png"          # Must exist in package; supported MIME: image/png, image/jpeg, image/gif, image/svg+xml, image/webp
  requireBoardApprovalForNewAgents: false      # boolean (default: false)
  feedbackDataSharingEnabled: false            # boolean (default: false)
  feedbackDataSharingConsentAt: null           # ISO-8601 datetime string | null
  feedbackDataSharingConsentByUserId: null     # string | null
  feedbackDataSharingTermsVersion: null        # string | null
```

### `agents.<slug>` Object in `.paperclip.yaml`

| Field | Type | Default | Validation & Import Rules |
| :--- | :--- | :--- | :--- |
| `role` | `AgentRole` | `"agent"` / `"general"` | Overrides `AGENTS.md` `role`. Canonical `AGENT_ROLES` enum (`constants.ts:55-68`): `"ceo" \| "cto" \| "cmo" \| "cfo" \| "security" \| "engineer" \| "designer" \| "pm" \| "qa" \| "devops" \| "researcher" \| "general"`. (Org chart helper also labels `"coo"`, `"vp"`, `"manager"`, `"agent"`.) |
| `icon` | `AgentIconName` | `null` | Curated Lucide icon (`constants.ts:103-145`): `"bot" \| "cpu" \| "brain" \| "zap" \| "rocket" \| "code" \| "terminal" \| "shield" \| "eye" \| "search" \| "wrench" \| "hammer" \| "lightbulb" \| "sparkles" \| "star" \| "heart" \| "flame" \| "bug" \| "cog" \| "database" \| "globe" \| "lock" \| "mail" \| "message-square" \| "file-code" \| "git-branch" \| "package" \| "puzzle" \| "target" \| "wand" \| "atom" \| "circuit-board" \| "radar" \| "swords" \| "telescope" \| "microscope" \| "crown" \| "gem" \| "hexagon" \| "pentagon" \| "fingerprint"`. |
| `appearance` | `AgentAppearance` | `undefined` | Strict object (`agent-appearance.ts:14-20`): `{ schemaVersion: 1, characterVersion: "cap-v1", paletteId: "bubblegum-sky" \| "pink-lemonade" \| "orchid-peach" \| "coral-mint" \| "lime-lagoon" \| "arctic-blue" \| "solar-flare" \| "violet-ember" \| "deep-tide" \| "coral-current" \| "golden-hour" \| "tangerine-cobalt" \| "electric-grove" \| "flamingo-jade" \| "cherry-pop" \| "turquoise-cherry" \| "ultraviolet-tide" }`. (`customAvatarAssetId` is stripped on export/import with a warning.) Invalid shape throws Zod error! |
| `capabilities` | `string` | `null` | Short description of agent capabilities. |
| `reportsTo` | `string` | `null` | Fallback manager `<agent-slug>` if `AGENTS.md` omits `reportsTo`. |
| `reportsToExistingAgentId` | `string` (UUID) | `null` | For `existing_company` imports: attaches agent under an existing manager UUID in target company (highest precedence). |
| `reportsToExistingAgentSlug` | `string` | `null` | For `existing_company` imports: attaches agent under an existing manager slug in target company (second precedence). |
| `adapter.type` | `string` | `"process"` | Built-in `AGENT_ADAPTER_TYPES` (`constants.ts:36-52`): `"claude_local" \| "codex_local" \| "paperclip_runner" \| "cursor_cloud" \| "gemini_local" \| "grok_local" \| "hermes_gateway" \| "hermes_local" \| "kimi_local" \| "opencode_local" \| "pi_local" \| "cursor" \| "openclaw_gateway" \| "process" \| "http"`. Unknown adapter throws HTTP 422 `"Unknown adapter type"`. Note: `"process"` and `"http"` are **forbidden** in `agent_safe` imports (HTTP 403); CLI `paperclipai company import` overrides default `"process"` to `"claude_local"`. |
| `adapter.runner` | `"auto" \| "paperclip" \| "legacy"` | `"auto"` | **Validated strictly** (`company-portability.ts:3254`): any other value throws HTTP 422 `agent_runner_choice_invalid`. Controls whether Paperclip uses its native ACPX `paperclip_runner` (`"auto"` / `"paperclip"`) or the direct local adapter (`"legacy"`). |
| `adapter.config` | `Record<string, unknown>` | `{}` | Adapter-specific settings (see Section 1.6 for complete `claude_local` schema). Non-portable keys (`promptTemplate`, `bootstrapPromptTemplate`, `instructionsFilePath`, `instructionsBundleMode`, `instructionsRootPath`, `instructionsEntryFile`) are stripped on import. |
| `runtime` | `Record<string, unknown>` | `{}` | Agent `runtimeConfig`, including `heartbeat` (see Section 1.6.3). `modelProfiles` and `debug.providerTrace` are stripped on import. |
| `permissions` | `Record<string, unknown>` | `{}` | Agent permissions object: `{ canCreateAgents?: boolean, canCreateSkills?: boolean, trustPreset?: string, authorizationPolicy?: object }`. (`interactions` is omitted on export.) |
| `permissionGrants` | `Array<{ permissionKey: PermissionKey; scope?: Record<string, unknown> \| null }>` | `[]` | Principal grants applied via `access.setPrincipalPermission`. Valid `PERMISSION_KEYS`: `"agents:create" \| "agents:read" \| "agents:configure" \| "agents:suggest-changes" \| "skills:create" \| "skills:suggest-changes" \| "environments:manage" \| "tools:admin" \| "tools:manage_connections" \| "tools:manage_profiles" \| "tools:view_audit" \| "audit:view_agent_actions" \| "commentary:view" \| "tools:use" \| "tools:manage_runtime" \| "inbox:manage" \| "users:invite" \| "users:manage_permissions" \| "tasks:assign" \| "tasks:assign_scope" \| "tasks:manage_active_checkouts" \| "tasks:retry" \| "joins:approve"`. Note: every newly created imported agent is also automatically granted `"tasks:assign"` (`company-portability.ts:5842-5849`). |
| `budgetMonthlyCents` | `integer >= 0` | `0` | Monthly spend ceiling in USD cents (`Math.max(0, Math.floor(val))`). `0` = unlimited/unset. |
| `metadata` | `Record<string, unknown>` | `null` | Arbitrary agent JSON metadata. |
| `inputs.env` | `Record<EnvVarName, EnvInputSpec>` | `{}` | Portable environment variable & secret declarations (see below). |

### `inputs.env.<ENV_KEY>` Schema in `.paperclip.yaml`
```yaml
agents:
  release-engineer:
    inputs:
      env:
        GH_TOKEN:
          kind: secret                    # "secret" (default if != "plain") | "plain"
          requirement: optional           # "optional" (default if != "required") | "required"
          default: ""                     # Optional default string (never put real secrets here)
          description: "GitHub token for PR creation"
          portability: portable           # "portable" (default) | "system_dependent" (emits import warning)
```
- **Import Validation Rule**: If `requirement: required` and the caller does not supply a non-empty value in `secretValues` (keyed by `"agent:<agentSlug>:<KEY>"`, `"project:<projectSlug>:<KEY>"`, or `"<KEY>"`), Paperclip **fails closed with HTTP 422**: `"Required environment values are missing: agent:<slug>:<KEY>"` (`company-portability.ts:3729-3736`). Prefer `requirement: optional` for zero-friction template imports unless the agent literally cannot initialize without it.
- **`PATH` Exclusion**: Any `PATH` key in `env` is stripped on export because it is system-dependent.

---

## 1.5 `agents/<slug>/AGENTS.md` & Reporting Hierarchy Specification

**Path**: `agents/<slug>/AGENTS.md` (plus optional sibling Markdown files in `agents/<slug>/`, e.g., `HEARTBEAT.md`, `SOUL.md`, `TOOLS.md`).
**Body**: Canonical agent instructions. On import, Paperclip strips the YAML frontmatter from `AGENTS.md` and materializes `AGENTS.md` (body only) plus all sibling string files under `agents/<slug>/*` into the agent's managed instruction bundle (`company-portability.ts:5682-5700`).

### Frontmatter Schema (`agents/<slug>/AGENTS.md`)

| Field | Required | Type | Default / Resolution Rules |
| :--- | :--- | :--- | :--- |
| `name` | **Yes** (Recommended) | `string` | Display name of the agent (e.g., `"CEO"`, `"Strategy Director"`). Fallback: `title ?? slug`. |
| `title` | Optional | `string \| null` | Human-readable job title (e.g., `"Chief Executive Officer"`). |
| `reportsTo` | **Yes** (Convention) | `string \| null` | **Slug** of the manager agent (e.g., `ceo` or `director-gtm`), or `null` for the root CEO / top-level lead. **NOTE**: In `AGENTS.md`, `reportsTo` is ALWAYS a bare `<agent-slug>` (or `null`), **NEVER** a relative file path like `../ceo/AGENTS.md`! |
| `skills` | Optional | `string[]` | List of skill shortnames/slugs or canonical keys (e.g., `["paperclip", "code-review"]`). Deduplicated and normalized via `normalizeSkillKey`. Written to `adapterConfig.paperclipSkillSync.desiredSkills`. |
| `slug` | Optional | `string` | Explicit agent slug override. If omitted, derived from parent folder name `agents/<slug>/AGENTS.md` via `normalizeAgentUrlKey`. |
| `role` | Optional | `AgentRole` | Fallback role if `.paperclip.yaml` `agents.<slug>.role` is omitted; defaults to `"agent"`. |
| `kind` | Optional | `"agent"` | Optional; if set to anything other than `"agent"`, emits warning `"Agent markdown <path> does not declare kind: agent in frontmatter."` |

### Exact `reportsTo` Resolution Order (`company-portability.ts:3279-3281, 5883-5913`)
Reporting links are applied in a second pass after all selected agents have been created/updated:
1. `extension.reportsToExistingAgentId` (if importing into an existing company and that UUID existed pre-import)
2. `extension.reportsToExistingAgentSlug` (if importing into an existing company and that slug existed pre-import)
3. `frontmatter.reportsTo ?? extension.reportsTo` — resolved first against newly imported `importedSlugToAgentId.get(managerSlug)`, then against `existingSlugToAgentId.get(managerSlug)`.
4. Self-references (`managerId === agentId`) are ignored; missing managers emit a non-fatal warning and leave `reportsTo = null`.

---

## 1.6 `claude_local` Adapter Configuration & Heartbeat Specification

### 1.6.1 Critical `runner` Architecture for `claude_local`
When `.paperclip.yaml` declares `adapter.type: claude_local`, Paperclip's `resolveNewAgentRunnerForCompany` (`server/src/services/agent-runner-selection.ts:146-326`) routes the agent into one of **two execution modes** based on `adapter.runner`:

| Mode | `.paperclip.yaml` Declaration | Effective DB `adapterType` | Supported `adapter.config` Keys | Rejected `adapter.config` Keys (Throws HTTP 422!) |
| :--- | :--- | :--- | :--- | :--- |
| **Mode A: Auto / Native Paperclip Runner** *(Default on qualified Linux glibc / macOS hosts)* | `type: claude_local`<br>`runner: auto` *(or omitted, or `paperclip`)* | Converted to `"paperclip_runner"` with `{ provider: "acpx", acpxAgent: "claude" }` | `model` (`string`, e.g. `"claude-opus-4-6"`, `"claude-sonnet-4-6"`, `"claude-haiku-4-5-20251001"`), `effort` / `reasoningEffort` / `modelReasoningEffort` (`"low" \| "medium" \| "high" \| "xhigh" \| "max"`), `acpxPermissionMode` (`"approve-all" \| "approve-paperclip" \| "approve-reads" \| "deny-all"`), `permissionMode` / `acpPermissionMode` (`"approve-all" \| "approve-reads" \| "deny-all"`), `homeMode` (`"isolated" \| "preconfigured"`), `lifecycleMode` (`"per_turn" \| "warm"`), `timeoutSec`, `graceSec` | **HTTP 422 `agent_runner_config_incompatible` if set**: `extraArgs`, `args`, `chrome: true`, `maxTurnsPerRun` (any non-0 value!), `agentCommand`, `stateDir`, `warmHandleIdleMs`, `filesystemScope`, `filesystemExtraPaths`, `filesystemSandboxCommand`, `networkScope`, `networkAllowlist`, `command` (if `!= "claude"`), `mode` (if `!= "persistent"`), `dangerouslySkipPermissions: false`, `nonInteractivePermissions` (if `!= "deny"`) |
| **Mode B: Legacy Direct `claude_local` Adapter** *(Direct `claude` CLI or `claude-agent-acp` subprocess)* | `type: claude_local`<br>`runner: legacy` | Remains `"claude_local"` | **All CLI & ACP keys**: `engine` (`"auto" \| "cli" \| "acp"`), `model` (`string`), `effort` (`string` -> `--effort`), `chrome` (`boolean` -> `--chrome`), `dangerouslySkipPermissions` (`boolean`, default `true` -> `--dangerously-skip-permissions`), `maxTurnsPerRun` (`number`, default `1000` -> `--max-turns`), `timeoutSec` (`number`, default `0`), `graceSec` (`number`, default `15`), `command` (`string`, default `"claude"`), `extraArgs` (`string[]`, appended verbatim to `claude` CLI args in `engine: "cli"`), `agentCommand` (ACP binary override), `mode` (`"persistent" \| "oneshot"`), `nonInteractivePermissions` (`"deny" \| "fail"`), `stateDir`, `warmHandleIdleMs` (`number`, default `0`), `workspaceStrategy` (`{ type: "git_worktree", baseRef?, branchTemplate?, worktreeParentDir? }`), `workspaceRuntime` (`{ services: [...] }`), `filesystemScope`, `filesystemExtraPaths`, `filesystemSandboxCommand`, `networkScope`, `networkAllowlist` | Only rejects if `acpxPermissionMode` != `"approve-all"` or `lifecycleMode` != `"per_turn"` when converting from native |

> **Design Takeaway**:
> - For standard portable Paperclip agents, specify **only** `type: claude_local` and `config: { model: "claude-opus-4-6" }` (or `"claude-sonnet-4-6"` / `"claude-haiku-4-5-20251001"`). That imports cleanly on **both** `runner: auto` (Paperclip Runner) and `runner: legacy`!
> - If an agent specifically requires direct `claude` CLI execution (`engine: "cli"`), `extraArgs`, `maxTurnsPerRun`, `chrome: true`, or **unscoped timer heartbeats** (`supportsUnscopedHeartbeat` requires `adapterType !== "paperclip_runner"`!), explicitly set `runner: legacy` under `adapter:`!

### 1.6.2 Export-Pruned Default Rules for `claude_local`
On export (`ADAPTER_DEFAULT_RULES_BY_TYPE.claude_local`, `company-portability.ts:834-838`), Paperclip strips default values to keep `.paperclip.yaml` minimal:
- `timeoutSec: 0`, `graceSec: 15`, `maxTurnsPerRun: 1000`, and any `false` booleans.
- Absolute binary paths in `command` (e.g., `/usr/local/bin/claude`) are stripped on export with a system-dependent warning.

### 1.6.3 Heartbeat Configuration (`agents.<slug>.runtime.heartbeat` in `.paperclip.yaml`)
Validated by `heartbeatTimerPolicyIsWellFormed` and parsed by `parseHeartbeatPolicy` (`server/src/services/heartbeat/timer-policy.ts:36-84`):

| Field | Type | Runtime Default | Export Default Rule | Validation & Import Sanitization Rules |
| :--- | :--- | :--- | :--- | :--- |
| `enabled` | `boolean` | `false` | Dropped when `false` | Must be `boolean` if present. **CRITICAL**: `sanitizeImportedAgentRuntimeConfig` (`company-portability.ts:1340`) **forces `heartbeat.enabled = false` on every import** as a safety gate! Operators enable timer heartbeats post-import (or use `routines` with `cronExpression` for scheduled work). |
| `intervalSec` | `number >= 0` | `0` (`0` = timer inactive) | Pruned if `3600` | Finite non-negative number (seconds between timer wakes, e.g., `600`, `1800`, `3600`). Note: unscoped timer heartbeats only run when `adapterType !== "paperclip_runner"` (`heartbeat-policy.ts:11`). |
| `cooldownSec` | `number >= 0` | `10` | Pruned if `10` | Minimum cooldown seconds between consecutive runs. |
| `wakeOnDemand` | `boolean` | `true` | Pruned if `true` | Enables non-timer wakes (task assignments, comments, mentions, manual wakes, automations). Fallback chain: `wakeOnDemand ?? wakeOnAssignment ?? wakeOnOnDemand ?? wakeOnAutomation ?? true`. |
| `wakeOnAssignment` | `boolean` | `true` | Pruned if `true` | Legacy/granular boolean fallback for `wakeOnDemand`. |
| `wakeOnOnDemand` | `boolean` | `true` | Pruned if `true` | Legacy/granular boolean fallback for `wakeOnDemand`. |
| `wakeOnAutomation` | `boolean` | `true` | Pruned if `true` | Legacy/granular boolean fallback for `wakeOnDemand`. |
| `skipTimerWhenNoActionableWork` | `boolean` | `false` | Dropped when `false` | Aliases: `requireActionableTimerWork`, `issueOnlyTimer`. When `true`, skips timer wakes unless agent has `todo` or `in_progress` issues. |
| `maxConcurrentRuns` | `number` (`1..50`) | `20` | Pruned if `20` | Floored and clamped to `[1, 50]`. Initialized to `20` (`AGENT_DEFAULT_MAX_CONCURRENT_RUNS`) on import if omitted. |
| `maxDailyRuns` | `number >= 0` | `null` | Omitted if `null` | Aliases: `dailyRunLimit`, `dailyRunCap`, `maxRunsPerDay`. Per-UTC-day heartbeat run cap. |
| `maxDailyCostCents` | `number >= 0` | `null` | Omitted if `null` | Aliases: `dailyCostCentsLimit`, `dailySpendCentsLimit`, `dailyBudgetCents`. Per-UTC-day cost cap in cents. |

---

## 1.7 `skills/<slug>/SKILL.md` Specification & Security Validation Rules

**Path**: `skills/<slug>/SKILL.md` (plus optional `references/`, `assets/`, `scripts/` subdirectories).
**Compatibility**: 100% Agent Skills (`skills.sh`) compatible; Paperclip extensions live under `metadata`.

### Frontmatter Schema (`skills/<slug>/SKILL.md`)

| Field | Required | Type | Parser / Validation Rules |
| :--- | :--- | :--- | :--- |
| `name` | **Yes** | `string` | Skill name (usually matches `<slug>`, e.g., `competitive-battlecard`). |
| `description` | **Yes** (Recommended) | `string` | When and how to invoke the skill. **Use a single-line double-quoted string** so both `company-portability.ts` and `company-skills.ts` parse it identically. |
| `slug` | Optional | `string` | Explicit slug override; defaults to `normalizeSkillSlug(name) ?? <folder-name>`. |
| `key` / `skillKey` | Optional | `string` | Optional canonical key (`<owner>/<repo>/<slug>` or `<slug>`). **Reserved prefix**: `paperclipai/paperclip/*` is rejected with HTTP 422 unless `metadata.sourceKind === "paperclip_bundled"`. |
| `allowed-tools` | Optional | `string[]` | Agent Skills tool allowlist (e.g., `["Read", "Grep", "Bash"]`). Preserved in Markdown. |
| `categories` / `tags` | Optional | `string[]` | Indexed into Paperclip's Skills Studio categories (`readSkillStoreMetadata`). |
| `tagline` / `summary` | Optional | `string` (max 120) | Short Skills Studio subtitle. |
| `author` / `authorName` | Optional | `string` (max 200) | Author display name. |
| `homepage` / `homepageUrl` | Optional | `string` (max 2000) | Skill homepage URL. |
| `icon` / `iconUrl` | Optional | `string` (max 2000) | Skill icon name or URL. |
| `color` | Optional | `string` (max 64) | Accent color (e.g., `"#6366f1"`). |
| `metadata.paperclip` | Optional | `Record<string, unknown>` | Paperclip-specific skill metadata (e.g., `{ tags: ["engineering"], skillKey: "..." }`). |
| `metadata.sources` | Conditional | `SkillSourceEntry[]` | **Omit** for inline company-authored skills (`sourceType: "managed"`). **Include** when referencing an upstream GitHub/URL skill (`sourceType: "github" \| "url"`). |

### CRITICAL Skill Import Validation Rules (`company-skills.ts:301-341, 750-793`)
1. **Inline Managed Skills (`metadata.sources` omitted -> `sourceType: "managed"`)**:
   - Stored directly from the package files (`SKILL.md`, `references/*`, `assets/*`, and even `scripts/*.py` or `scripts/*.sh`).
   - `assertImportedSkillSourceAllowed` ONLY blocks `scripts_executables` when `sourceType` is in `EXTERNAL_SKILL_SOURCE_TYPES` (`"github"`, `"skills_sh"`, `"url"`). Thus inline managed skills **can** ship helper scripts if needed!
2. **External Referenced Skills (`metadata.sources` has `kind: "github-file" | "github-dir" | "url"`)**:
   - **Rule A (40-Hex Pinned Commit Required)**: For `github-file` and `github-dir`, `commit` **MUST** match `/^[0-9a-f]{40}$/i`. Branch names like `"main"` or `"HEAD"` fail closed with **HTTP 422 `unpinned_external_source`**!
   - **Rule B (No Executable Scripts Allowed)**: If any file in that skill's directory ends in `.sh`, `.bash`, `.js`, `.mjs`, `.cjs`, `.ts`, `.py`, `.rb`, or lives under `scripts/`, `deriveTrustLevel` sets `trustLevel = "scripts_executables"` and Paperclip fails closed with **HTTP 422 `scripts_executables_blocked`**!
3. **Built-in Paperclip Skills (`paperclip`, `para-memory-files`, `paperclip-create-agent`)**:
   - Agents may list `paperclip` in `AGENTS.md` `skills: [paperclip]` without shipping `skills/paperclip/SKILL.md`; Paperclip resolves it against the company's built-in bundled skill library at runtime (emitting only a benign preview warning that `paperclip` is not in the package files).

### Verbatim `SKILL.md` Examples (Inline Managed vs. GitHub Referenced)
```markdown
---
name: sprint-verification
description: "Run deterministic build, typecheck, and test verification before closing any engineering task"
categories:
  - engineering
  - qa
---

# Sprint Verification Skill

1. Run repository typecheck and test suites.
2. Attach verification command outputs to the Paperclip task comment before transitioning status to `in_review` or `done`.
```

```markdown
---
name: competitive-battlecard
description: "Create sales-ready competitive battlecards comparing your product against a specific competitor"
metadata:
  sources:
    - kind: github-file
      repo: phuryn/pm-skills
      path: pm-go-to-market/skills/competitive-battlecard/SKILL.md
      commit: 36ccefdc6c2e00d7c0c12cb0a52bf93e8ec50da4
      attribution: "Pawel Huryn"
      license: MIT
      usage: referenced
---

Create sales-ready competitive battlecards comparing your product against a specific competitor.
```

---

## 1.8 `TEAM.md`, `PROJECT.md`, `TASK.md`, & `routines` Schemas

### `teams/<slug>/TEAM.md` (Reusable Org Subtree)
```yaml
---
name: Strategy
description: "Thinking frameworks and research -- mental models, structured research, and strategic analysis"
schema: agentcompanies/v1
slug: strategy
manager: ../../agents/strategy-director/AGENTS.md
includes:
  - ../../agents/research-lead/AGENTS.md
  - ../../skills/consider-10-10-10/SKILL.md
tags:
  - strategy
---
```
*(Note: Full company imports via `company-portability.ts` wire hierarchy from `AGENTS.md` `reportsTo`; `TEAM.md` is used by `@paperclipai/teams-catalog` for modular subtree installation where `slug` must match `/^[a-z0-9]+(?:-[a-z0-9]+)*$/` and files must be `<= 1 MiB`.)*

### `projects/<slug>/PROJECT.md` + `.paperclip.yaml` `projects.<slug>`
```markdown
---
name: "Platform Launch"
description: "Core repository and launch milestones"
owner: cto
---

Core repository and launch milestones.
```
With optional `.paperclip.yaml` entry:
```yaml
projects:
  platform-launch:
    leadAgentSlug: cto
    status: in_progress                  # backlog | planned | in_progress | completed | cancelled (invalid -> "backlog")
    color: "#6366f1"
    icon: rocket                        # Must be in PROJECT_ICON_NAMES (invalid -> null)
    targetDate: "2026-12-31"
    workspaces:
      main-repo:
        name: "main-repo"
        sourceType: git
        repoUrl: "https://github.com/example/repo"
        defaultRef: main
        isPrimary: true
```
*(Note: In `agent_safe` import mode, `executionWorkspacePolicy`, `workspace.setupCommand`, and `workspace.cleanupCommand` are rejected with preview errors; in `board_full` mode — used by CLI/Board UI — they are permitted.)*

### `tasks/<slug>/TASK.md` + `.paperclip.yaml` `tasks.<slug>` & `routines.<slug>`
- **Always place tasks in top-level `tasks/<slug>/TASK.md`** (never nested inside `projects/`).
- **One-time starter issue**: `recurring` omitted or `false`. Valid `status` in `.paperclip.yaml` `tasks.<slug>.status`: `"backlog" | "todo" | "in_progress" | "in_review" | "done" | "blocked" | "cancelled"` (if `in_progress` has no resolvable active assignee, downgraded to `"todo"`). Valid `priority`: `"critical" | "high" | "medium" | "low"` (default `"medium"`).
- **Recurring routine**: Set `recurring: true` in `TASK.md` frontmatter and configure triggers under `.paperclip.yaml` `routines.<slug>`:
```markdown
---
name: "Monday Architecture Review"
project: platform-launch
assignee: cto
recurring: true
---

Review open pull requests, architectural drift, and test health every Monday morning.
```
```yaml
routines:
  monday-architecture-review:
    status: active                      # "active" | "paused" | "archived" (default: "active"; paused if pauseAutomations: true or no assignee)
    priority: high                      # "critical" | "high" | "medium" | "low" (default: "medium")
    concurrencyPolicy: coalesce_if_active # "coalesce_if_active" | "always_enqueue" | "skip_if_active"
    catchUpPolicy: skip_missed          # "skip_missed" | "enqueue_missed_with_cap"
    variables:
      - name: targetBranch
        label: "Target Branch"
        type: text                      # "text" | "textarea" | "number" | "boolean" | "select"
        defaultValue: "main"
        required: true
    triggers:
      - kind: schedule                  # "schedule" | "webhook" | "api" (agent_safe mode only allows "schedule")
        label: "Weekly Monday 9am"
        enabled: true
        cronExpression: "0 9 * * 1"     # Validated by validateCron() on preview/import!
        timezone: "America/Chicago"
```

### Complete `.paperclip.yaml` Reference Example
```yaml
schema: paperclip/v1
schemaVersion: 7
company:
  requireBoardApprovalForNewAgents: false
sidebar:
  agents:
    - ceo
    - cto
    - staff-engineer
agents:
  ceo:
    role: ceo
    icon: crown
    capabilities: "Executive orchestration, roadmap prioritization, and cross-team delegation"
    adapter:
      type: claude_local
      config:
        model: claude-opus-4-6
    permissions:
      canCreateAgents: true
      canCreateSkills: true
    budgetMonthlyCents: 50000
  cto:
    role: cto
    icon: cpu
    capabilities: "System architecture, technical specifications, and code review"
    adapter:
      type: claude_local
      config:
        model: claude-opus-4-6
    inputs:
      env:
        GH_TOKEN:
          kind: secret
          requirement: optional
          description: "GitHub token for repository inspection and PR reviews"
  staff-engineer:
    role: engineer
    icon: terminal
    capabilities: "Full-stack implementation, automated testing, and MCP integration"
    adapter:
      type: claude_local
      runner: legacy
      config:
        engine: cli
        model: claude-sonnet-4-6
        dangerouslySkipPermissions: true
    runtime:
      heartbeat:
        intervalSec: 1800
        wakeOnDemand: true
        skipTimerWhenNoActionableWork: true
        maxConcurrentRuns: 4
```

---

# Part 2: Official Claude Code `claude/channel` MCP Protocol Specification (Nov 2026)

## 2.1 Architecture, Transport, CLI Flags & Runtime Constraints

A **Claude Code Channel** is a local **Model Context Protocol (MCP)** server spawned by Claude Code as a subprocess over **`stdio`** (newline-delimited JSON-RPC 2.0 on `stdin`/`stdout`; diagnostics on `stderr` ONLY).

### Critical Protocol & Runtime Rules (Verified Nov 2026 Docs)
1. **CRITICAL — MCP Protocol Version Negotiation (`2026-07-28` Exclusion Rule)**:
   - Per `https://code.claude.com/docs/en/mcp` (*MCP client runtimes*) and `https://code.claude.com/docs/en/channels` (*Restrict which channel plugins can run*):
     > *"Claude Code connects to MCP servers through one of two client runtimes. The v1 runtime is built on MCP TypeScript SDK 1.x. The v2 runtime is the same code on MCP TypeScript SDK 2.0, which adds MCP protocol revision `2026-07-28`. ... On the v2 MCP client runtime, a channel can also fail to register because **Claude Code doesn't register a channel server that negotiates protocol revision `2026-07-28`**, because that revision can't carry channel messages."*
   - **Mandatory Python Server Rule**: When Claude Code sends `initialize` proposing `params.protocolVersion: "2026-07-28"`, a Python MCP Channel Server **MUST NOT** echo `"2026-07-28"`! It **MUST** negotiate an MCP 1.x protocol revision — specifically **`"2025-06-18"`**, **`"2025-03-26"`**, or **`"2024-11-05"`** (standard MCP Python SDK 1.x revisions) — so Claude Code connects to it using the v1 channel-capable transport!
2. **Minimum Claude Code Versions & Authentication**:
   - Channels require Claude Code **v2.1.80+** (`claude.ai` login) or **v2.1.128+** (Anthropic Console API key). Not supported on Bedrock, Vertex/Google Cloud Agent Platform, or Microsoft Foundry.
   - Sanitized permission previews require **v2.1.211+**; permission relay gating, credential masking (`[REDACTED]`), and `false` capability opt-out require **v2.1.234+**.
3. **CLI Registration & Research Preview Allowlist Bypass**:
   - Defining a server in `.mcp.json` or `~/.claude.json` is **NOT** sufficient to activate event push — the user must also opt the channel into the session at launch:
     - Approved official/org-allowlisted plugin:
       ```bash
       claude --channels plugin:<plugin-name>@<marketplace>
       ```
     - Custom / local development channel (bypasses research-preview plugin allowlist in **interactive** sessions; ignored if combined with `-p` non-interactive mode or Agent SDK!):
       ```bash
       # Bare .mcp.json server entry named "paperclip-bridge":
       claude --dangerously-load-development-channels server:paperclip-bridge

       # Local plugin wrapper:
       claude --dangerously-load-development-channels plugin:paperclip-bridge@local
       ```
     - For headless/unattended operation without `--dangerously-load-development-channels` (e.g., Team/Enterprise orgs), an admin sets Managed Settings:
       ```json
       {
         "channelsEnabled": true,
         "allowedChannelPlugins": [
           { "marketplace": "your-org-marketplace", "plugin": "paperclip-bridge" }
         ]
       }
       ```
       and launches `claude --channels plugin:paperclip-bridge@your-org-marketplace`.
4. **Spawned Process Environment & Shutdown Signals (`https://code.claude.com/docs/en/mcp`)**:
   - Claude Code injects `CLAUDE_PROJECT_DIR` (project root) into every stdio server's `os.environ` (plus `CLAUDE_PLUGIN_ROOT` and `CLAUDE_PLUGIN_DATA` when packaged as a plugin).
   - **Shutdown sequence on Linux/macOS**: Claude Code sends `SIGINT` -> waits **100 ms** -> sends `SIGTERM` -> waits **400 ms** -> sends `SIGKILL`. Channel servers must flush state/close sockets within `< 100 ms` on `SIGINT`/`SIGTERM`.

---

## 2.2 JSON-RPC `initialize` Handshake & Capability Declaration

### Server Constructor Options Table (`https://code.claude.com/docs/en/channels-reference`)

| Field in `InitializeResult` | Type | Requirement | Exact Semantics |
| :--- | :--- | :--- | :--- |
| `capabilities.experimental["claude/channel"]` | `{}` (`object`) | **Required** | **Always `{}`**. Presence tells Claude Code this MCP server is a channel and registers the `notifications/claude/channel` listener. |
| `capabilities.experimental["claude/channel/permission"]` | `{}` (`object`) or `false` | Optional | Set to **`{}`** to opt in to remote tool-approval permission relay (`notifications/claude/channel/permission_request`). Omit key (preferred) or set `false` to opt out (note: before Claude Code v2.1.234, `false` was treated as declared, so **omit the key entirely** when opting out!). |
| `capabilities.tools` | `{}` (`object`) | Required for two-way | Standard MCP tools capability (`{}`). Omit for one-way webhook/alert channels. |
| `instructions` | `string` | Recommended | Delivered directly into Claude's system context when the server connects. Must explain what `<channel source="..." ...>` attributes arrive, whether to reply, which tool (`reply`) to call, and which tag attribute (e.g. `chat_id`) to pass back. |

### Exact Wire JSON-RPC 2.0 `initialize` Exchange (stdin / stdout)

**1. Claude Code -> Channel Server (`stdin`)**:
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "initialize",
  "params": {
    "protocolVersion": "2026-07-28",
    "capabilities": {
      "roots": { "listChanged": true }
    },
    "clientInfo": {
      "name": "claude-code",
      "version": "2.1.328"
    }
  }
}
```

**2. Channel Server -> Claude Code (`stdout`)** *(Note `protocolVersion` negotiated to `"2025-03-26"` / `"2024-11-05"`, NOT `"2026-07-28"`!)*:
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "protocolVersion": "2025-03-26",
    "capabilities": {
      "experimental": {
        "claude/channel": {},
        "claude/channel/permission": {}
      },
      "tools": {}
    },
    "serverInfo": {
      "name": "paperclip-channel",
      "version": "0.1.0"
    },
    "instructions": "Messages arrive as <channel source=\"paperclip-channel\" chat_id=\"...\" message_id=\"...\" sender_id=\"...\">. Always send visible responses back using the reply tool, passing the chat_id from the inbound <channel> tag."
  }
}
```

**3. Claude Code -> Channel Server (`stdin`)**:
```json
{
  "jsonrpc": "2.0",
  "method": "notifications/initialized"
}
```
*(Wait until `notifications/initialized` is received — or after MCP transport handshake completes — before emitting `notifications/claude/channel` events.)*

---

## 2.3 Inbound Event Notification: `notifications/claude/channel`

Direction: **Channel Server -> Claude Code (`stdout`)** (JSON-RPC 2.0 Notification — **MUST NOT** include an `"id"` field).

### Payload Schema (`params`)

| Field | Required | Type | Exact Validation & Rendering Rules |
| :--- | :--- | :--- | :--- |
| `content` | **Yes** | `string` | The event body text. Injected inside `<channel ...>\n{content}\n</channel>` in Claude's conversation context. |
| `meta` | Optional | `Record<string, string>` | Key-value string map rendered as XML attributes on `<channel>`. **STRICT KEY RULE**: Keys **MUST** be valid identifiers containing **ASCII letters, digits, and underscores ONLY (`^[A-Za-z0-9_]+$`)**! Keys containing hyphens (`-`), spaces, dots, or colons are **silently dropped** by Claude Code! Values **MUST** be strings (`typeof v === "string"`). Note: `source` is reserved/set automatically by Claude Code from the server's configured name (`"<server>"` for `.mcp.json`, or `"plugin:<plugin>:<server>"` for plugins). |

### TypeScript / Zod Schema (Verbatim Contract)
```ts
const ChannelNotificationSchema = z.object({
  jsonrpc: z.literal("2.0"),
  method: z.literal("notifications/claude/channel"),
  params: z.object({
    content: z.string(),
    meta: z.record(
      z.string().regex(/^[A-Za-z0-9_]+$/),
      z.string(),
    ).optional(),
  }),
});
```

### Exact Wire JSON-RPC 2.0 Example (`stdout`)
```json
{
  "jsonrpc": "2.0",
  "method": "notifications/claude/channel",
  "params": {
    "content": "Task PAP-42 assigned: Fix race condition in webhook retry worker",
    "meta": {
      "chat_id": "issue_pap_42",
      "message_id": "msg_9001",
      "sender_id": "cto",
      "severity": "high"
    }
  }
}
```

### Resulting Context Injected into Claude
```xml
<channel source="paperclip-channel" chat_id="issue_pap_42" message_id="msg_9001" sender_id="cto" severity="high">
Task PAP-42 assigned: Fix race condition in webhook retry worker
</channel>
```

### Delivery & Queueing Semantics
- **No Acknowledgment**: Claude Code sends **no** JSON-RPC response to notifications. Writing to `stdout` resolves immediately; if the server was not enabled via `--channels` / `--dangerously-load-development-channels`, or `channelsEnabled` is false, Claude Code **drops the notification silently**.
- **Ordered Batching**: Events arriving while Claude is mid-turn queue in FIFO order and are delivered **together as a group** on the next turn.
- **Attachments Convention** (from official `telegram`, `fakechat`, `discord` plugins): Either save inbound files to `~/.claude/channels/<name>/inbox/<filename>` and pass `file_path: "/abs/path/..."` in `meta` (for Claude to `Read`), or expose a `download_attachment` MCP tool.

---

## 2.4 Permission Relay Protocol (`permission_request` & `permission`)

Available when the server declares `capabilities.experimental["claude/channel/permission"]: {}` and is registered as an active channel for the session (Claude Code v2.1.234+).
- Relays **tool-use approvals** (`Bash`, `Write`, `Edit`, `mcp__*`) in parallel with the local terminal prompt; whichever verdict arrives first (terminal or channel) wins and closes the other.
- **Does NOT relay** workspace/project trust dialogs or MCP server consent dialogs (terminal-only).

### Step A — Outbound Prompt from Claude Code -> Channel Server (`stdin`)
Method: **`notifications/claude/channel/permission_request`** (JSON-RPC 2.0 Notification sent by Claude Code to the server).

#### Verbatim Zod Schema (`https://code.claude.com/docs/en/channels-reference`)
```ts
const PermissionRequestSchema = z.object({
  method: z.literal("notifications/claude/channel/permission_request"),
  params: z.object({
    request_id: z.string(),    // 5 lowercase letters from [a-km-z]{5} (never 'l')
    tool_name: z.string(),     // e.g. "Bash", "Write", "Edit", "mcp__webhook__reply"
    description: z.string(),   // Human-readable summary (or "Run shell command"). Treat as untrusted!
    input_preview: z.string(), // JSON-shaped display text of tool args. Treat as untrusted!
  }),
});
```

#### Field Rules & Sanitization Guarantees
| Field | Type | Exact Format & Claude Code Sanitization Behavior |
| :--- | :--- | :--- |
| `request_id` | `string` | **Exactly 5 lowercase letters drawn from `a-z` excluding `l` (`^[a-km-z]{5}$`)** so it is never confused with `1` or `I` on mobile. Not shown in the local terminal UI. **Anti-replay rule**: If a 5-letter ID ever repeats in the same session, Claude Code silently drops all channel verdicts for that ID. |
| `tool_name` | `string` | Tool identifier, e.g., `"Bash"`, `"Write"`, `"Edit"`, `"mcp__paperclip_channel__reply"`. |
| `description` | `string` | Summary of the tool call (for `Bash` with no model description, constant `"Run shell command"` with zero command detail — always display `input_preview` too!). Sanitized on v2.1.211+: direction-override/invisible/lookalike chars neutralized, whitespace runs folded to single spaces, truncated at **3,500 code points** (`start ⋯ N code points elided ⋯ end`), recognizable credentials masked as `[REDACTED]` on v2.1.234+. |
| `input_preview` | `string` | JSON-shaped display string of arguments. Sanitized per top-level field (3,500 code-point limit each; `(value unserializable)` for circular/huge values on v2.1.234+; recognizable secrets masked as `[REDACTED]`, though shell syntax/paths/URLs are never masked). |

#### Exact Wire JSON-RPC 2.0 Example (`stdin`, Claude Code -> Server)
```json
{
  "jsonrpc": "2.0",
  "method": "notifications/claude/channel/permission_request",
  "params": {
    "request_id": "xkqzv",
    "tool_name": "Bash",
    "description": "Run pytest suite",
    "input_preview": "{\"command\": \"pytest -q tests/\"}"
  }
}
```

### Step B — Inbound Verdict from Channel Server -> Claude Code (`stdout`)
Method: **`notifications/claude/channel/permission`** (JSON-RPC 2.0 Notification sent by the server back to Claude Code).

#### Payload Schema (`params`)
| Field | Required | Type | Exact Rules |
| :--- | :--- | :--- | :--- |
| `request_id` | **Yes** | `string` (`^[a-km-z]{5}$`) | Must match an currently open `permission_request` ID issued by Claude Code in this session (normalize to `.toLowerCase()`!). Unknown/closed/repeated IDs are silently dropped. |
| `behavior` | **Yes** | `"allow" \| "deny"` | `"allow"` approves this single tool invocation; `"deny"` rejects it. Neither affects future calls. |

#### Official Reply Interception Regex (`channels-reference`)
Before forwarding an inbound authenticated user message as `notifications/claude/channel`, test against:
```ts
const PERMISSION_REPLY_RE = /^\s*(y|yes|n|no)\s+([a-km-z]{5})\s*$/i;
```
*(In Python: `PERMISSION_REPLY_RE = re.compile(r"^\s*(y|yes|n|no)\s+([a-km-z]{5})\s*$", re.IGNORECASE)`.)*
If matched, emit `notifications/claude/channel/permission` and **do NOT** emit `notifications/claude/channel`:

#### Exact Wire JSON-RPC 2.0 Example (`stdout`, Server -> Claude Code)
```json
{
  "jsonrpc": "2.0",
  "method": "notifications/claude/channel/permission",
  "params": {
    "request_id": "xkqzv",
    "behavior": "allow"
  }
}
```

---

## 2.5 Standard & Extended Channel MCP Tool Definitions (`tools/list` & `tools/call`)

Channel tools use standard MCP `tools/list` and `tools/call` JSON-RPC methods. Claude Code namespaces MCP tools in the model as `mcp__<server_name>__<tool_name>`.

### 1. Minimal Canonical `reply` Tool (`channels-reference`)
```json
{
  "name": "reply",
  "description": "Send a message back over this channel",
  "inputSchema": {
    "type": "object",
    "properties": {
      "chat_id": {
        "type": "string",
        "description": "The conversation to reply in"
      },
      "text": {
        "type": "string",
        "description": "The message to send"
      }
    },
    "required": ["chat_id", "text"]
  }
}
```

### 2. Full Production `reply`, `edit_message`, & `react` Schemas (Official `telegram` / `discord` / `fakechat` Plugins)
```json
{
  "tools": [
    {
      "name": "reply",
      "description": "Send a message back over this channel, optionally threading to a message ID or attaching local files.",
      "inputSchema": {
        "type": "object",
        "properties": {
          "chat_id": {
            "type": "string",
            "description": "The conversation / thread ID from the inbound <channel> tag"
          },
          "text": {
            "type": "string",
            "description": "The message text to send"
          },
          "reply_to": {
            "type": "string",
            "description": "Optional inbound message_id to thread/reply against"
          },
          "files": {
            "type": "array",
            "items": { "type": "string" },
            "description": "Optional absolute file paths to attach (must not reside inside channel state dir except inbox/)"
          }
        },
        "required": ["chat_id", "text"]
      }
    },
    {
      "name": "edit_message",
      "description": "Edit a message previously sent by this channel bot (useful for progress updates).",
      "inputSchema": {
        "type": "object",
        "properties": {
          "chat_id": { "type": "string", "description": "The conversation ID" },
          "message_id": { "type": "string", "description": "ID of the previously sent bot message" },
          "text": { "type": "string", "description": "Replacement message text" }
        },
        "required": ["chat_id", "message_id", "text"]
      }
    },
    {
      "name": "react",
      "description": "Add an emoji reaction to a message by ID.",
      "inputSchema": {
        "type": "object",
        "properties": {
          "chat_id": { "type": "string", "description": "The conversation ID" },
          "message_id": { "type": "string", "description": "Target message ID" },
          "emoji": { "type": "string", "description": "Emoji reaction string" }
        },
        "required": ["chat_id", "message_id", "emoji"]
      }
    }
  ]
}
```
- **`CallToolResult` Return Format**:
  ```json
  {
    "content": [
      { "type": "text", "text": "sent (message_id=out_42)" }
    ]
  }
  ```
  *(Note: When Claude replies via a channel tool, the terminal displays the tool call and confirmation `"sent..."` rather than echoing the full reply text.)*
- **Security Rule (`assertSendable` from `telegram/server.ts`)**: If your `reply` tool supports `files: string[]`, reject any path resolving inside the channel server's own secret/state directory (e.g., `.env` or `access.json`) unless it is inside `inbox/`, preventing prompt-injected file exfiltration of bot credentials!

### 3. Optional Plugin Packaging Manifest (`.claude-plugin/plugin.json` + `.mcp.json`)
Per `https://code.claude.com/docs/en/plugins/manifest-reference` (*Channels*):
- Plugin `name` MUST be kebab-case and **MUST NOT** start with `claude-`, `anthropic-`, `anthropics-`, or `cc-plugin-` (reserved by `claude plugin validate`).
- `channels[]` entries in `.claude-plugin/plugin.json` are **strict objects** (unknown keys fail validation!):
  - `server` (**Required**, `string`): Must match a key in `mcpServers` (inline or in `.mcp.json`).
  - `displayName` (Optional, `string`): Shown in configuration UI.
  - `userConfig` (Optional, `Record<string, UserConfigField>`): Prompts user for credentials (`type`: `"string" | "number" | "boolean" | "directory" | "file"`, `title`: `string`, `description`: `string`, `required?`: `boolean`, `sensitive?`: `boolean`, `default?`: `any`, `options?`: `string[]`). Substituted via `${user_config.KEY}` in `mcpServers.<name>.env`.

```json
{
  "name": "paperclip-bridge",
  "displayName": "Paperclip Channel Bridge",
  "version": "0.1.0",
  "description": "Two-way MCP channel and permission relay bridging Paperclip and Claude Code",
  "mcpServers": {
    "paperclip": {
      "command": "python3",
      "args": ["${CLAUDE_PLUGIN_ROOT}/server.py"],
      "env": {
        "PAPERCLIP_BRIDGE_TOKEN": "${user_config.bridge_token}"
      }
    }
  },
  "channels": [
    {
      "server": "paperclip",
      "displayName": "Paperclip Bridge",
      "userConfig": {
        "bridge_token": {
          "type": "string",
          "title": "Bridge Auth Token",
          "description": "Shared secret token authenticating inbound webhook senders",
          "sensitive": true,
          "required": true
        }
      }
    }
  ]
}
```

---

## 2.6 Minimal 100% Spec-Compliant Python Stdio Channel Server Reference

The following zero-ambiguity Python 3.12 JSON-RPC 2.0 `stdio` reference implements **exact MCP 1.x version negotiation** (avoiding the `2026-07-28` v2 registration drop), capability declaration (`claude/channel`, `claude/channel/permission`, `tools`), `meta` key sanitization (`^[A-Za-z0-9_]+$`), `reply` tool dispatch, and `PERMISSION_REPLY_RE` interception:

```python
#!/usr/bin/env python3
"""100% Spec-Compliant Claude Code `claude/channel` MCP Server over stdio."""
from __future__ import annotations

import asyncio
import json
import re
import sys
from typing import Any

# MUST negotiate an MCP 1.x revision — NEVER "2026-07-28" (Claude Code v2 runtime drops channels on 2026-07-28!)
SUPPORTED_MCP_PROTOCOL_VERSION = "2025-03-26"

META_KEY_RE = re.compile(r"^[A-Za-z0-9_]+$")
PERMISSION_REPLY_RE = re.compile(r"^\s*(y|yes|n|no)\s+([a-km-z]{5})\s*$", re.IGNORECASE)


class ClaudeChannelStdioServer:
    def __init__(self, allowed_senders: set[str]) -> None:
        self.allowed_senders = allowed_senders
        self._stdout_lock = asyncio.Lock()
        self.initialized = asyncio.Event()

    async def write_jsonrpc(self, payload: dict[str, Any]) -> None:
        line = json.dumps(payload, separators=(",", ":")) + "\n"
        async with self._stdout_lock:
            sys.stdout.write(line)
            sys.stdout.flush()

    async def push_channel_event(self, content: str, meta: dict[str, str] | None = None) -> None:
        await self.initialized.wait()
        clean_meta = {
            k: str(v) for k, v in (meta or {}).items() if META_KEY_RE.match(k)
        }
        params: dict[str, Any] = {"content": content}
        if clean_meta:
            params["meta"] = clean_meta
        await self.write_jsonrpc({
            "jsonrpc": "2.0",
            "method": "notifications/claude/channel",
            "params": params,
        })

    async def push_permission_verdict(self, request_id: str, allow: bool) -> None:
        await self.initialized.wait()
        await self.write_jsonrpc({
            "jsonrpc": "2.0",
            "method": "notifications/claude/channel/permission",
            "params": {
                "request_id": request_id.lower(),
                "behavior": "allow" if allow else "deny",
            },
        })

    async def handle_external_inbound(self, sender_id: str, chat_id: str, text: str) -> str:
        # 1. Always gate on sender identity (never room/chat ID) before emitting anything
        if sender_id not in self.allowed_senders:
            return "forbidden"
        # 2. Intercept permission verdicts ("yes abcde" / "no abcde") before normal chat
        match = PERMISSION_REPLY_RE.match(text)
        if match:
            verdict_word, req_id = match.group(1), match.group(2)
            await self.push_permission_verdict(req_id, verdict_word.lower().startswith("y"))
            return "verdict_recorded"
        # 3. Forward as <channel> event
        await self.push_channel_event(
            content=text,
            meta={"chat_id": chat_id, "sender_id": sender_id},
        )
        return "delivered"

    async def handle_stdin_message(self, msg: dict[str, Any]) -> None:
        method = msg.get("method")
        msg_id = msg.get("id")

        if method == "initialize" and msg_id is not None:
            await self.write_jsonrpc({
                "jsonrpc": "2.0",
                "id": msg_id,
                "result": {
                    "protocolVersion": SUPPORTED_MCP_PROTOCOL_VERSION,
                    "capabilities": {
                        "experimental": {
                            "claude/channel": {},
                            "claude/channel/permission": {},
                        },
                        "tools": {},
                    },
                    "serverInfo": {"name": "paperclip-channel", "version": "0.1.0"},
                    "instructions": (
                        'Messages arrive as <channel source="paperclip-channel" chat_id="..." sender_id="...">.\n'
                        "Reply using the reply tool, passing chat_id from the tag."
                    ),
                },
            })
            return

        if method == "notifications/initialized":
            self.initialized.set()
            return

        if method == "ping" and msg_id is not None:
            await self.write_jsonrpc({"jsonrpc": "2.0", "id": msg_id, "result": {}})
            return

        if method == "tools/list" and msg_id is not None:
            await self.write_jsonrpc({
                "jsonrpc": "2.0",
                "id": msg_id,
                "result": {
                    "tools": [{
                        "name": "reply",
                        "description": "Send a message back over this channel",
                        "inputSchema": {
                            "type": "object",
                            "properties": {
                                "chat_id": {"type": "string", "description": "The conversation to reply in"},
                                "text": {"type": "string", "description": "The message to send"},
                                "reply_to": {"type": "string", "description": "Optional message ID to thread"},
                            },
                            "required": ["chat_id", "text"],
                        },
                    }],
                },
            })
            return

        if method == "tools/call" and msg_id is not None:
            params = msg.get("params") or {}
            if params.get("name") == "reply":
                args = params.get("arguments") or {}
                await self.on_outbound_reply(
                    chat_id=str(args["chat_id"]),
                    text=str(args["text"]),
                    reply_to=args.get("reply_to"),
                )
                await self.write_jsonrpc({
                    "jsonrpc": "2.0",
                    "id": msg_id,
                    "result": {"content": [{"type": "text", "text": "sent"}]},
                })
            else:
                await self.write_jsonrpc({
                    "jsonrpc": "2.0",
                    "id": msg_id,
                    "error": {"code": -32601, "message": f"Unknown tool: {params.get('name')}"},
                })
            return

        if method == "notifications/claude/channel/permission_request":
            params = msg.get("params") or {}
            await self.on_permission_request(
                request_id=str(params.get("request_id", "")),
                tool_name=str(params.get("tool_name", "")),
                description=str(params.get("description", "")),
                input_preview=str(params.get("input_preview", "")),
            )
            return

        if msg_id is not None:
            await self.write_jsonrpc({
                "jsonrpc": "2.0",
                "id": msg_id,
                "error": {"code": -32601, "message": f"Method not found: {method}"},
            })

    async def on_outbound_reply(self, chat_id: str, text: str, reply_to: str | None = None) -> None:
        sys.stderr.write(f"[outbound reply -> {chat_id}] {text}\n")
        sys.stderr.flush()

    async def on_permission_request(
        self, request_id: str, tool_name: str, description: str, input_preview: str
    ) -> None:
        prompt = (
            f"Claude wants to run {tool_name}: {description}\n"
            f"{input_preview}\n\n"
            f'Reply "yes {request_id}" or "no {request_id}"'
        )
        sys.stderr.write(f"[permission_request {request_id}]\n{prompt}\n")
        sys.stderr.flush()
```
