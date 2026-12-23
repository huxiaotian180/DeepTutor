#!/usr/bin/env python3
"""PDF → text, preserving page markers and any in-text paragraph separators."""
import argparse
import sys


def extract(path: str) -> tuple[str, int]:
    try:
        from pypdf import PdfReader
    except ImportError:
        sys.stderr.write("需要 pypdf：pip install pypdf\n")
        raise SystemExit(2)
    reader = PdfReader(path)
    parts = []
    for i, page in enumerate(reader.pages, 1):
        text = page.extract_text() or ""
        parts.append(f"===== PAGE {i} =====\n{text}\n")
    return "\n".join(parts), len(reader.pages)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf")
    ap.add_argument("-o", "--out", required=True)
    a = ap.parse_args()
    text, pages = extract(a.pdf)
    with open(a.out, "w", encoding="utf-8") as f:
        f.write(text)
    print(f"pages={pages} chars={len(text)} paragraph_marks={text.count(chr(1))} -> {a.out}")
    if len(text.strip()) == 0:
        sys.stderr.write("提取为空：可能是扫描件，请先 OCR，不要凭图猜写正文。\n")
        raise SystemExit(1)


if __name__ == "__main__":
    main()