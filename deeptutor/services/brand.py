"""Runtime brand-name substitution for prompts and server-side copy."""

from __future__ import annotations

import re
from typing import Any

DEFAULT_BRAND_NAME = "chazuo"

# ``{brand}`` is the explicit placeholder; the literal product names stay
# supported so old prompt packs and residual "DeepTutor" copy follow the same
# runtime setting without editing every file.
_BRAND_TOKEN = re.compile(r"\{brand\}|(?<![A-Za-z0-9_])(?:chazuo|DeepTutor)(?![A-Za-z0-9_])")


def resolve_brand_name(brand: str | None = None) -> str:
    if brand:
        return brand
    from deeptutor.services.config.runtime_settings import get_brand_name

    return get_brand_name()


def apply_brand(value: Any, brand: str | None = None) -> Any:
    """Replace brand placeholders in strings, recursively for prompt packs."""
    resolved = resolve_brand_name(brand)
    if isinstance(value, str):
        if not value:
            return value
        return _BRAND_TOKEN.sub(resolved, value)
    if isinstance(value, dict):
        return {key: apply_brand(item, resolved) for key, item in value.items()}
    if isinstance(value, list):
        return [apply_brand(item, resolved) for item in value]
    return value
