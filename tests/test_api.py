"""HTTP integration tests for the Mindful Minutes API."""

import json
import tempfile
import threading
import unittest
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from server import create_server
from tests.test_server import valid_state


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        db_path = Path(self.temp_dir.name) / "api.sqlite3"
        self.server = create_server("127.0.0.1", 0, db_path)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.base_url = f"http://127.0.0.1:{self.server.server_port}"

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)
        self.temp_dir.cleanup()

    def request_json(self, path, method="GET", payload=None, profile=None):
        body = None if payload is None else json.dumps(payload).encode("utf-8")
        request = Request(
            self.base_url + path,
            data=body,
            method=method,
            headers={"Content-Type": "application/json", **({"X-Kaizen-Profile": profile} if profile else {})},
        )
        with urlopen(request, timeout=2) as response:
            return response.status, dict(response.headers), json.load(response)

    def test_health_and_empty_state(self):
        status, _, health = self.request_json("/api/health")
        self.assertEqual(status, 200)
        self.assertEqual(health["status"], "ok")
        _, _, payload = self.request_json("/api/state")
        self.assertIsNone(payload["state"])

    def test_save_load_export_and_events(self):
        state = valid_state()
        status, _, saved = self.request_json(
            "/api/state", "PUT", {"state": state}
        )
        self.assertEqual(status, 200)
        self.assertEqual(saved["revision"], 1)
        _, _, loaded = self.request_json("/api/state")
        self.assertEqual(loaded["state"], state)
        _, headers, exported = self.request_json("/api/export")
        self.assertIn("attachment", headers["Content-Disposition"])
        self.assertEqual(exported["state"], state)
        _, _, events = self.request_json("/api/events")
        self.assertEqual(events["events"][0]["type"], "state_saved")

    def test_invalid_state_returns_422(self):
        with self.assertRaises(HTTPError) as context:
            self.request_json("/api/state", "PUT", {"state": {}})
        self.assertEqual(context.exception.code, 422)
        error = json.load(context.exception)
        self.assertEqual(error["error"]["message"], "State validation failed.")

    def test_profile_header_keeps_accounts_separate(self):
        state = valid_state()
        self.request_json("/api/state", "PUT", {"state": state}, "maya@example.com")
        _, _, maya = self.request_json("/api/state", profile="maya@example.com")
        _, _, alex = self.request_json("/api/state", profile="alex@example.com")
        self.assertEqual(maya["state"], state)
        self.assertIsNone(alex["state"])

    def test_reset_removes_saved_state(self):
        self.request_json("/api/state", "PUT", {"state": valid_state()})
        status, _, response = self.request_json("/api/reset", "POST")
        self.assertEqual(status, 200)
        self.assertTrue(response["ok"])
        _, _, payload = self.request_json("/api/state")
        self.assertIsNone(payload["state"])


if __name__ == "__main__":
    unittest.main()
