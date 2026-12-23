#!/usr/bin/env python3
"""Check that a heading anchor occurs exactly once in the transcript."""
import argparse
import sys


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("clean")
    ap.add_argument("anchor")
    ap.add_argument("-w", "--window", type=int, default=30)
    a = ap.parse_args()
    with open(a.clean, encoding="utf-8") as f:
        s = f.read().replace("\x01", "")
    n = s.count(a.anchor)
    print(f"occurrences={n}")
    i = -1
    while True:
        i = s.find(a.anchor, i + 1)
        if i < 0:
            break
        print(f"  [{i}] …{s[max(0, i - a.window):i + len(a.anchor) + a.window]}…")
    if n != 1:
        sys.stderr.write("锚点必须唯一，请加长或换一句。\n")
        sys.exit(1)


if __name__ == "__main__":
    main()