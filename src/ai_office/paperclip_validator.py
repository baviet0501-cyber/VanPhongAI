"""
Paperclip Portable Company (`agentcompanies/v1` + `paperclip/v1`) Strict Validator
==================================================================================
Enforces the exact lexical & schema constraints of Paperclip's `company-portability.ts`
custom YAML parser (`parseFrontmatterMarkdown` / `parseYamlBlock` / `parseYamlScalar`):
1. Frontmatter fence MUST begin with `---\\n` and close with `\\n---\\n` (trailing newline mandatory).
2. Strict 2-space indentation (`indent % 2 == 0`, zero tabs).
3. NO YAML block scalars (`>` or `|`), NO single-quoted strings (`'...'`), NO inline `#` comments.
4. `COMPANY.md` requires `name`, `description`, `slug` (`^[a-z0-9]+(?:-[a-z0-9]+)*$`), `schema: agentcompanies/v1`.
5. `agents/<slug>/AGENTS.md` requires bare `<agent-slug>` or `null` in `reportsTo` (never a file path).
6. `.paperclip.yaml` requires `schema: paperclip/v1`, `schemaVersion <= 7`, valid `AGENT_ROLES`,
   valid `AGENT_ICON_NAMES`, and compatible `claude_local` `runner` vs `config` keys.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import yaml

SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")

VALID_AGENT_ROLES = {
    "ceo", "cto", "cmo", "cfo", "security", "engineer", "designer",
    "pm", "qa", "devops", "researcher", "general",
}

VALID_AGENT_ICONS = {
    "bot", "cpu", "brain", "zap", "rocket", "code", "terminal", "shield", "eye",
    "search", "wrench", "hammer", "lightbulb", "sparkles", "star", "heart", "flame",
    "bug", "cog", "database", "globe", "lock", "mail", "message-square", "file-code",
    "git-branch", "package", "puzzle", "target", "wand", "atom", "circuit-board",
    "radar", "swords", "telescope", "microscope", "crown", "gem", "hexagon",
    "pentagon", "fingerprint",
}

AUTO_RUNNER_FORBIDDEN_CONFIG_KEYS = {
    "extraArgs", "args", "agentCommand", "stateDir", "warmHandleIdleMs",
    "filesystemScope", "filesystemExtraPaths", "filesystemSandboxCommand",
    "networkScope", "networkAllowlist", "maxTurnsPerRun",
}


def check_paperclip_yaml_lexical_rules(yaml_block: str, source_label: str) -> list[str]:
    errors: list[str] = []
    for idx, raw_line in enumerate(yaml_block.splitlines(), start=1):
        if "\t" in raw_line:
            errors.append(f"{source_label}:L{idx}: Tab character forbidden in Paperclip YAML")
        stripped = raw_line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        leading_spaces = len(raw_line) - len(raw_line.lstrip(" "))
        if leading_spaces % 2 != 0:
            errors.append(f"{source_label}:L{idx}: Odd indentation ({leading_spaces} spaces); must be multiples of 2")

        if ":" in stripped:
            _, val = stripped.split(":", 1)
            val_s = val.strip()
            if val_s in ("|", ">", "|-", ">-"):
                errors.append(
                    f"{source_label}:L{idx}: Block scalar `{val_s}` forbidden (`company-portability.ts` skips continuation lines)"
                )
            if val_s.startswith("'") and val_s.endswith("'"):
                errors.append(
                    f"{source_label}:L{idx}: Single-quoted string `{val_s}` forbidden (`parseYamlScalar` keeps literal quotes)"
                )
            if val_s and not val_s.startswith('"') and " #" in val_s:
                errors.append(f"{source_label}:L{idx}: Inline `#` comment forbidden on unquoted YAML scalar")
    return errors


def parse_paperclip_frontmatter_file(md_path: Path) -> tuple[dict[str, Any], list[str]]:
    raw = md_path.read_text(encoding="utf-8").replace("\r\n", "\n")
    errors: list[str] = []
    if not raw.startswith("---\n"):
        return {}, [f"{md_path.name}: Must start with `---\\n` on line 1"]
    close_idx = raw.find("\n---\n", 4)
    if close_idx == -1:
        return {}, [f"{md_path.name}: Missing closing `\\n---\\n` (trailing newline after `---` is mandatory)"]

    yaml_text = raw[4:close_idx]
    errors.extend(check_paperclip_yaml_lexical_rules(yaml_text, md_path.name))
    data = yaml.safe_load(yaml_text) or {}
    if not isinstance(data, dict):
        errors.append(f"{md_path.name}: Frontmatter must parse to an object")
        return {}, errors
    return data, errors


def validate_paperclip_package(root_dir: Path) -> dict[str, Any]:
    errors: list[str] = []
    company_md = root_dir / "COMPANY.md"
    if not company_md.exists():
        return {"ok": False, "errors": ["Missing COMPANY.md at package root"]}

    c_fm, c_errs = parse_paperclip_frontmatter_file(company_md)
    errors.extend(c_errs)
    if c_fm.get("schema") != "agentcompanies/v1":
        errors.append(f"COMPANY.md: `schema` must be `'agentcompanies/v1'`, got {c_fm.get('schema')!r}")
    for req_key in ("name", "description", "slug"):
        if not c_fm.get(req_key):
            errors.append(f"COMPANY.md: Missing required `{req_key}`")
    if c_fm.get("slug") and not SLUG_RE.match(str(c_fm["slug"])):
        errors.append(f"COMPANY.md: Invalid slug `{c_fm['slug']}`")

    agents_dir = root_dir / "agents"
    discovered_slugs: set[str] = set()
    agent_reports_to: dict[str, str | None] = {}

    if not agents_dir.exists():
        errors.append("Missing `agents/` directory")
    else:
        for agent_md in sorted(agents_dir.glob("*/AGENTS.md")):
            slug = agent_md.parent.name
            if not SLUG_RE.match(slug):
                errors.append(f"agents/{slug}: Invalid folder slug")
            discovered_slugs.add(slug)
            a_fm, a_errs = parse_paperclip_frontmatter_file(agent_md)
            errors.extend([f"agents/{slug}/{e}" for e in a_errs])
            if not a_fm.get("name"):
                errors.append(f"agents/{slug}/AGENTS.md: Missing `name`")
            rep = a_fm.get("reportsTo")
            if rep is not None and ("/" in str(rep) or str(rep).endswith(".md")):
                errors.append(
                    f"agents/{slug}/AGENTS.md: `reportsTo` must be bare `<agent-slug>` or `null`, got path {rep!r}"
                )
            agent_reports_to[slug] = str(rep) if rep is not None else None

    for slug, mgr in agent_reports_to.items():
        if mgr is not None and mgr not in discovered_slugs:
            errors.append(f"agents/{slug}/AGENTS.md: `reportsTo: {mgr}` does not match any discovered agent slug")

    sidecar = root_dir / ".paperclip.yaml"
    if sidecar.exists():
        s_raw = sidecar.read_text(encoding="utf-8").replace("\r\n", "\n")
        errors.extend(check_paperclip_yaml_lexical_rules(s_raw, ".paperclip.yaml"))
        s_data = yaml.safe_load(s_raw) or {}
        if s_data.get("schema") != "paperclip/v1":
            errors.append(f".paperclip.yaml: `schema` must be `'paperclip/v1'`, got {s_data.get('schema')!r}")
        sv = s_data.get("schemaVersion", 7)
        if not isinstance(sv, int) or not (1 <= sv <= 7):
            errors.append(f".paperclip.yaml: `schemaVersion` must be 1..7, got {sv!r}")

        for aslug, aext in (s_data.get("agents") or {}).items():
            if aslug not in discovered_slugs:
                errors.append(f".paperclip.yaml: `agents.{aslug}` has no matching `agents/{aslug}/AGENTS.md`")
            role = aext.get("role")
            if role and role not in VALID_AGENT_ROLES:
                errors.append(f".paperclip.yaml: `agents.{aslug}.role={role!r}` invalid")
            icon = aext.get("icon")
            if icon and icon not in VALID_AGENT_ICONS:
                errors.append(f".paperclip.yaml: `agents.{aslug}.icon={icon!r}` invalid")

            adapter = aext.get("adapter") or {}
            runner = adapter.get("runner", "auto")
            if runner not in ("auto", "paperclip", "legacy"):
                errors.append(f".paperclip.yaml: `agents.{aslug}.adapter.runner={runner!r}` invalid")
            cfg = adapter.get("config") or {}
            if adapter.get("type") == "claude_local" and runner in ("auto", "paperclip"):
                bad_keys = AUTO_RUNNER_FORBIDDEN_CONFIG_KEYS & set(cfg.keys())
                if bad_keys:
                    errors.append(
                        f".paperclip.yaml: `agents.{aslug}` uses `runner: {runner}` with incompatible config keys {sorted(bad_keys)}"
                    )

    return {
        "ok": len(errors) == 0,
        "company_slug": c_fm.get("slug"),
        "agent_count": len(discovered_slugs),
        "agents": sorted(discovered_slugs),
        "errors": errors,
    }
