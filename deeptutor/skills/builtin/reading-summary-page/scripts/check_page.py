#!/usr/bin/env python3
"""Basic structure check for a generated reading-summary page.

Usage: python3 check_page.py <slug>/<slug>.html

Checks: required document metadata, leftover placeholder tokens ({{TOKEN}}),
checklist interaction hooks, and obviously remote runtime dependencies.
Exit code 0 = no blocking issues (warnings may still be printed).
"""

import re
import sys
from pathlib import Path

PLACEHOLDER_RE = re.compile(r"\{\{[A-Z0-9_]+\}\}")


def main() -> int:
    if len(sys.argv) != 2:
        print("Usage: python3 check_page.py <slug>/<slug>.html")
        return 2

    path = Path(sys.argv[1])
    if not path.is_file():
        print(f"ERROR  file not found: {path}")
        return 1

    html = path.read_text(encoding="utf-8")
    errors: list[str] = []
    warnings: list[str] = []

    if not re.search(r"<!doctype\s+html>", html, re.I):
        errors.append("missing <!DOCTYPE html>")
    if not re.search(r"<html[^>]+lang\s*=", html, re.I):
        errors.append("missing lang on <html>")
    if not re.search(r"<meta[^>]+charset\s*=", html, re.I):
        errors.append("missing <meta charset>")
    if not re.search(r"<meta[^>]+name=[\"']viewport[\"']", html, re.I):
        errors.append("missing viewport meta")
    if not re.search(r"<body[\s>]", html, re.I):
        errors.append("missing <body>")
    if "<style" not in html and 'rel="stylesheet"' not in html and "rel='stylesheet'" not in html:
        warnings.append("no styles found in the document")

    leftovers = sorted(set(PLACEHOLDER_RE.findall(html)))
    if leftovers:
        errors.append("unfilled placeholders: " + ", ".join(leftovers))

    # 引语必须标明是逐字引用还是转述，fact_check.py 据此逐字比对
    for cls in ("pull", "footer-quote"):
        if f'class="{cls}"' in html and not re.search(rf'class="{cls}"[^>]*data-quote="(source|paraphrase)"', html):
            errors.append(f'.{cls} must carry data-quote="source" or data-quote="paraphrase"')

    if 'class="try-check"' in html:
        for hook in ("doneCount", "totalCount", "actionBar", "actionMsg", "resetChecks"):
            if f'id="{hook}"' not in html and f"id='{hook}'" not in html:
                errors.append(f"checklist interaction hook missing: #{hook}")
        if not re.search(r"<script[^>]+type=[\"']module[\"']", html):
            errors.append("checklist exists but no module script was found")

    if re.search(r"<script[^>]+src=[\"']https?://", html, re.I):
        errors.append("remote script dependency found; keep the page self-contained")
    if re.search(r"<link[^>]+rel=[\"']stylesheet[\"'][^>]+href=[\"']https?://", html, re.I):
        errors.append("remote stylesheet found; keep the page self-contained")

    if len(re.sub(r"<[^>]+>", "", html).strip()) < 300:
        warnings.append("very little visible text; verify the page has meaningful content")

    if errors:
        for item in errors:
            print(f"ERROR  {item}")
    for item in warnings:
        print(f"WARN   {item}")
    if not errors:
        print(f"OK     {path} — structure check passed ({len(html)} chars)")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())