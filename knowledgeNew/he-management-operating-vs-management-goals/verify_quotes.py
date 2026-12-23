#!/usr/bin/env python3
"""verify_quotes.py — 引号即承诺.

Check that every quoted span in a generated skill file is locatable, verbatim,
in the kept source text (``full_text.txt``). Standalone: copied into each
generated skill directory next to ``full_text.txt`` and run with any python3.

    python3 verify_quotes.py                      # systematic-summary.md vs ./full_text.txt
    python3 verify_quotes.py -f chapters/ch03.md  # add more files to audit
    python3 verify_quotes.py -c extra.txt         # add more corpus files

Matching is insensitive to whitespace, punctuation, CJK radical variants
(OCR substitutes such as ⻩ for 黄), ligatures (ﬁ) and full-width forms, so a
quote copied from a clean page still matches a messy text layer. An ellipsis
(…) or a semicolon inside the quotes splits the span into pieces; each piece
must be found on its own.

Exit status: 0 = every piece found, 1 = at least one MISS, 2 = usage error.
"""

import argparse
import re
import sys
import unicodedata
from pathlib import Path

# OCR variants that Unicode has no compatibility mapping for (CJK Radicals
# Supplement, U+2E80-U+2EFF) plus simplified/traditional slips seen in
# simplified-Chinese PDFs. Kangxi radicals (U+2F00-U+2FDF) and ligatures fold
# through NFKC below, so they need no entry here.
RADICAL_VARIANTS = {
    "⻩": "黄", "⻅": "见", "⻓": "长", "⻢": "马", "⻚": "页", "⺠": "民",
    "⻛": "风", "⻆": "角", "⻋": "车", "⻔": "门", "⻜": "飞", "⻝": "食",
    "⻉": "贝", "⻘": "青", "⻣": "骨", "⻁": "虎", "戶": "户",
}
_FOLD_RANGES = ((0x2E80, 0x2FDF), (0xFB00, 0xFB06), (0xFF01, 0xFF5E))
_QUOTE_PAIRS = (
    (re.compile(r'"([^"\n]+)"'), '"'),
    (re.compile(r"\u201c([^\u201d\n]+)\u201d"), "\u201c"),
    (re.compile(r"\u300c([^\u300d\n]+)\u300d"), "\u300c"),
)
_PIECE_SPLIT = re.compile(r"\u2026+|\.{3,}|[\uff1b;]")


def _fold_char(ch):
    ch = RADICAL_VARIANTS.get(ch, ch)
    code = ord(ch)
    for start, end in _FOLD_RANGES:
        if start <= code <= end:
            return unicodedata.normalize("NFKC", ch)
    return ch


def normalize(text):
    """Keep letters, digits and marks only, with OCR variants folded."""
    kept = []
    for ch in text:
        for folded in _fold_char(ch):  # a ligature folds to several characters
            folded = RADICAL_VARIANTS.get(folded, folded)  # a Kangxi radical may fold to 戶
            if unicodedata.category(folded)[0] in "LNM":
                kept.append(folded)
    return "".join(kept)


def quoted_pieces(line):
    for pattern, _ in _QUOTE_PAIRS:
        for match in pattern.finditer(line):
            for piece in _PIECE_SPLIT.split(match.group(1)):
                if normalize(piece):
                    yield piece


def _hint(piece_norm, corpus_lines):
    """Locate the corpus line holding the longest prefix of the piece."""
    corpus_lines = [(n, norm) for n, norm in corpus_lines if norm]
    for width in range(len(piece_norm), 3, -1):
        prefix = piece_norm[:width]
        for number, norm in corpus_lines:
            if prefix in norm:
                return number, width
    return None, 0


def verify(files, corpora, min_len=4, out=sys.stdout):
    corpus_text = "\n".join(path.read_text(encoding="utf-8", errors="replace") for path in corpora)
    corpus_norm = normalize(corpus_text)
    corpus_lines = [
        (number, normalize(line))
        for number, line in enumerate(corpus_text.splitlines(), 1)
    ]
    checked = missed = 0
    for path in files:
        in_fence = False
        for number, line in enumerate(path.read_text(encoding="utf-8", errors="replace").splitlines(), 1):
            if line.lstrip().startswith("```"):
                in_fence = not in_fence
                continue
            if in_fence:
                continue
            for piece in quoted_pieces(line):
                piece_norm = normalize(piece)
                if len(piece_norm) < min_len:
                    continue
                checked += 1
                if piece_norm in corpus_norm:
                    continue
                missed += 1
                print("MISS {}:{}: {}".format(path.name, number, piece.strip()), file=out)
                hint_line, width = _hint(piece_norm, corpus_lines)
                if hint_line:
                    print("     closest: corpus line {} shares the first {} of {} chars".format(
                        hint_line, width, len(piece_norm)), file=out)
    print("checked {} quote pieces in {} file(s) against {} corpus file(s): {} miss".format(
        checked, len(files), len(corpora), missed), file=out)
    return 1 if missed else 0


def main(argv=None):
    parser = argparse.ArgumentParser(description="Verify quoted spans against the kept full text.")
    parser.add_argument("--skill-dir", type=Path, default=Path("."), help="skill directory (default: .)")
    parser.add_argument("-f", "--file", action="append", default=[], help="file to audit (repeatable)")
    parser.add_argument("-c", "--corpus", action="append", default=[], help="corpus file (repeatable)")
    parser.add_argument("--min-len", type=int, default=4, help="ignore pieces shorter than this (default: 4)")
    args = parser.parse_args(argv)

    files = [args.skill_dir / name for name in (args.file or ["systematic-summary.md"])]
    corpora = [args.skill_dir / name for name in (args.corpus or ["full_text.txt"])]
    missing = [str(p) for p in files + corpora if not p.is_file()]
    if missing:
        print("not found: " + ", ".join(missing), file=sys.stderr)
        return 2
    return verify(files, corpora, args.min_len)


if __name__ == "__main__":
    sys.dont_write_bytecode = True
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8")
        except (AttributeError, ValueError):
            pass
    sys.exit(main())
