#!/usr/bin/env python3
"""Apply a correction ledger to the normalized transcript.

Each entry: {"id","find","replace","count"(optional),"basis"}
- find must occur exactly `count` times (default 1); otherwise nothing is written.
"""
import argparse
import json
import sys


def load_and_apply(text: str, entries: list[dict]) -> str:
    for i, e in enumerate(entries):
        fid = e.get("id", f"#{i + 1}")
        find = e.get("find", "")
        rep = e.get("replace", "")
        if not find:
            raise SystemExit(f"{fid}: find 为空")
        want = int(e.get("count", 1))
        got = text.count(find)
        if got != want:
            raise SystemExit(f"{fid}: 期望出现 {want} 次，实际 {got} 次；未写入任何文件。片段：{find!r}")
        if "basis" not in e or not str(e["basis"]).strip():
            raise SystemExit(f"{fid}: 缺少 basis（依据），不允许无据改动")
        text = text.replace(find, rep)
    return text


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("source")
    ap.add_argument("ledger")
    ap.add_argument("-o", "--out", required=True)
    a = ap.parse_args()
    with open(a.source, encoding="utf-8") as f:
        text = f.read()
    with open(a.ledger, encoding="utf-8") as f:
        entries = json.load(f)
    out = load_and_apply(text, entries)
    with open(a.out, "w", encoding="utf-8") as f:
        f.write(out)
    print(f"applied={len(entries)} replacements={sum(int(e.get('count', 1)) for e in entries)} "
          f"chars={len(text)}->{len(out)} -> {a.out}")
    for e in entries:
        print(f"  {e.get('id', '')}: {e['find'][:24]}… → {e['replace'][:24]}…")


if __name__ == "__main__":
    main()