# Kaizen — Screen-time reflection

Kaizen is a mobile-first browser product for making small, sustainable improvements in how people use apps and websites. Screen time is the focus; short reflections help users understand what happened, choose one manageable adjustment, and review what changed.

The product does not read iOS Screen Time, inspect browser history, monitor other apps, or enforce limits. New profiles start with empty activity. Older example records are labeled as samples, and sessions and reflections created in the product are labeled user-entered.

## Run locally

No third-party packages are required.

```bash
cd ~/Downloads/eecs497/intentional-app-use
python3 server.py
```

Open <http://localhost:8000>.

### iPhone / home screen

The interface includes an installable web-app manifest, Apple home-screen metadata, icons, safe-area spacing, and an offline application shell. When hosted over HTTPS, open Kaizen in Safari and choose **Share → Add to Home Screen**. It remains a browser product and cannot read or enforce iOS Screen Time.

The server hosts the frontend and stores state in SQLite at `.data/mindful_minutes.sqlite3`. Create an account with an email and a password of at least 12 characters. On another device, sign in with the same credentials at the same hosted URL. A previously signed-in browser can continue offline and sync when it reconnects.

If you already used the email-only version, set a password from the server terminal after confirming the profile belongs to the person receiving it:

```bash
python3 server.py --set-password you@example.com
```

Use the same `--db` path as the running app if you use a custom database. The command preserves saved activity and signs out existing sessions. It also works for password resets.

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

## Run tests

```bash
python3 -m unittest discover -s tests -v
node --test tests/test_app.cjs
```

The suite covers legacy-state migration support, the v4 product schema, validation, SQLite persistence, API health, state save/load, export, audit events, reset behavior, demo ZIP contents, and frontend regressions.

## Build a demo ZIP

```bash
python3 package_demo.py kaizen-demo.zip
```

Extract the ZIP and follow its README.txt. The archive includes the app shell, assets, and local server. The database is created when you start the server.

## Architecture

- `index.html` — accessible application shell and bottom navigation
- `kaizen.css` — mobile-first visual system and responsive layout
- `app.js` — state, source labels, calculations, rendering, interactions, migration, local fallback, and API synchronization
- `server.py` — static server, validated JSON API, SQLite persistence, export, reset, and audit events
- `assets/pip-panda.png` — Pip, the optional reflection companion
- `tests/` — backend, packaging, and frontend regression tests

See [USER_GUIDE.md](USER_GUIDE.md) for product instructions and [DEVELOPER_GUIDE.md](DEVELOPER_GUIDE.md) for implementation details.

## Current limitations

- All automatic-looking usage history is simulated; real sessions must be entered by the user.
- Limits are reflective cues, not enforcement.
- Kaizen uses email and password with server-side sessions. It has no email verification or self-service password reset.
- For HTTPS hosting, run behind a reverse proxy that forwards the original Host header, with `python3 server.py --secure-cookies` and a persistent SQLite path. The Python server is intended for loopback access from the proxy.

## Team handoff

Kaizen is ready for teammates to run and extend. Start it from the repository root with `python3 server.py`, then visit `http://localhost:8000`. The account screen offers sign-up or returning-profile sign-in. Create a profile, complete the survey, search the app catalog or type any app or website name to add it, select the time to reclaim, and finish the personalization questions. Today shows a daily action based on those answers. Record whether it was tried; it appears in Journal. Insights shows the weekly usage and progress report. Apps and Settings let users edit targets, limits, export, and clear their own saved records.

Use separate email and password accounts for independent profiles. To install on iPhone, host the app over HTTPS, open it in Safari, then use **Share → Add to Home Screen**. It cannot read or block other iOS apps.

Developers can start with `app.js` for the UI, `nature.css` for visual styles, and `server.py` for the local JSON API and SQLite profile storage. Run backend checks with `python3 -m unittest discover -s tests -v`. The API state is validated in `server.py`; keep changes compatible with the v4 state shape and update tests when changing its contract.
