# Kaizen — Screen-time reflection

Kaizen is a mobile-first browser product for making small, sustainable improvements in how people use apps and websites. Screen time is the focus; short reflections help users understand what happened, choose one manageable adjustment, and review what changed.

The product does not read iOS Screen Time, inspect browser history, monitor other apps, or enforce limits. Initial usage history is clearly labeled simulated sample data. Sessions and reflections created in the product are labeled user-entered.

## Run locally

No third-party packages are required.

```bash
cd ~/Downloads/eecs497/intentional-app-use
python3 server.py
```

Open <http://localhost:8000>.

### iPhone / home screen

The interface includes an installable web-app manifest, Apple home-screen metadata, icons, safe-area spacing, and an offline application shell. When hosted over HTTPS, open Kaizen in Safari and choose **Share → Add to Home Screen**. It remains a browser product and cannot read or enforce iOS Screen Time.

The server hosts the frontend and stores state in SQLite at `.data/mindful_minutes.sqlite3`. If the API is unavailable, the browser continues with a `localStorage` fallback.

## Product areas

- **Today:** personalized daily practice, daily total, recent-average comparison, intentional/automatic split, limits, quick session logging, and reflection.
- **Apps:** editable apps and websites, categories, purposes, concerns, tags, goals, seven-day usage, sessions, and related reflections.
- **Journal:** dated sessions and reflections with search, app filters, intentional/unplanned filters, editing, and deletion.
- **Insights:** a visual weekly improvement report, weekly usage, transparent computed patterns, Kaizen experiments, outcomes, and weekly reflection.
- **Settings:** data-source labels, JSON export, sample-data removal, local persistence explanation, and confirmed clearing.

## Main loop

```text
Notice a screen-time pattern
          ↓
Reflect on what was happening
          ↓
Choose one small adjustment
          ↓
Try it for a few days
          ↓
Review what changed
```

## Test the backend

```bash
python3 -m unittest discover -s tests -v
```

The suite covers legacy-state migration support, the v4 product schema, validation, SQLite persistence, API health, state save/load, export, audit events, and reset behavior.

## Architecture

- `index.html` — accessible application shell and bottom navigation
- `kaizen.css` — mobile-first visual system and responsive layout
- `app.js` — state, sample history, calculations, rendering, interactions, migration, local fallback, and API synchronization
- `server.py` — static server, validated JSON API, SQLite persistence, export, reset, and audit events
- `assets/pip-panda.png` — Pip, the optional reflection companion
- `tests/` — backend validation and HTTP integration tests

See [USER_GUIDE.md](USER_GUIDE.md) for product instructions and [DEVELOPER_GUIDE.md](DEVELOPER_GUIDE.md) for implementation details.

## Current limitations

- All automatic-looking usage history is simulated; real sessions must be entered by the user.
- Limits are reflective cues, not enforcement.
- The local backend separates saved profiles by normalized email, so returning users on the same computer/server can reload their journal and settings. Email is only a local profile key: there is no password authentication, authorization, cloud sync, or secure cross-device account system.
- The local server should not be exposed directly to the public internet.
- Frontend browser automation is not yet part of the repository test suite.
