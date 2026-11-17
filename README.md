# Mindful Minutes — Intentional App Use

Mindful Minutes is the EECS 497 Group 36 final project. It is a browser-based reflection tool that helps a user understand sample app and website use, describe why they use an app, set supportive limits, and review whether their time felt worthwhile.

## Run locally

No installation or third-party packages are required. Run the included Python application server:

```bash
cd ~/Downloads/eecs497/intentional-app-use
python3 server.py
```

Then visit <http://localhost:8000>.

The server hosts the frontend and stores the simulated application state in SQLite at `.data/mindful_minutes.sqlite3`. If `index.html` is opened directly or served without `server.py`, the frontend automatically falls back to browser `localStorage`.

Run backend tests with:

```bash
python3 -m unittest discover -s tests -v
```

## User documentation

See [USER_GUIDE.md](USER_GUIDE.md) for a plain-language walkthrough of every section, Pip's reflection flow, privacy controls, troubleshooting, and the suggested presentation path.

Developers should read [DEVELOPER_GUIDE.md](DEVELOPER_GUIDE.md) for architecture, data schemas, extension recipes, debugging instructions, testing strategy, technical debt, and the recommended Git workflow.

## Presentation flow

1. Start on **Dashboard** as Maya Chen. Compare today, this week, the prior week, apps, categories, and the weekly goal.
2. Switch among the 30 fictional profiles to show very low, typical, work-heavy, social-heavy, uneven, and extreme-use histories.
3. Open **Apps**, edit TikTok's separate purpose and concern notes, add a custom tag, and edit its limit.
4. Click **Try check-in** on an app with a limit. Show the optional 30-second pause, skip it, and save a reflection.
5. Open **Journal** to find or delete the reflection, then **Weekly Review** to connect time, purposes, concerns, and worthwhile check-ins.
6. Open **Settings** to demonstrate confirmed deletion and **Restore sample data**.

## Implementation

The project intentionally preserves the original buildless, single-file structure:

- `index.html` contains semantic HTML, responsive CSS, sample-data generation, charts, and all interactions.
- `theme.css` adds the warmer plush-inspired visual system, animation, and responsive companion UI.
- `assets/pip-panda.png` is the original transparent plush panda companion used for check-ins and reflections.
- Thirty fictional profiles each contain 14 days of simulated records, app purposes, concerns, tags, limits, goals, and preloaded reflections. The suite deliberately spans very low use through extreme all-day use, plus work-, school-, social-, entertainment-, weekday-, and weekend-heavy patterns.
- CSS bar charts and summaries are derived from the selected profile's records at render time.
- Changes persist in SQLite through the same-origin API and are also cached under the `mindful_minutes_v3` browser `localStorage` key for offline fallback.
- HTML output containing user-entered text is escaped before rendering.
- The standard-library Python backend provides static hosting, JSON API endpoints, SQLite persistence, validation, export, reset, revision tracking, and an audit event log. No third-party packages are required.

### Pip, the reflection companion

Pip is a supportive baby-panda plush character who appears whenever the user reaches a sample limit, takes an optional pause, or records a reflection. Pip uses curious, nonjudgmental language and can be opened at any time from the floating **Check in with Pip** control.

## Privacy and limitations

This project currently uses simulated sample data. It does **not** monitor a phone, block apps, read browser history, connect to accounts, request device permissions, scrape websites, or send notifications. A “limit reached” event is a user-triggered sample interaction. The local backend has no production authentication or multi-user authorization and should not be exposed directly to the public internet.

The intentional-use percentage is simply the share of the current week's self-reported reflections marked **Yes** or **Somewhat** worthwhile. It is explained in the interface and is not clinical or validated. Data is local to one browser and is not synchronized. Clearing browser storage removes any changes; **Restore sample data** returns the original seeded state.

## Implementation challenges resolved

- Kept the experience honest while still making the limit interaction tangible by labeling usage records and limit events as simulated.
- Made a data-rich dashboard work without chart dependencies by deriving CSS charts from the same records used by the journal and review.
- Made presentations repeatable with seeded profiles, preloaded reflections, confirmation dialogs, and one-click sample-data restoration.
