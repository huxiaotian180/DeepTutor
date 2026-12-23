#!/usr/bin/env python3
"""Glyph normalization only (no proofreading).

- Kangxi radicals / CJK radical supplement → standard ideographs
- known variant glyph (戶→户)
- paragraph separators unified to \x01
Keeps all punctuation and every spoken word untouched.
"""
import argparse
import re
import unicodedata
from collections import Counter

RADICAL_MAP = {
    "⻆": "角", "⻛": "风", "⻔": "门", "⺠": "民", "⻅": "见", "⻰": "龙",
    "⻓": "长", "⻋": "车", "⻢": "马", "⻨": "麦", "⻜": "飞", "⻚": "页",
    "⻉": "贝", "⻬": "齐", "⺟": "母", "⺠": "民", "⻩": "黄", "⻥": "鱼",
    "⻥": "鱼", "⻳": "龟", "⻄": "西", "⻘": "青", "⻢": "马", "⻤": "鬼",
    "⻝": "食", "⻘": "青", "⻗": "雨", "⻟": "食", "⻠": "饣", "⻧": "卤",
    "⻘": "青", "⻙": "韦", "⻦": "鸟", "⻩": "黄", "⻪": "黾", "⻫": "齐",
    "⻬": "齐", "⻮": "齿", "⻯": "龙", "⻰": "龙", "⻱": "龟", "⻲": "龟",
    "⻳": "龟",
}
VARIANT_MAP = {"戶": "户", "啓": "启", "眞": "真", "卽": "即", "旣": "既", "靑": "青"}


def normalize_char(c: str) -> str:
    if c in RADICAL_MAP:
        return RADICAL_MAP[c]
    o = ord(c)
    if 0x2F00 <= o <= 0x2FDF:
        c = unicodedata.normalize("NFKC", c)
    elif 0x2E80 <= o <= 0x2EFF:
        n = unicodedata.normalize("NFKC", c)
        c = n if len(n) == 1 else c
    # a radical can normalize into a variant glyph (radical door → 戶), map it again
    return RADICAL_MAP.get(c, VARIANT_MAP.get(c, c))


def join_wrapped(lines: list[str]) -> str:
    out = ""
    for line in lines:
        s = line.strip()
        if not s:
            continue
        if out and ((out[-1].isascii() and out[-1].isalnum()) or (out[-1] in ".,;:!?)")):
            if (s[0].isascii() and s[0].isalnum()) or s[0] in "([":
                out += " "
        out += s
    return out


def normalize(text: str) -> tuple[str, dict]:
    text = re.sub(r"^==+ PAGE \d+ ==+\s*$", "", text, flags=re.M)
    before = Counter(c for c in text if not (0x4E00 <= ord(c) <= 0x9FFF) and not c.isascii()
                     and c not in "，。、；：？！“”‘’（）《》【】—…·\x01\n\t")
    text = "".join(normalize_char(c) for c in text)
    after = Counter(c for c in text if not (0x4E00 <= ord(c) <= 0x9FFF) and not c.isascii()
                    and c not in "，。、；：？！“”‘’（）《》【】—…·\x01\n\t")
    if "\x01" in text:
        raw_parts = text.split("\x01")
    elif re.search(r"\n\s*\n", text):
        raw_parts = re.split(r"\n\s*\n", text)
    else:
        raw_parts = text.split("\n")
    paras = []
    for part in raw_parts:
        p = join_wrapped(part.split("\n"))
        if p:
            paras.append(p)
    stats = {
        "odd_before": dict(before),
        "odd_after": dict(after),
        "paragraphs": len(paras),
    }
    return "\x01".join(paras), stats


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("source")
    ap.add_argument("-o", "--out", required=True)
    a = ap.parse_args()
    with open(a.source, encoding="utf-8") as f:
        text = f.read()
    clean, stats = normalize(text)
    with open(a.out, "w", encoding="utf-8") as f:
        f.write(clean.strip("\n") + "\n")
    print(f"paragraphs={stats['paragraphs']} chars={len(clean)}")
    if stats["odd_after"]:
        print("remaining unusual glyphs:", stats["odd_after"])


if __name__ == "__main__":
    main()