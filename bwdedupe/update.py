"""Tell the user when a newer release of this tool exists. Nothing is downloaded."""

from __future__ import annotations

import json
import re

from . import __version__, bwcli

REPO = "ThomLaurent/bitwarden-duplicate-merger"
LATEST_API = f"https://api.github.com/repos/{REPO}/releases/latest"
TAG = re.compile(r"v?(\d+(?:\.\d+){0,3})")


def newer_release(current: str = __version__, fetch=bwcli.fetch) -> dict | None:
    """The latest release when it is newer than `current`, as {"version", "url"}. Any failure: None."""
    try:
        tag = str(json.loads(fetch(LATEST_API, timeout=10)).get("tag_name", ""))
    except (OSError, ValueError, AttributeError):
        return None
    match = TAG.fullmatch(tag)
    if not match or bwcli.version_key(match[1]) <= bwcli.version_key(current):
        return None
    # The link is built here rather than taken from the answer.
    return {"version": match[1], "url": f"https://github.com/{REPO}/releases/tag/{tag}"}
