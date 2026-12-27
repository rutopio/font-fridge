import io
import unittest
import urllib.error
from unittest.mock import patch

from _util import fetch_bytes

URL = "https://example.test/x?key=secret"


def http_error(code, headers=None):
    return urllib.error.HTTPError(URL, code, "err", headers or {}, io.BytesIO(b""))


class FetchBytesTest(unittest.TestCase):
    def run_fetch(self, effects):
        with (
            patch("urllib.request.urlopen", side_effect=effects) as urlopen,
            patch("time.sleep") as sleep,
            patch("sys.stderr", new_callable=io.StringIO) as stderr,
        ):
            try:
                result = fetch_bytes(URL)
            except Exception as e:  # noqa: BLE001 - returned for assertions
                result = e
        self.assertNotIn("secret", stderr.getvalue())
        return result, urlopen.call_count, [c.args[0] for c in sleep.call_args_list]

    def test_recovers_from_503_and_network_errors(self):
        effects = [http_error(503), urllib.error.URLError("reset"), io.BytesIO(b"ok")]
        self.assertEqual(self.run_fetch(effects), (b"ok", 3, [2, 4]))

    def test_honours_capped_retry_after(self):
        effects = [http_error(429, {"Retry-After": "900"}), io.BytesIO(b"ok")]
        self.assertEqual(self.run_fetch(effects), (b"ok", 2, [60]))

    def test_permanent_error_is_not_retried(self):
        result, calls, _ = self.run_fetch([http_error(404)])
        self.assertEqual((result.code, calls), (404, 1))

    def test_persistent_outage_still_raises(self):
        result, calls, waits = self.run_fetch([http_error(503) for _ in range(5)])
        self.assertEqual((result.code, calls, waits), (503, 5, [2, 4, 8, 16]))


if __name__ == "__main__":
    unittest.main()
