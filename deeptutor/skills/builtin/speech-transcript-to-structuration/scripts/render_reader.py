#!/usr/bin/env python3
"""Render the structured Markdown into a single reading page (HTML).

The page is generated *only* from the finished Markdown:
  - headings h1–h4, paragraphs            → body

Edits and suspects stay in the Markdown appendices; the reading page keeps only
body, outline and search so the reader is not interrupted by meta information.

It never adds, rewrites or reorders body text; the script asserts that the
joined body text of the page equals the joined body text of the Markdown.

usage: render_reader.py 成品.md [-o 输出目录] [--force]
writes: <outdir>/index.html, <outdir>/styles/reader.css, <outdir>/scripts/reader.js
"""
import argparse
import html
import os
import re
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
TPL = os.path.join(os.path.dirname(HERE), "templates")

esc = html.escape


def split_cells(line: str) -> list[str]:
    line = line.strip()
    if line.startswith("|"):
        line = line[1:]
    if line.endswith("|"):
        line = line[:-1]
    cells = re.split(r"(?<!\\)\|", line)
    return [c.replace("\\|", "|").strip() for c in cells]


def parse_markdown(md: str) -> dict:
    lines = md.splitlines()
    i = 0
    while i < len(lines) and not lines[i].startswith("# "):
        i += 1
    if i >= len(lines):
        sys.exit("找不到 H1 标题（# 标题）")
    title = lines[i][2:].strip()
    i += 1

    meta = []
    while i < len(lines) and lines[i].lstrip().startswith(">"):
        meta.append(lines[i].lstrip()[1:].strip())
        i += 1

    body_lines = []
    while i < len(lines) and not lines[i].startswith("## 附录 A"):
        body_lines.append(lines[i])
        i += 1

    edits_src = []
    suspects_src = []
    if i < len(lines):
        i += 1
        while i < len(lines) and not lines[i].startswith("## 附录 B"):
            if lines[i].strip().startswith("|"):
                edits_src.append(lines[i])
            i += 1
    if i < len(lines):
        i += 1
        while i < len(lines):
            m = re.match(r"^\s*\d+\.\s+「(.*?)」——(.*)$", lines[i])
            if m:
                suspects_src.append((m.group(1), m.group(2)))
            i += 1

    edit_rows = []
    for line in edits_src:
        cells = split_cells(line)
        if len(cells) < 4 or cells[0] in ("序号", "编号") or set(cells[0]) <= set("-: "):
            continue
        edit_rows.append(cells[:4])
    return {
        "title": title,
        "meta": meta,
        "body_lines": body_lines,
        "edits": edit_rows,
        "suspects": suspects_src,
    }


def render_body(body_lines: list[str]) -> tuple[str, list[tuple[int, str, str]], int]:
    out = []
    nav = []
    n = 0
    paras = 0

    def nxt():
        nonlocal n
        n += 1
        return f"s{n}"

    for raw in body_lines:
        line = raw.rstrip()
        if not line.strip():
            continue
        if line.startswith("#### "):
            out.append(f'<h4 id="{nxt()}">{esc(line[5:].strip())}</h4>')
        elif line.startswith("### "):
            sid = nxt()
            t = line[4:].strip()
            out.append(f'<h3 id="{sid}">{esc(t)}</h3>')
            nav.append((3, sid, t))
        elif line.startswith("## "):
            sid = nxt()
            t = line[3:].strip()
            out.append(f'<h2 id="{sid}">{esc(t)}</h2>')
            nav.append((2, sid, t))
        elif line.startswith("# "):
            continue
        else:
            out.append(f"<p>{esc(line.strip())}</p>")
            paras += 1
    return "\n".join(out), nav, paras


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("md")
    ap.add_argument("-o", "--outdir", default=".")
    ap.add_argument("--force", action="store_true",
                    help="覆盖已存在的 styles/reader.css 或 scripts/reader.js")
    a = ap.parse_args()

    with open(a.md, encoding="utf-8") as f:
        md_text = f.read()
    doc = parse_markdown(md_text)

    body_html, nav_items, n_paras = render_body(doc["body_lines"])
    if nav_items:
        nav_html = "\n".join(
            f'        <a class="nav-item lv{lv}" href="#{sid}">{esc(t)}</a>'
            for lv, sid, t in nav_items
        )
    else:
        nav_html = ""

    h2 = sum(1 for lv, _, _ in nav_items if lv == 2)
    h3 = sum(1 for lv, _, _ in nav_items if lv == 3)
    stats = [
        (str(h2), "章"),
        (str(h3), "节"),
        (str(n_paras), "段正文"),
    ]
    stats_html = "\n".join(
        f'        <li><strong>{esc(v)}</strong><span>{esc(k)}</span></li>' for v, k in stats
    )

    with open(os.path.join(TPL, "reader.html"), encoding="utf-8") as f:
        tpl = f.read()
    page = (
        tpl.replace("{{TITLE}}", esc(doc["title"]))
        .replace("{{STATS}}", stats_html)
        .replace("{{NAV}}", nav_html)
        .replace("{{BODY}}", "\n".join("          " + b for b in body_html.splitlines()))
    )
    if "{{" in page:
        left = sorted(set(re.findall(r"\{\{[A-Z_]+\}\}", page)))
        sys.exit(f"模板占位符未全部替换：{left}")

    # ---- sanity: rendered body paragraphs must equal markdown body paragraphs ----
    md_paras = [l.strip() for l in doc["body_lines"]
                if l.strip() and not l.lstrip().startswith("#")]
    page_paras = [html.unescape(m) for m in re.findall(r"<p>(.*?)</p>", body_html, flags=re.S)]
    if md_paras != page_paras:
        sys.exit("HTML 正文与 Markdown 正文不一致，已中止写入。")

    outdir = a.outdir
    os.makedirs(os.path.join(outdir, "styles"), exist_ok=True)
    os.makedirs(os.path.join(outdir, "scripts"), exist_ok=True)
    for name in ("styles/reader.css", "scripts/reader.js"):
        dst = os.path.join(outdir, name)
        if os.path.exists(dst) and not a.force:
            with open(dst, encoding="utf-8") as f:
                same = f.read() == open(os.path.join(TPL, os.path.basename(name)), encoding="utf-8").read()
            if not same:
                sys.exit(f"{dst} 已存在且内容不同；确认覆盖请加 --force")
        shutil.copyfile(os.path.join(TPL, os.path.basename(name)), dst)

    with open(os.path.join(outdir, "index.html"), "w", encoding="utf-8") as f:
        f.write(page)

    print(f"page={os.path.join(outdir, 'index.html')} chars={len(page)} "
          f"nav={len(nav_items)} paragraphs={n_paras} edits={len(doc['edits'])} "
          f"suspects={len(doc['suspects'])} body_match=True")


if __name__ == "__main__":
    main()