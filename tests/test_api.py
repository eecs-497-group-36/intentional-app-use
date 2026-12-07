"""HTTP integration tests for Kaizen accounts and profile data."""

import json
import tempfile
import threading
import unittest
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from server import StateStore, create_server
from tests.test_server import valid_state

PASSWORD = "River cedar orbit 47"


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp_dir.name) / "api.sqlite3"
        self.server = create_server("127.0.0.1", 0, self.db_path)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.base_url = f"http://127.0.0.1:{self.server.server_port}"

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)
        self.temp_dir.cleanup()

    def request_json(self, path, method="GET", payload=None, cookie=None, headers=None):
        body = None if payload is None else json.dumps(payload).encode("utf-8")
        request = Request(
            self.base_url + path,
            data=body,
            method=method,
            headers={"Content-Type": "application/json",
                     **({"Cookie": cookie} if cookie else {}), **(headers or {})},
        )
        with urlopen(request, timeout=5) as response:
            return response.status, dict(response.headers), json.load(response)

    def authenticate(self, email="riley@example.test", login=False, password=PASSWORD):
        _, headers, profile = self.request_json(
            "/api/login" if login else "/api/signup", "POST",
            {"email": email, "password": password},
        )
        return headers["Set-Cookie"], profile

    def assert_http_error(self, expected, *args, **kwargs):
        with self.assertRaises(HTTPError) as error:
            self.request_json(*args, **kwargs)
        self.assertEqual(error.exception.code, expected)
        return json.load(error.exception)

    def test_health_and_protected_routes(self):
        status, _, health = self.request_json("/api/health")
        self.assertEqual(status, 200)
        self.assertEqual(health["status"], "ok")
        identity_header = {"X-Kaizen-Profile": "riley@example.test"}
        for path in ("/api/state", "/api/export", "/api/events"):
            self.assert_http_error(401, path, headers=identity_header)
        self.assert_http_error(401, "/api/state", "PUT", {"state": valid_state()})
        self.assert_http_error(401, "/api/reset", "POST")

    def test_signup_saves_and_returns_same_profile_in_another_session(self):
        header, account = self.authenticate("Riley@example.test")
        self.assertIn("HttpOnly", header)
        self.assertIn("SameSite=Strict", header)
        self.assertNotIn("Secure", header)  # Local HTTP
        self.assertEqual(account["email"], "riley@example.test")
        self.assertIsNone(account["state"])
        cookie = header.split(";")[0]
        state = valid_state()
        status, _, saved = self.request_json("/api/state", "PUT", {"state": state}, cookie)
        self.assertEqual(status, 200)
        self.assertEqual(saved["revision"], 1)
        returning, restored = self.authenticate(login=True)
        self.assertNotEqual(returning.split(";")[0], cookie)
        self.assertEqual(restored["state"], state)
        _, headers, exported = self.request_json("/api/export", cookie=returning.split(";")[0])
        self.assertIn("attachment", headers["Content-Disposition"])
        self.assertEqual(exported["state"], state)
        _, _, events = self.request_json("/api/events", cookie=cookie)
        self.assertEqual(events["events"][0]["type"], "state_saved")

    def test_invalid_state_and_cross_origin_write(self):
        cookie = self.authenticate()[0].split(";")[0]
        error = self.assert_http_error(422, "/api/state", "PUT", {"state": {}}, cookie)
        self.assertEqual(error["error"]["message"], "State validation failed.")
        self.assert_http_error(403, "/api/reset", "POST", cookie=cookie,
                               headers={"Origin": "https://unrelated.example"})

    def test_cookies_keep_profiles_and_audit_events_separate(self):
        riley = self.authenticate()[0].split(";")[0]
        alex = self.authenticate("alex@example.test")[0].split(";")[0]
        self.request_json("/api/state", "PUT", {"state": valid_state()}, riley)
        _, _, profile = self.request_json("/api/state", cookie=alex,
                                          headers={"X-Kaizen-Profile": "riley@example.test"})
        self.assertEqual(profile["email"], "alex@example.test")
        self.assertIsNone(profile["state"])
        self.assert_http_error(409, "/api/state", "PUT", {"state": valid_state()}, alex,
                               {"X-Kaizen-Expected-Account": "riley@example.test"})
        _, _, events = self.request_json("/api/events", cookie=alex)
        self.assertEqual(events["events"], [])

    def test_reset_clears_saved_state_and_logout_revokes_token(self):
        cookie = self.authenticate()[0].split(";")[0]
        self.request_json("/api/state", "PUT", {"state": valid_state()}, cookie)
        self.request_json("/api/reset", "POST", cookie=cookie)
        _, _, payload = self.request_json("/api/state", cookie=cookie)
        self.assertIsNone(payload["state"])
        _, headers, _ = self.request_json("/api/logout", "POST", cookie=cookie)
        self.assertIn("Max-Age=0", headers["Set-Cookie"])
        self.assert_http_error(401, "/api/state", cookie=cookie)
        self.authenticate(login=True)

    def test_legacy_profile_requires_operator_enrollment(self):
        store = StateStore(self.db_path)
        state = valid_state()
        store.save_state(state, "riley@example.test")
        credentials = {"email": "riley@example.test", "password": PASSWORD}
        self.assert_http_error(409, "/api/signup", "POST", credentials)
        self.assert_http_error(401, "/api/login", "POST", credentials)
        store.set_password(credentials["email"], PASSWORD, operator=True)
        old_cookie, profile = self.authenticate(login=True)
        self.assertEqual(profile["state"], state)
        replacement = "New password 92 cactus"
        store.set_password(credentials["email"], replacement, operator=True)
        self.assert_http_error(401, "/api/state", cookie=old_cookie.split(";")[0])
        self.assert_http_error(401, "/api/login", "POST", credentials)
        self.assertEqual(self.authenticate(login=True, password=replacement)[1]["state"], state)

    def test_proxy_mode_marks_session_cookie_secure(self):
        with create_server("127.0.0.1", 0, self.db_path, secure_cookies=True) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                self.base_url = f"http://127.0.0.1:{server.server_port}"
                origin = self.base_url.replace("http:", "https:")
                _, headers, _ = self.request_json(
                    "/api/signup", "POST", {"email": "riley@example.test", "password": PASSWORD},
                    headers={"Origin": origin},
                )
                self.assertIn("; Secure", headers["Set-Cookie"])
            finally:
                server.shutdown()
                thread.join(timeout=2)

    def test_private_files_are_not_served(self):
        for path in ("/.data/mindful_minutes.sqlite3", "/.git/HEAD", "/server.py", "/assets/"):
            for method in ("GET", "HEAD"):
                with self.assertRaises(HTTPError) as error:
                    urlopen(Request(self.base_url + path, method=method), timeout=5)
                self.assertEqual(error.exception.code, 404)


if __name__ == "__main__":
    unittest.main()
