#!/usr/bin/env python3
"""Mindful Minutes local application server.

Serves the static frontend and persists its simulated application state in SQLite.
Uses only the Python standard library.
"""

from __future__ import annotations

import argparse
import getpass
import hashlib
import hmac
import json
import logging
import mimetypes
import re
import secrets
import sqlite3
import threading
import time
from datetime import datetime, timezone
from http import HTTPStatus
from http.cookies import CookieError, SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent
DEFAULT_DB = ROOT / ".data" / "mindful_minutes.sqlite3"
MAX_BODY_BYTES = 5 * 1024 * 1024
SCHEMA_VERSION = 2
SESSION_COOKIE = "kaizen_session"
SESSION_SECONDS = 30 * 24 * 60 * 60
PASSWORD_ITERATIONS = 600_000
PUBLIC_FILES = {
    "/", "/index.html", "/app.js", "/kaizen.css", "/nature.css",
    "/manifest.webmanifest", "/service-worker.js", "/assets/pip-panda.png",
    "/assets/kaizen-icon-192.png", "/assets/kaizen-icon-512.png",
}


def account_email(value: Any) -> str:
    if not isinstance(value, str):
        return ""
    email = value.strip().lower()
    return email if len(email) <= 254 and re.fullmatch(r"[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+", email, re.ASCII) and email.isascii() else ""


def valid_password(password: Any) -> bool:
    return isinstance(password, str) and 12 <= len(password) <= 256 and all(
        not 0xD800 <= ord(char) <= 0xDFFF for char in password
    )


def password_hash(password: str, salt: bytes) -> bytes:
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt, PASSWORD_ITERATIONS)


def token_digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def utc_now() -> str:
    """Return an ISO-8601 UTC timestamp."""
    return datetime.now(timezone.utc).isoformat()


def validate_state(state: Any) -> list[str]:
    """Return human-readable validation errors for a frontend state object."""
    errors: list[str] = []
    if not isinstance(state, dict):
        return ["State must be a JSON object."]
    if not isinstance(state.get("version"), int):
        errors.append("version must be an integer.")
    if state.get("version") == 4:
        return errors + validate_v4_state(state)
    selected = state.get("selected")
    profiles = state.get("profiles")
    if not isinstance(selected, str) or not selected:
        errors.append("selected must be a non-empty string.")
    if not isinstance(profiles, dict) or not profiles:
        errors.append("profiles must be a non-empty object.")
        return errors
    if selected not in profiles:
        errors.append("selected must identify an existing profile.")
    if len(profiles) > 200:
        errors.append("profiles cannot contain more than 200 entries.")
    for key, profile in profiles.items():
        prefix = f"profiles.{key}"
        if not isinstance(key, str) or not key:
            errors.append("Every profile key must be a non-empty string.")
            continue
        if not isinstance(profile, dict):
            errors.append(f"{prefix} must be an object.")
            continue
        for field in ("name", "role", "concern"):
            if not isinstance(profile.get(field), str):
                errors.append(f"{prefix}.{field} must be a string.")
        for field in ("tags", "usage", "reflections"):
            if not isinstance(profile.get(field), list):
                errors.append(f"{prefix}.{field} must be an array.")
        for field in ("limits", "goal", "purposes"):
            if not isinstance(profile.get(field), dict):
                errors.append(f"{prefix}.{field} must be an object.")
        usage = profile.get("usage", [])
        if isinstance(usage, list):
            if len(usage) > 10000:
                errors.append(f"{prefix}.usage exceeds 10,000 records.")
            for index, record in enumerate(usage[:10000]):
                if not isinstance(record, dict):
                    errors.append(f"{prefix}.usage[{index}] must be an object.")
                    continue
                if not isinstance(record.get("app"), str):
                    errors.append(f"{prefix}.usage[{index}].app must be a string.")
                minutes = record.get("minutes")
                if not isinstance(minutes, (int, float)) or minutes < 0 or minutes > 1440:
                    errors.append(
                        f"{prefix}.usage[{index}].minutes must be between 0 and 1440."
                    )
                if not isinstance(record.get("date"), str):
                    errors.append(f"{prefix}.usage[{index}].date must be a string.")
        if len(errors) >= 50:
            errors.append("Validation stopped after 50 errors.")
            break
    return errors


