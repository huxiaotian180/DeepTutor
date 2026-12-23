#!/usr/bin/env python3
"""Prove that the Markdown body is the transcript verbatim, except ledger edits.

usage: verify_verbatim.py clean.txt final.md [corrections.json] [--appendix "## 附录"]
"""
import argparse
import json
import re
import sys


def apply_ledger(text: str, entries: list[dict]) -> str:
    for e in entries:
        want = int(e.get("count", 1))
        got = text.count(e["find"])
        if got != want:
            raise SystemExit(f"台账不一致：{e.get('id', '')} 期望 {want} 次，实际 {got} 次")
        text = text.replace(e["find"], e["replace"])
    return text


def body_of(md: str, appendix: str) -> str:
    lines = md.splitlines()
    keep = []
    title = ""
    for line in lines:
        if line.startswith(appendix):
            break
        s = line.strip()
        if not s:
            continue
        if s.startswith("# "):
            if not title:            # H1 is the document title and belongs to the original
                title = s[2:].strip()
            continue
        if s.startswith("#") or s.startswith(">") or s.startswith("```") or s.startswith("<!--"):
            continue
        if re.fullmatch(r"-{3,}", s):
            continue
        keep.append(s)
    return title + "".join(keep)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("clean")
    ap.add_argument("md")
    ap.add_argument("ledger", nargs="?")
    ap.add_argument("--appendix", default="## 附录")
    a = ap.parse_args()

    with open(a.clean, encoding="utf-8") as f:
        text = f.read()
    text = re.sub(r"[\x01\n]", "", text)
    n_edits = 0
    if a.ledger:
        with open(a.ledger, encoding="utf-8") as f:
            entries = json.load(f)
        text = apply_ledger(text, entries)
        n_edits = sum(int(e.get("count", 1)) for e in entries)

    with open(a.md, encoding="utf-8") as f:
        md = f.read()
    body = body_of(md, a.appendix)

    if body == text:
        headings = len(re.findall(r"^#{1,4} ", md, flags=re.M))
        print(f"VERBATIM OK  source_chars={len(text)}  md_body_chars={len(body)}  "
              f"ledger_edits={n_edits}  headings={headings}")
        return

    # first difference
    n = min(len(body), len(text))
    i = next((k for k in range(n) if body[k] != text[k]), n)
    print(f"VERBATIM FAIL  台账后原稿 {len(text)} 字，正文 {len(body)} 字，首个差异在 {i}")
    print("  原稿:", text[max(0, i - 40):i + 40])
    print("  正文:", body[max(0, i - 40):i + 40])
    sys.exit(1)


if __name__ == "__main__":
    main()