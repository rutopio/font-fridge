import io
import json
import unittest
import urllib.error
import urllib.parse
from unittest.mock import patch

from google_api import fetch_json, webfonts_url


class GoogleApiTest(unittest.TestCase):
    def test_key_is_stripped_and_encoded(self):
        url = webfonts_url("  a+b c\n", sort="popularity")
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)
        self.assertEqual(query, {"key": ["a+b c"], "sort": ["popularity"]})

    def test_http_error_includes_reason_without_key(self):
        key = "private-api-key"
        body = json.dumps(
            {"error": {"status": "INVALID_ARGUMENT", "message": f"Bad key {key}"}}
        ).encode()
        error = urllib.error.HTTPError(
            webfonts_url(key, sort="popularity"), 400, "Bad Request", {}, io.BytesIO(body)
        )
        with patch("urllib.request.urlopen", side_effect=error):
            with self.assertRaisesRegex(RuntimeError, "HTTP 400.*INVALID_ARGUMENT") as caught:
                fetch_json(webfonts_url(key, sort="popularity"), key)
        self.assertNotIn(key, str(caught.exception))


if __name__ == "__main__":
    unittest.main()