def validate_v4_state(state: dict[str, Any]) -> list[str]:
    """Validate the single-user Kaizen screen-time state schema."""
    errors: list[str] = []
    user = state.get("user")
    if not isinstance(user, dict) or not isinstance(user.get("name"), str):
        errors.append("user.name must be a string.")
    required_arrays = (
        "apps", "usage", "sessions", "reflections", "experiments",
        "dailyReflections", "weeklyReviews",
    )
    for field in required_arrays:
        if not isinstance(state.get(field), list):
            errors.append(f"{field} must be an array.")
    apps = state.get("apps", [])
    if isinstance(apps, list):
        if len(apps) > 500:
            errors.append("apps cannot contain more than 500 entries.")
        app_ids: set[str] = set()
        for index, app in enumerate(apps):
            if not isinstance(app, dict):
                errors.append(f"apps[{index}] must be an object.")
                continue
            for field in ("id", "name", "category"):
                if not isinstance(app.get(field), str) or not app.get(field):
                    errors.append(f"apps[{index}].{field} must be a non-empty string.")
            app_id = app.get("id")
            if isinstance(app_id, str):
                if app_id in app_ids:
                    errors.append(f"apps[{index}].id must be unique.")
                app_ids.add(app_id)
            limit = app.get("limit", 0)
            if not isinstance(limit, (int, float)) or limit < 0 or limit > 1440:
                errors.append(f"apps[{index}].limit must be between 0 and 1440.")
        validate_records(state.get("usage", []), "usage", app_ids, errors)
        validate_records(state.get("sessions", []), "sessions", app_ids, errors)
        validate_records(state.get("reflections", []), "reflections", app_ids, errors)
    active = state.get("activeSession")
    if active is not None and not isinstance(active, dict):
        errors.append("activeSession must be an object or null.")
    if len(errors) > 50:
        return errors[:50] + ["Validation stopped after 50 errors."]
    return errors


def validate_records(
    records: Any, field: str, app_ids: set[str], errors: list[str]
) -> None:
    """Validate shared fields for usage, session, and reflection records."""
    if not isinstance(records, list):
        return
    if len(records) > 20000:
        errors.append(f"{field} exceeds 20,000 records.")
    for index, record in enumerate(records[:20000]):
        if not isinstance(record, dict):
            errors.append(f"{field}[{index}] must be an object.")
            continue
        if not isinstance(record.get("id"), str) or not record.get("id"):
            errors.append(f"{field}[{index}].id must be a non-empty string.")
        if not isinstance(record.get("date"), str):
            errors.append(f"{field}[{index}].date must be a string.")
        app_id = record.get("appId")
        if not isinstance(app_id, str) or app_id not in app_ids:
            errors.append(f"{field}[{index}].appId must identify an existing app.")
        if field == "usage":
            minutes = record.get("minutes")
            if not isinstance(minutes, (int, float)) or minutes < 0 or minutes > 1440:
                errors.append(
                    f"{field}[{index}].minutes must be between 0 and 1440."
                )
        if field == "sessions":
            minutes = record.get("actualMinutes")
            if not isinstance(minutes, (int, float)) or minutes < 0 or minutes > 1440:
                errors.append(
                    f"{field}[{index}].actualMinutes must be between 0 and 1440."
                )


