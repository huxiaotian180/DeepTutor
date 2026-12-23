#!/usr/bin/env python3
"""内容核对：对照原文检查总结页里的数字与引语。

Usage: python3 fact_check.py <原文.md|source.txt> <slug>/<slug>.html

Checks:
  1. 页面里出现、原文里没有的数字（疑似与原文不一致）        -> WARN
  2. 原文里有、页面里没有出现的数字（可能遗漏，需确认是否有意舍弃） -> INFO
  3. 引语（.pull / .footer-quote / data-quote="source"）是否逐字来自原文 -> ERROR
  4. 列出原文标题，提醒逐章确认页面上的位置
Exit code 0 = no errors (warnings / info are printed for review).
"""

import re
import sys
from pathlib import Path

TEMPLATE = Path(__file__).resolve().parent.parent / "templates" / "reading-summary.html"

NUMBER = re.compile(
    r"(\d{1,3}(?:[ ,，]\d{3})+|\d+(?:\.\d+)?)\s*(%|％|个百分点|基点|美元|倍|年|万|亿|周|天|小时|位|人|家|名|个|项|条|次)?"
)
# 这些单位或数值规模说明它是一个“硬事实”；其余小整数多为序号、结构计数
ALWAYS_HARD = {"%", "％", "个百分点", "基点", "美元", "倍", "万", "亿"}
QUOTE = re.compile(r"<(blockquote|p)\b([^>]*)>([\s\S]*?)</\1>")
HEADING = re.compile(r"^#{1,3}\s+(.+?)\s*#*\s*$", re.M)
TAG = re.compile(r"<[^>]+>")


def visible_text(html: str) -> str:
    return re.sub(r"<style[\s\S]*?</style>|<script[\s\S]*?</script>", "", html)


def hard_facts(text: str) -> dict:
    """返回 {数值字符串: 原文里的写法}，只保留硬事实。"""
    found = {}
    for m in NUMBER.finditer(visible_text(text)):
        value, unit = m.group(1), m.group(2) or ""
        num = float(value.replace(" ", "").replace(",", "").replace("，", ""))
        if unit not in ALWAYS_HARD and num < 10:
            continue
        key = f"{num:g}"
        found.setdefault(key, re.sub(r"\s+", "", m.group(0)))
    return found


def normalize(text: str) -> str:
    """只保留文字、数字和字母，忽略空白与标点差异。"""
    return "".join(re.findall(r"[\u4e00-\u9fffA-Za-z0-9]", TAG.sub("", text))).lower()


def quotes(html: str):
    for m in QUOTE.finditer(html):
        attrs = m.group(2)
        is_quote = 'class="pull"' in attrs or "footer-quote" in attrs or 'data-quote="source"' in attrs
        if not is_quote:
            continue
        yield m.group(3).strip(), 'data-quote="paraphrase"' in attrs


def main() -> int:
    if len(sys.argv) != 3:
        print("Usage: python3 fact_check.py <source> <page.html>")
        return 2
    source_path, page_path = Path(sys.argv[1]), Path(sys.argv[2])
    if not source_path.is_file() or not page_path.is_file():
        print(f"ERROR  file not found: {source_path if not source_path.is_file() else page_path}")
        return 1

    source = source_path.read_text(encoding="utf-8")
    page = page_path.read_text(encoding="utf-8")
    errors, warnings, infos = [], [], []

    # 1 / 2 数字
    src_facts = hard_facts(source)
    page_facts = hard_facts(page)
    template_facts = hard_facts(TEMPLATE.read_text(encoding="utf-8")) if TEMPLATE.is_file() else {}
    unknown = [tok for key, tok in page_facts.items() if key not in src_facts and key not in template_facts]
    if unknown:
        warnings.append("页面出现、原文没有的数字（请核对是否与原文一致）：" + " ".join(unknown))
    missing = [tok for key, tok in src_facts.items() if key not in page_facts]
    if missing:
        infos.append("原文有、页面未出现的数字（确认是有意舍弃，否则补进页面）：" + " ".join(missing))

    # 3 引语
    norm_source = normalize(source)
    for text, is_paraphrase in quotes(page):
        if is_paraphrase:
            infos.append("转述型金句（非逐字引语）：" + TAG.sub("", text)[:30])
        elif normalize(text) not in norm_source:
            errors.append("引语与原文不一致：" + TAG.sub("", text)[:40])

    # 4 章节
    headings = [h.replace("**", "").strip() for h in HEADING.findall(source)]
    if headings:
        infos.append(f"原文共 {len(headings)} 个标题，逐个确认它在页面上有位置，或已写明舍弃理由：" + " ｜ ".join(headings))

    for item in errors:
        print(f"ERROR  {item}")
    for item in warnings:
        print(f"WARN   {item}")
    for item in infos:
        print(f"INFO   {item}")
    if not errors:
        print(f"OK     {page_path} — 引语均可在原文中找到")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
