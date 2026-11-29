"""
Vietnamese Linguistics & Unicode Normalization Utilities (`ai_office.text_vn`)
=============================================================================
Fixes the 6 empirically verified Vietnamese bugs found in OpenMausBot, QMD,
and SQLite FTS5 (`U+0111` stroke letter `đ/Đ`, NFD combining marks, 2-char
business syllables, and compound bigram tokenization).
"""

from __future__ import annotations

import re
import unicodedata

VN_STOPWORDS_EXACT: frozenset[str] = frozenset({"đã", "tại", "ở"})

VN_STOPWORDS_FOLDED: frozenset[str] = frozenset(
    {
        "la", "va", "cua", "cho", "voi", "nhung", "cac", "mot", "nhu", "khi",
        "trong", "nay", "do", "thi", "ma", "de", "tu", "ve", "co", "khong",
        "duoc", "can", "phai", "hay", "rat", "cung", "dang", "se",
        "bao", "nhieu", "nao", "sao", "gi", "dau", "the", "viec", "oi",
        "anh", "chi", "em", "minh", "chung", "ta", "ban", "hoi", "xem",
        "kiem", "tra", "lai", "thong", "tin", "quan", "hien",
    }
)


def nfc(text: str | None) -> str:
    """Enforce canonical Unicode NFC normalization (merges NFD combining diacritics)."""
    if not text:
        return ""
    return unicodedata.normalize("NFC", str(text))


def fold_vn(text: str | None) -> str:
    """
    Strip all Vietnamese tonal/vowel diacritics AND map `đ/Đ` (`U+0111`/`U+0110`) -> `d/D`.
    Essential because SQLite `unicode61 remove_diacritics 2` treats `đ` as a distinct base letter.
    """
    if not text:
        return ""
    s = nfc(text).replace("đ", "d").replace("Đ", "D")
    nfd = unicodedata.normalize("NFD", s)
    stripped = "".join(ch for ch in nfd if unicodedata.category(ch) != "Mn")
    return unicodedata.normalize("NFC", stripped).lower()


def slugify_vn(text: str, max_len: int = 64) -> str:
    """Convert arbitrary Vietnamese title/key into a clean URL/file-safe ASCII slug."""
    folded = fold_vn(text)
    slug = re.sub(r"[^a-z0-9]+", "-", folded).strip("-")
    return slug[:max_len].strip("-") or "note"


def count_vn_syllables(sentence: str) -> int:
    """Count spoken Vietnamese/Latin word syllables for short-video breath testing."""
    cleaned = re.sub(r"\[(?:FACT|VOC|DERIVED)-[A-Za-z0-9_-]+\]", " ", nfc(sentence))
    tokens = re.findall(r"[\w]+", cleaned, flags=re.UNICODE)
    return len(tokens)


def extract_vn_search_tokens(query: str) -> tuple[list[str], list[str], list[str]]:
    """
    Extract `(kept_original_tokens, kept_folded_tokens, compound_bigrams)` while:
    - Preserving 2-character Vietnamese business roots (`dự`, `án`, `kế`, `tỷ`, `lệ`, `số`, `đà`, `mã`)
    - Filtering high-frequency Vietnamese filler words
    - Generating adjacent 2-syllable compound phrases to prevent monosyllabic FTS collisions
    """
    q_nfc = nfc(query).lower()
    cleaned = re.sub(r"[^\w\s]", " ", q_nfc, flags=re.UNICODE)
    raw = [t for t in cleaned.split() if len(t) >= 2 or t.isdigit()]

    kept_orig = [
        t for t in raw if t not in VN_STOPWORDS_EXACT and fold_vn(t) not in VN_STOPWORDS_FOLDED
    ] or raw
    kept_folded = [fold_vn(t) for t in kept_orig if fold_vn(t)]

    bigrams: list[str] = []
    for i in range(len(kept_orig) - 1):
        bg_o = f"{kept_orig[i]} {kept_orig[i + 1]}"
        bg_f = f"{kept_folded[i]} {kept_folded[i + 1]}"
        bigrams.append(bg_o)
        if bg_f != bg_o:
            bigrams.append(bg_f)

    return kept_orig, kept_folded, list(dict.fromkeys(bigrams))
