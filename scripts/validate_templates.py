#!/usr/bin/env python3
"""Template tree integrity & hygiene validator (`scripts/validate_templates.py`).

Validates `templates/` for VanPhongAI v5:
- Constitution naming (`LUAT-CHUNG.md` present, `CLAUDE.md` strictly absent)
- Canonical 16 agent profiles (`<= 24,000` bytes each) & 13 canonical wiki templates
- `>= 40` core skills (`templates/skills/*/SKILL.md`) & `>= 45` module skills
  (`templates/modules/*/skills/*/SKILL.md`)
- Zero stale `brain/` path references and zero `/all1-company:<cmd>` prefixes
- Strict UTF-8 (no BOM), LF line endings, and Unicode NFC normalization
- Every `SKILL.md` YAML frontmatter has a valid single-line `description:` (`<= 1,024` chars)
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
from pathlib import Path
from typing import Any

import yaml

REPO_ROOT = Path(__file__).resolve().parents[1]
SRC_ROOT = REPO_ROOT / "src"
if SRC_ROOT.is_dir() and str(SRC_ROOT) not in sys.path:
    sys.path.insert(0, str(SRC_ROOT))

from ai_office.roster_catalog import SIXTEEN_CANONICAL_ROLES  # noqa: E402
from ai_office.wiki_sync import CANONICAL_WIKI_PAGES  # noqa: E402

TEXT_SUFFIXES: frozenset[str] = frozenset({".md", ".txt", ".json", ".yaml", ".yml"})
SKIP_DIR_NAMES: frozenset[str] = frozenset({"node_modules", "__pycache__"})
STALE_BRAIN_RE = re.compile(r"(?<![a-zA-Z0-9_-])brain/")
STALE_ALL1_CMD_RE = re.compile(r"/all1-company:[a-zA-Z0-9_-]+")
MAX_AGENT_BYTES = 24_000
MAX_SKILL_DESCRIPTION_CHARS = 1_024
MIN_CORE_SKILLS = 40
MIN_MODULE_SKILLS = 45
MIN_LIFECYCLE_SKILLS = 8


def _validate_skill_frontmatter(path: Path, rel_path: str) -> dict[str, str] | None:
    try:
        text = path.read_text(encoding="utf-8")
    except UnicodeDecodeError as exc:
        return {"path": rel_path, "reason": f"invalid_utf8: {exc}"}

    norm = text.replace("\r\n", "\n").replace("\r", "\n")
    if not norm.startswith("---\n"):
        return {"path": rel_path, "reason": "missing_yaml_frontmatter"}

    end_idx = norm.find("\n---\n", 4)
    if end_idx == -1:
        if norm.endswith("\n---"):
            end_idx = len(norm) - 4
        else:
            return {"path": rel_path, "reason": "unclosed_yaml_frontmatter"}

    fm_raw = norm[4:end_idx]
    try:
        root_node = yaml.compose(fm_raw, Loader=yaml.SafeLoader)
    except yaml.YAMLError as exc:
        return {"path": rel_path, "reason": f"yaml_parse_error: {exc}"}

    if not isinstance(root_node, yaml.MappingNode):
        return {"path": rel_path, "reason": "frontmatter_not_mapping"}

    desc_nodes: list[yaml.Node] = [
        val_node
        for key_node, val_node in root_node.value
        if isinstance(key_node, yaml.ScalarNode) and key_node.value == "description"
    ]
    if not desc_nodes:
        return {"path": rel_path, "reason": "missing_description"}
    if len(desc_nodes) > 1:
        return {"path": rel_path, "reason": "duplicate_description_key"}

    val_node = desc_nodes[0]
    if not isinstance(val_node, yaml.ScalarNode) or val_node.tag != "tag:yaml.org,2002:str":
        return {"path": rel_path, "reason": "missing_or_non_string_description"}

    if val_node.style in (">", "|"):
        return {"path": rel_path, "reason": "multiline_block_scalar_description"}

    if val_node.start_mark.line != val_node.end_mark.line:
        return {"path": rel_path, "reason": "multiline_description_node"}

    desc = val_node.value
    if not desc.strip():
        return {"path": rel_path, "reason": "empty_description"}

    if "\n" in desc or "\r" in desc:
        return {"path": rel_path, "reason": "multiline_description_value"}

    if len(desc) > MAX_SKILL_DESCRIPTION_CHARS:
        return {
            "path": rel_path,
            "reason": f"description_too_long ({len(desc)} > {MAX_SKILL_DESCRIPTION_CHARS})",
        }

    return None


def validate_template_tree(templates_root: Path) -> dict[str, Any]:
    """Audit the entire `templates/` directory tree and return a structured compliance report."""
    root = Path(templates_root).resolve()

    luat_chung_exists = (root / "LUAT-CHUNG.md").is_file()
    forbidden_claude_md_exists = (root / "CLAUDE.md").exists()

    core_skill_files = sorted(root.glob("skills/*/SKILL.md"))
    module_skill_files = sorted(root.glob("modules/*/skills/*/SKILL.md"))
    lifecycle_skill_files = sorted(root.glob("lifecycle-skills/*/SKILL.md"))

    agents_dir = root / "agents"
    agent_files = sorted(agents_dir.glob("*.md")) if agents_dir.is_dir() else []
    expected_agent_slugs = {role["slug"] for role in SIXTEEN_CANONICAL_ROLES}
    actual_agent_slugs = {p.stem for p in agent_files}
    missing_agents = sorted(expected_agent_slugs - actual_agent_slugs)
    extra_agents = sorted(actual_agent_slugs - expected_agent_slugs)

    oversized_agents: list[str] = []
    for agent_file in agent_files:
        if agent_file.stat().st_size > MAX_AGENT_BYTES:
            oversized_agents.append(agent_file.relative_to(root).as_posix())

    wiki_dir = root / "wiki"
    wiki_files = sorted(wiki_dir.glob("*.md")) if wiki_dir.is_dir() else []
    expected_wiki_names = set(CANONICAL_WIKI_PAGES.keys())
    actual_wiki_names = {p.name for p in wiki_files}
    missing_wiki = sorted(expected_wiki_names - actual_wiki_names)
    extra_wiki = sorted(actual_wiki_names - expected_wiki_names)

    stale_brain_refs: list[str] = []
    stale_all1_cmds: list[str] = []
    nfd_files: list[str] = []
    crlf_files: list[str] = []
    invalid_skill_descriptions: list[dict[str, str]] = []

    if root.is_dir():
        for file_path in sorted(p for p in root.rglob("*") if p.is_file()):
            rel_parts = file_path.relative_to(root).parts
            if any(part in SKIP_DIR_NAMES for part in rel_parts):
                continue
            rel_path = file_path.relative_to(root).as_posix()
            if file_path.suffix.lower() not in TEXT_SUFFIXES:
                continue

            raw_bytes = file_path.read_bytes()
            has_bom = raw_bytes.startswith(b"\xef\xbb\xbf")
            try:
                text = (raw_bytes[3:] if has_bom else raw_bytes).decode("utf-8")
            except UnicodeDecodeError:
                nfd_files.append(rel_path)
                continue

            if has_bom or not unicodedata.is_normalized("NFC", text):
                nfd_files.append(rel_path)

            if "\r" in text:
                crlf_files.append(rel_path)

            if STALE_BRAIN_RE.search(text):
                stale_brain_refs.append(rel_path)

            if file_path.name != "THIRD-PARTY-NOTICES.md" and STALE_ALL1_CMD_RE.search(text):
                stale_all1_cmds.append(rel_path)

            if file_path.name == "SKILL.md":
                fm_err = _validate_skill_frontmatter(file_path, rel_path)
                if fm_err is not None:
                    invalid_skill_descriptions.append(fm_err)

    ok = (
        luat_chung_exists
        and not forbidden_claude_md_exists
        and len(core_skill_files) >= MIN_CORE_SKILLS
        and len(module_skill_files) >= MIN_MODULE_SKILLS
        and len(lifecycle_skill_files) >= MIN_LIFECYCLE_SKILLS
        and len(agent_files) == len(expected_agent_slugs)
        and not missing_agents
        and not extra_agents
        and len(wiki_files) == len(expected_wiki_names)
        and not missing_wiki
        and not extra_wiki
        and not stale_brain_refs
        and not stale_all1_cmds
        and not nfd_files
        and not crlf_files
        and not invalid_skill_descriptions
        and not oversized_agents
    )

    return {
        "ok": ok,
        "templates_root": str(root),
        "luat_chung_exists": luat_chung_exists,
        "forbidden_claude_md_exists": forbidden_claude_md_exists,
        "core_skills_count": len(core_skill_files),
        "module_skills_count": len(module_skill_files),
        "lifecycle_skills_count": len(lifecycle_skill_files),
        "agents_count": len(agent_files),
        "wiki_count": len(wiki_files),
        "missing_agents": missing_agents,
        "extra_agents": extra_agents,
        "missing_wiki": missing_wiki,
        "extra_wiki": extra_wiki,
        "stale_brain_refs": stale_brain_refs,
        "stale_all1_cmds": stale_all1_cmds,
        "nfd_files": nfd_files,
        "crlf_files": crlf_files,
        "invalid_skill_descriptions": invalid_skill_descriptions,
        "oversized_agents": oversized_agents,
    }


def main(argv: list[str] | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")

    parser = argparse.ArgumentParser(description="Validate VanPhongAI templates/ directory tree.")
    parser.add_argument(
        "templates_root",
        nargs="?",
        default=str(REPO_ROOT / "templates"),
        help="Path to templates directory (default: <repo>/templates)",
    )
    args = parser.parse_args(argv)

    report = validate_template_tree(Path(args.templates_root))
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
