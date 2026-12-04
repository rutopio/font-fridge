"""Read Google Fonts JSON without exposing API keys in HTTP errors."""

import json
import urllib.error
import urllib.parse
import urllib.request


def webfonts_url(api_key, **params):
    query = urllib.parse.urlencode({"key": api_key.strip(), **params})
    return f"https://www.googleapis.com/webfonts/v1/webfonts?{query}"


def fetch_json(url, api_key=""):
    req = urllib.request.Request(url, headers={"User-Agent": "font-harvester/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        try:
            details = json.loads(error.read(8192)).get("error", {})
        except (ValueError, UnicodeDecodeError):
            details = {}
        status = details.get("status") or "UNKNOWN"
        message = details.get("message") or error.reason
        key = api_key.strip()
        for secret in (api_key, key, urllib.parse.quote_plus(key)):
            if secret:
                message = str(message).replace(secret, "[REDACTED]")
        raise RuntimeError(
            f"Google Fonts API HTTP {error.code} ({status}): {message}"
        ) from None