class StateStore:
    """Thread-safe SQLite persistence for the shared simulated state."""

    def __init__(self, db_path: Path):
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self.initialize()

    def connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.db_path, timeout=10)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        connection.execute("PRAGMA journal_mode = WAL")
        return connection

    def initialize(self) -> None:
        with self._lock, self.connect() as connection:
            connection.executescript(
                """
                CREATE TABLE IF NOT EXISTS metadata (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS app_state (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    state_json TEXT NOT NULL,
                    revision INTEGER NOT NULL DEFAULT 1,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS profile_state (
                    email TEXT PRIMARY KEY,
                    state_json TEXT NOT NULL,
                    revision INTEGER NOT NULL DEFAULT 1,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS accounts (
                    email TEXT PRIMARY KEY,
                    salt BLOB NOT NULL,
                    password_hash BLOB NOT NULL
                );
                CREATE TABLE IF NOT EXISTS account_sessions (
                    token_hash TEXT PRIMARY KEY,
                    email TEXT NOT NULL REFERENCES accounts(email) ON DELETE CASCADE,
                    expires_at INTEGER NOT NULL
                );
                CREATE INDEX IF NOT EXISTS account_sessions_expiry ON account_sessions(expires_at);
                CREATE TABLE IF NOT EXISTS audit_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    event_type TEXT NOT NULL,
                    detail_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                """
            )
            connection.execute(
                "INSERT OR REPLACE INTO metadata(key, value) VALUES(?, ?)",
                ("schema_version", str(SCHEMA_VERSION)),
            )

    def set_password(self, email: str, password: str, *, operator: bool = False) -> bytes | None:
        """Reserve new emails for sign-up and let the database operator recover old profiles."""
        salt = secrets.token_bytes(16)
        hashed = password_hash(password, salt)
        with self._lock, self.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            if operator:
                connection.execute("""
                    INSERT INTO accounts VALUES (?, ?, ?) ON CONFLICT(email)
                    DO UPDATE SET salt = excluded.salt, password_hash = excluded.password_hash
                    """, (email, salt, hashed))
                connection.execute("DELETE FROM account_sessions WHERE email = ?", (email,))
                return hashed
            if connection.execute("SELECT 1 FROM profile_state WHERE email = ?", (email,)).fetchone():
                return None
            created = connection.execute(
                "INSERT OR IGNORE INTO accounts VALUES (?, ?, ?)", (email, salt, hashed)
            )
            return hashed if created.rowcount == 1 else None

    def verify_password(self, email: str, password: str) -> bytes | None:
        with self.connect() as connection:
            row = connection.execute(
                "SELECT salt, password_hash FROM accounts WHERE email = ?", (email,)
            ).fetchone()
        candidate = password_hash(password, row["salt"] if row else bytes(16))
        matches = hmac.compare_digest(candidate, row["password_hash"] if row else bytes(32))
        return candidate if matches and row else None

    def new_session(self, email: str, verified_hash: bytes) -> str | None:
        token = secrets.token_urlsafe(32)
        now = int(time.time())
        with self._lock, self.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            row = connection.execute(
                "SELECT password_hash FROM accounts WHERE email = ?", (email,)
            ).fetchone()
            if row is None or not hmac.compare_digest(row["password_hash"], verified_hash):
                return None
            connection.execute("DELETE FROM account_sessions WHERE expires_at <= ?", (now,))
            connection.execute("INSERT INTO account_sessions VALUES (?, ?, ?)",
                               (token_digest(token), email, now + SESSION_SECONDS))
        return token

    def session_email(self, token: str) -> str | None:
        if not token:
            return None
        with self.connect() as connection:
            row = connection.execute(
                "SELECT email FROM account_sessions WHERE token_hash = ? AND expires_at > ?",
                (token_digest(token), int(time.time())),
            ).fetchone()
        return row["email"] if row else None

    def end_session(self, token: str) -> None:
        if token:
            with self._lock, self.connect() as connection:
                connection.execute("DELETE FROM account_sessions WHERE token_hash = ?", (token_digest(token),))

    def get_state(self, profile: str | None = None) -> dict[str, Any]:
        with self._lock, self.connect() as connection:
            if profile:
                row = connection.execute("SELECT state_json, revision, updated_at FROM profile_state WHERE email = ?", (profile,)).fetchone()
            else:
                row = connection.execute("SELECT state_json, revision, updated_at FROM app_state WHERE id = 1").fetchone()
        if row is None:
            return {"state": None, "revision": 0, "updated_at": None}
        return {
            "state": json.loads(row["state_json"]),
            "revision": row["revision"],
            "updated_at": row["updated_at"],
        }

    def save_state(self, state: dict[str, Any], profile: str | None = None) -> dict[str, Any]:
        encoded = json.dumps(state, ensure_ascii=False, separators=(",", ":"))
        now = utc_now()
        with self._lock, self.connect() as connection:
            current = connection.execute("SELECT revision FROM profile_state WHERE email = ?", (profile,)).fetchone() if profile else connection.execute("SELECT revision FROM app_state WHERE id = 1").fetchone()
            revision = (current["revision"] if current else 0) + 1
            if profile:
                connection.execute("""
                INSERT INTO profile_state(email, state_json, revision, updated_at)
                VALUES(?, ?, ?, ?) ON CONFLICT(email) DO UPDATE SET
                    state_json = excluded.state_json, revision = excluded.revision,
                    updated_at = excluded.updated_at
                """, (profile, encoded, revision, now))
            else:
                connection.execute(
                """
                INSERT INTO app_state(id, state_json, revision, updated_at)
                VALUES(1, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    state_json = excluded.state_json,
                    revision = excluded.revision,
                    updated_at = excluded.updated_at
                """,
                (encoded, revision, now),
            )
            self._audit(connection, "state_saved", {"revision": revision, "profile": profile or "default"})
        return {"revision": revision, "updated_at": now}

    def reset(self, profile: str | None = None) -> None:
        with self._lock, self.connect() as connection:
            if profile:
                connection.execute("DELETE FROM profile_state WHERE email = ?", (profile,))
            else:
                connection.execute("DELETE FROM app_state WHERE id = 1")
            self._audit(connection, "state_reset", {"profile": profile or "default"})

    def events(self, limit: int = 25, profile: str | None = None) -> list[dict[str, Any]]:
        limit = max(1, min(limit, 100))
        with self._lock, self.connect() as connection:
            rows = connection.execute(
                """
                SELECT id, event_type, detail_json, created_at
                FROM audit_events
                WHERE ? IS NULL OR json_extract(detail_json, '$.profile') = ?
                ORDER BY id DESC LIMIT ?
                """,
                (profile, profile, limit),
            ).fetchall()
        return [
            {
                "id": row["id"],
                "type": row["event_type"],
                "detail": json.loads(row["detail_json"]),
                "created_at": row["created_at"],
            }
            for row in rows
        ]

    @staticmethod
    def _audit(
        connection: sqlite3.Connection, event_type: str, detail: dict[str, Any]
    ) -> None:
        connection.execute(
            """
            INSERT INTO audit_events(event_type, detail_json, created_at)
            VALUES(?, ?, ?)
            """,
            (event_type, json.dumps(detail), utc_now()),
        )


