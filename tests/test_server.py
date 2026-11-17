"""Automated tests for the Mindful Minutes backend."""

import json
import tempfile
import unittest
from pathlib import Path

from server import StateStore, validate_state


def valid_state():
    return {
        "version": 3,
        "selected": "maya",
        "profiles": {
            "maya": {
                "name": "Maya Chen",
                "role": "Student",
                "concern": "Notice intentional choices.",
                "tags": ["school"],
                "limits": {"Canvas": 60},
                "goal": {"app": "Canvas", "target": 300},
                "purposes": {},
                "usage": [
                    {
                        "app": "Canvas",
                        "date": "2026-11-16",
                        "minutes": 30,
                        "reason": "Coursework",
                    }
                ],
                "reflections": [],
            }
        },
    }


def valid_v4_state():
    return {
        "version": 4,
        "user": {"name": "Maya"},
        "apps": [
            {
                "id": "canvas",
                "name": "Canvas",
                "category": "Learning",
                "limit": 60,
            }
        ],
        "usage": [
            {
                "id": "usage_1",
                "appId": "canvas",
                "date": "2026-11-17",
                "minutes": 30,
            }
        ],
        "sessions": [
            {
                "id": "session_1",
                "appId": "canvas",
                "date": "2026-11-17",
                "actualMinutes": 30,
            }
        ],
        "reflections": [
            {
                "id": "reflection_1",
                "appId": "canvas",
                "date": "2026-11-17",
            }
        ],
        "experiments": [],
        "dailyReflections": [],
        "weeklyReviews": [],
        "activeSession": None,
    }


class ValidationTests(unittest.TestCase):
    def test_accepts_valid_state(self):
        self.assertEqual(validate_state(valid_state()), [])

    def test_rejects_missing_selected_profile(self):
        state = valid_state()
        state["selected"] = "missing"
        self.assertIn(
            "selected must identify an existing profile.", validate_state(state)
        )

    def test_rejects_invalid_minutes(self):
        state = valid_state()
        state["profiles"]["maya"]["usage"][0]["minutes"] = 2000
        errors = validate_state(state)
        self.assertTrue(any("minutes must be between" in error for error in errors))

    def test_accepts_v4_single_user_state(self):
        self.assertEqual(validate_state(valid_v4_state()), [])

    def test_v4_rejects_unknown_app_reference(self):
        state = valid_v4_state()
        state["usage"][0]["appId"] = "missing"
        errors = validate_state(state)
        self.assertTrue(any("existing app" in error for error in errors))

    def test_v4_rejects_duplicate_app_ids(self):
        state = valid_v4_state()
        state["apps"].append(dict(state["apps"][0]))
        errors = validate_state(state)
        self.assertTrue(any("unique" in error for error in errors))


class StoreTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp_dir.name) / "test.sqlite3"
        self.store = StateStore(self.db_path)

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_empty_store(self):
        self.assertEqual(
            self.store.get_state(),
            {"state": None, "revision": 0, "updated_at": None},
        )

    def test_save_and_load_round_trip(self):
        state = valid_state()
        result = self.store.save_state(state)
        loaded = self.store.get_state()
        self.assertEqual(result["revision"], 1)
        self.assertEqual(loaded["state"], state)
        self.assertEqual(loaded["revision"], 1)

    def test_revision_increments(self):
        self.store.save_state(valid_state())
        result = self.store.save_state(valid_state())
        self.assertEqual(result["revision"], 2)

    def test_email_profiles_are_isolated(self):
        maya = valid_state()
        alex = valid_state()
        alex["profiles"]["maya"]["name"] = "Alex"
        self.store.save_state(maya, "maya@example.com")
        self.store.save_state(alex, "alex@example.com")
        self.assertEqual(self.store.get_state("maya@example.com")["state"], maya)
        self.assertEqual(self.store.get_state("alex@example.com")["state"], alex)
        self.assertIsNone(self.store.get_state()["state"])

    def test_reset_removes_state_and_records_event(self):
        self.store.save_state(valid_state())
        self.store.reset()
        self.assertIsNone(self.store.get_state()["state"])
        event_types = [event["type"] for event in self.store.events()]
        self.assertIn("state_saved", event_types)
        self.assertIn("state_reset", event_types)

    def test_state_is_json_serializable(self):
        self.store.save_state(valid_state())
        json.dumps(self.store.get_state())


if __name__ == "__main__":
    unittest.main()
