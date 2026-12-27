"""Shared utilities for harvester scripts.

Eliminates boilerplate JSON load/save, path resolution, and arg parsing
that was duplicated across 14+ scripts.
"""

import http.client
import json
import os
import sys
import time
import urllib.error
import urllib.request

_HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_FONTS_JSON = os.path.join(_HERE, "..", "..", "src", "data", "fonts.json")


# Statuses worth another try; any other HTTP error is raised immediately.
RETRY_STATUSES = {408, 429, 500, 502, 503, 504}


def fetch_bytes(req, timeout=30, attempts=5):
    """GET a URL or Request, retrying transient failures with backoff.

    Waits 2, 4, 8, 16s between attempts (or Retry-After, capped at 60s). The
    last error propagates, so a real outage still fails the harvest.
    """
    for attempt in range(1, attempts + 1):
        wait = 2**attempt
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code not in RETRY_STATUSES or attempt == attempts:
                raise
            retry_after = (e.headers.get("Retry-After") or "") if e.headers else ""
            if retry_after.isdigit():
                wait = min(max(wait, int(retry_after)), 60)
            reason = f"HTTP {e.code}"
        except (OSError, http.client.HTTPException) as e:
            # URLError, timeouts, resets and truncated bodies.
            if attempt == attempts:
                raise
            reason = f"{type(e).__name__} ({getattr(e, 'reason', e)})"
        # No URL here: the webfonts API carries its key in the query string.
        print(
            f"  {reason}, retry {attempt}/{attempts - 1} in {wait}s…", file=sys.stderr
        )
        time.sleep(wait)


def resolve_dataset_path(argv=None):
    """Return the absolute path to fonts.json from CLI args or the default."""
    args = argv if argv is not None else sys.argv[1:]
    positional = [a for a in args if not a.startswith("--")]
    path = positional[0] if positional else DEFAULT_FONTS_JSON
    return os.path.abspath(path)


def load_dataset(path=None):
    """Load and return (records, path)."""
    if path is None:
        path = resolve_dataset_path()
    with open(path, encoding="utf-8") as fh:
        return json.load(fh), path


def save_dataset(records, path):
    """Write records back to the dataset file."""
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(records, fh, indent=2, ensure_ascii=False)


def parse_harvester_args(argv=None):
    """Parse common --ids=, --limit=, --force flags.

    Returns a dict: {path, ids: set|None, limit: int|None, force: bool}.
    """
    args = argv if argv is not None else sys.argv[1:]
    positional = [a for a in args if not a.startswith("--")]

    path = positional[0] if positional else DEFAULT_FONTS_JSON
    path = os.path.abspath(path)

    ids = None
    limit = None
    force = False

    for a in args:
        if a.startswith("--ids="):
            ids = {s for s in a.split("=", 1)[1].split(",") if s}
        elif a.startswith("--limit"):
            if "=" in a:
                limit = int(a.split("=", 1)[1])
            else:
                idx = args.index(a)
                limit = int(args[idx + 1]) if idx + 1 < len(args) else None
        elif a == "--force":
            force = True

    return {"path": path, "ids": ids, "limit": limit, "force": force}