def make_handler(store: StateStore, secure_cookies: bool = False):
    """Create a request handler bound to one StateStore."""

    attempts: dict[str, tuple[float, int]] = {}
    attempts_lock = threading.Lock()

    class MindfulHandler(SimpleHTTPRequestHandler):
        server_version = "MindfulMinutes/1.0"

        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(ROOT), **kwargs)

        def end_headers(self) -> None:
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("X-Frame-Options", "DENY")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header(
                "Content-Security-Policy",
                "default-src 'self'; img-src 'self' data:; "
                "style-src 'self' 'unsafe-inline'; script-src 'self'; "
                "connect-src 'self'; form-action 'self'; base-uri 'none'",
            )
            super().end_headers()

        def session_token(self) -> str:
            cookie = SimpleCookie()
            try:
                cookie.load(self.headers.get("Cookie", ""))
            except CookieError:
                return ""
            value = cookie.get(SESSION_COOKIE)
            return value.value if value and re.fullmatch(r"[A-Za-z0-9_-]{43}", value.value) else ""

        def require_profile(self) -> str | None:
            email = store.session_email(self.session_token())
            if not email:
                self.send_error_json(HTTPStatus.UNAUTHORIZED, "Sign in to continue.")
            elif self.headers.get("X-Kaizen-Expected-Account", email) != email:
                self.send_error_json(HTTPStatus.CONFLICT, "The signed-in account has changed.")
                return None
            return email

        def same_origin(self) -> bool:
            origin = self.headers.get("Origin")
            host = self.headers.get("Host")
            scheme = "https" if secure_cookies else "http"
            if origin is None or origin == f"{scheme}://{host}":
                return True
            self.send_error_json(HTTPStatus.FORBIDDEN, "Request must come from Kaizen.")
            return False

        def session_cookie(self, token: str, max_age: int) -> str:
            secure = "; Secure" if secure_cookies else ""
            return f"{SESSION_COOKIE}={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age={max_age}{secure}"

        def allow_auth_attempt(self) -> bool:
            now = time.monotonic()
            client = self.client_address[0]
            with attempts_lock:
                for address, (started_at, _) in list(attempts.items()):
                    if now - started_at >= 60:
                        del attempts[address]
                started_at, count = attempts.get(client, (now, 0))
                if count < 12 and (client in attempts or len(attempts) < 2048):
                    attempts[client] = (started_at, count + 1)
                    return True
            self.send_error_json(HTTPStatus.TOO_MANY_REQUESTS, "Too many attempts. Try again in a minute.")
            return False

        def do_HEAD(self) -> None:  # noqa: N802
            if urlparse(self.path).path in PUBLIC_FILES:
                super().do_HEAD()
            else:
                self.send_error(HTTPStatus.NOT_FOUND)

        def do_GET(self) -> None:  # noqa: N802
            path = urlparse(self.path).path
            if path == "/api/health":
                self.send_json({
                    "status": "ok", "service": "mindful-minutes",
                    "schema_version": SCHEMA_VERSION, "persistence": "sqlite",
                })
            elif path in {"/api/state", "/api/export", "/api/events"}:
                email = self.require_profile()
                if not email:
                    return
                if path == "/api/events":
                    self.send_json({"events": store.events(profile=email)})
                else:
                    headers = {"Content-Disposition": "attachment; filename=kaizen-export.json"} if path == "/api/export" else None
                    self.send_json({**store.get_state(email), "email": email}, headers=headers)
            elif path in PUBLIC_FILES:
                super().do_GET()
            else:
                self.send_error_json(HTTPStatus.NOT_FOUND, "Page not found.")

        def do_PUT(self) -> None:  # noqa: N802
            if urlparse(self.path).path != "/api/state":
                self.send_error_json(HTTPStatus.NOT_FOUND, "API endpoint not found.")
                return
            if not self.same_origin():
                return
            email = self.require_profile()
            if not email:
                return
            payload = self.read_json_body()
            if payload is None:
                return
            state = payload.get("state") if isinstance(payload, dict) else None
            errors = validate_state(state)
            if errors:
                self.send_error_json(HTTPStatus.UNPROCESSABLE_ENTITY, "State validation failed.", {"errors": errors})
                return
            if state["version"] == 4:
                state["user"]["email"] = email
            self.send_json({"ok": True, **store.save_state(state, email)})

        def do_POST(self) -> None:  # noqa: N802
            if not self.same_origin():
                return
            path = urlparse(self.path).path
            if path in {"/api/signup", "/api/login"}:
                self.authenticate(path == "/api/signup")
            elif path == "/api/logout":
                store.end_session(self.session_token())
                self.send_json({"ok": True}, headers={"Set-Cookie": self.session_cookie("", 0)})
            elif path == "/api/reset":
                email = self.require_profile()
                if email:
                    store.reset(email)
                    self.send_json({"ok": True})
            else:
                self.send_error_json(HTTPStatus.NOT_FOUND, "API endpoint not found.")

        def authenticate(self, signup: bool) -> None:
            if not self.allow_auth_attempt():
                return
            payload = self.read_json_body(max_bytes=8192)
            if payload is None:
                return
            email = account_email(payload.get("email")) if isinstance(payload, dict) else ""
            password = payload.get("password") if isinstance(payload, dict) else None
            if not email or not valid_password(password):
                status = HTTPStatus.BAD_REQUEST if signup else HTTPStatus.UNAUTHORIZED
                message = "Enter a valid email and a password of 12 to 256 characters." if signup else "Email or password is incorrect."
                self.send_error_json(status, message)
                return
            verified_hash = store.set_password(email, password) if signup else store.verify_password(email, password)
            if signup and not verified_hash:
                self.send_error_json(HTTPStatus.CONFLICT, "This email already has a profile. Sign in or contact the server operator.")
                return
            token = store.new_session(email, verified_hash) if verified_hash else None
            if not token:
                self.send_error_json(HTTPStatus.UNAUTHORIZED, "Email or password is incorrect.")
                return
            store.end_session(self.session_token())
            self.send_json({**store.get_state(email), "email": email}, headers={
                "Set-Cookie": self.session_cookie(token, SESSION_SECONDS)
            })

        def read_json_body(self, max_bytes: int = MAX_BODY_BYTES) -> Any | None:
            if self.headers.get_content_type() != "application/json":
                self.send_error_json(HTTPStatus.UNSUPPORTED_MEDIA_TYPE, "Send JSON with Content-Type application/json.")
                return None
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                self.send_error_json(HTTPStatus.BAD_REQUEST, "Invalid Content-Length.")
                return None
            if length <= 0:
                self.send_error_json(HTTPStatus.BAD_REQUEST, "Request body is required.")
                return None
            if length > max_bytes:
                self.send_error_json(
                    HTTPStatus.REQUEST_ENTITY_TOO_LARGE,
                    f"Request body exceeds {max_bytes} bytes.",
                )
                return None
            try:
                payload = json.loads(self.rfile.read(length))
                if payload is None:
                    self.send_error_json(HTTPStatus.BAD_REQUEST, "Body must contain a JSON object.")
                return payload
            except (UnicodeDecodeError, json.JSONDecodeError):
                self.send_error_json(HTTPStatus.BAD_REQUEST, "Body must be valid JSON.")
                return None

        def send_json(
            self,
            payload: Any,
            status: HTTPStatus = HTTPStatus.OK,
            headers: dict[str, str] | None = None,
        ) -> None:
            body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            for name, value in (headers or {}).items():
                self.send_header(name, value)
            self.end_headers()
            self.wfile.write(body)

        def send_error_json(
            self,
            status: HTTPStatus,
            message: str,
            extra: dict[str, Any] | None = None,
        ) -> None:
            self.send_json(
                {"error": {"status": status.value, "message": message, **(extra or {})}},
                status,
            )

        def log_message(self, format_string: str, *args: Any) -> None:
            logging.info("%s - %s", self.address_string(), format_string % args)

    return MindfulHandler


