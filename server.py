#!/usr/bin/env python3
"""Mindful Minutes local application server.

Serves the static frontend and persists its simulated application state in SQLite.
Uses only the Python standard library.
"""

from __future__ import annotations

import argparse
import json
import logging
import mimetypes
import sqlite3
import threading
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent
DEFAULT_DB = ROOT / ".data" / "mindful_minutes.sqlite3"
MAX_BODY_BYTES = 5 * 1024 * 1024
SCHEMA_VERSION = 1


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

    def get_state(self) -> dict[str, Any]:
        with self._lock, self.connect() as connection:
            row = connection.execute(
                "SELECT state_json, revision, updated_at FROM app_state WHERE id = 1"
            ).fetchone()
        if row is None:
            return {"state": None, "revision": 0, "updated_at": None}
        return {
            "state": json.loads(row["state_json"]),
            "revision": row["revision"],
            "updated_at": row["updated_at"],
        }

    def save_state(self, state: dict[str, Any]) -> dict[str, Any]:
        encoded = json.dumps(state, ensure_ascii=False, separators=(",", ":"))
        now = utc_now()
        with self._lock, self.connect() as connection:
            current = connection.execute(
                "SELECT revision FROM app_state WHERE id = 1"
            ).fetchone()
            revision = (current["revision"] if current else 0) + 1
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
            self._audit(connection, "state_saved", {"revision": revision})
        return {"revision": revision, "updated_at": now}

    def reset(self) -> None:
        with self._lock, self.connect() as connection:
            connection.execute("DELETE FROM app_state WHERE id = 1")
            self._audit(connection, "state_reset", {})

    def events(self, limit: int = 25) -> list[dict[str, Any]]:
        limit = max(1, min(limit, 100))
        with self._lock, self.connect() as connection:
            rows = connection.execute(
                """
                SELECT id, event_type, detail_json, created_at
                FROM audit_events ORDER BY id DESC LIMIT ?
                """,
                (limit,),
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


def make_handler(store: StateStore):
    """Create a request handler bound to one StateStore."""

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
                "style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; "
                "connect-src 'self'",
            )
            super().end_headers()

        def do_GET(self) -> None:  # noqa: N802
            path = urlparse(self.path).path
            if path == "/api/health":
                self.send_json(
                    {
                        "status": "ok",
                        "service": "mindful-minutes",
                        "schema_version": SCHEMA_VERSION,
                        "persistence": "sqlite",
                    }
                )
            elif path == "/api/state":
                self.send_json(store.get_state())
            elif path == "/api/export":
                payload = store.get_state()
                self.send_json(
                    payload,
                    headers={
                        "Content-Disposition":
                            "attachment; filename=mindful-minutes-export.json"
                    },
                )
            elif path == "/api/events":
                self.send_json({"events": store.events()})
            elif path.startswith("/api/"):
                self.send_error_json(HTTPStatus.NOT_FOUND, "API endpoint not found.")
            else:
                super().do_GET()

        def do_PUT(self) -> None:  # noqa: N802
            if urlparse(self.path).path != "/api/state":
                self.send_error_json(HTTPStatus.NOT_FOUND, "API endpoint not found.")
                return
            payload = self.read_json_body()
            if payload is None:
                return
            state = payload.get("state") if isinstance(payload, dict) else None
            errors = validate_state(state)
            if errors:
                self.send_error_json(
                    HTTPStatus.UNPROCESSABLE_ENTITY,
                    "State validation failed.",
                    {"errors": errors},
                )
                return
            result = store.save_state(state)
            self.send_json({"ok": True, **result})

        def do_POST(self) -> None:  # noqa: N802
            if urlparse(self.path).path == "/api/reset":
                store.reset()
                self.send_json({"ok": True})
            else:
                self.send_error_json(HTTPStatus.NOT_FOUND, "API endpoint not found.")

        def read_json_body(self) -> Any | None:
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                self.send_error_json(HTTPStatus.BAD_REQUEST, "Invalid Content-Length.")
                return None
            if length <= 0:
                self.send_error_json(HTTPStatus.BAD_REQUEST, "Request body is required.")
                return None
            if length > MAX_BODY_BYTES:
                self.send_error_json(
                    HTTPStatus.REQUEST_ENTITY_TOO_LARGE,
                    f"Request body exceeds {MAX_BODY_BYTES} bytes.",
                )
                return None
            try:
                return json.loads(self.rfile.read(length))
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


def create_server(host: str, port: int, db_path: Path) -> ThreadingHTTPServer:
    """Create the configured HTTP server."""
    store = StateStore(db_path)
    return ThreadingHTTPServer((host, port), make_handler(store))


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    server = create_server(args.host, args.port, args.db)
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