def create_server(host: str, port: int, db_path: Path, secure_cookies: bool = False) -> ThreadingHTTPServer:
    """Create the configured HTTP server."""
    store = StateStore(db_path)
    return ThreadingHTTPServer((host, port), make_handler(store, secure_cookies))


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--secure-cookies", action="store_true", help="Require HTTPS at the reverse proxy")
    parser.add_argument("--set-password", metavar="EMAIL", help="Set or reset an account password via a terminal prompt")
    args = parser.parse_args()
    if not args.set_password and not args.secure_cookies and args.host not in {"127.0.0.1", "localhost"}:
        parser.error("Non-loopback binding requires --secure-cookies behind an HTTPS reverse proxy.")
    return args


def main() -> None:
    args = parse_args()
    if args.set_password:
        email = account_email(args.set_password)
        if not email:
            raise SystemExit("Enter a valid account email.")
        password = getpass.getpass("New password: ")
        if not valid_password(password):
            raise SystemExit("Passwords must have 12 to 256 characters.")
        if password != getpass.getpass("Confirm password: "):
            raise SystemExit("Passwords did not match.")
        StateStore(args.db).set_password(email, password, operator=True)
        print("Password set. Existing account sessions were revoked.")
        return
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    server = create_server(args.host, args.port, args.db, args.secure_cookies)
    logging.info("Mindful Minutes running at http://%s:%s", args.host, server.server_port)
    logging.info("SQLite database: %s", args.db)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        logging.info("Shutting down")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
