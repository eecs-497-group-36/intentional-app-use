# Kaizen team handoff

Kaizen helps people make small, sustainable changes to how they use apps and websites. Its core cycle is: notice a screen-time pattern, reflect on the context, choose a manageable practice, try it, and review what changed.

## Run it

From the project directory:

```bash
python3 server.py
```

Open <http://localhost:8000>. The Python standard-library server serves the web app and saves profile state in `.data/mindful_minutes.sqlite3`.

## Use the app

1. On the welcome page, enter a name, email, and password and choose **Create account**. For an existing account, enter its email and password and choose **Sign in**.
2. Choose the life areas you want to improve.
3. Search the app list, or type any app or website name and choose **Add**. Select the apps you want to approach more intentionally.
4. Pick a daily time-back target, the moments that are hardest, and a comfortable practice size.
5. On Today, try or skip the personalized daily practice. Record a reflection when useful.
6. Use Apps to adjust purposes and limits, Journal to review or edit sessions and reflections, and Insights to view the week’s usage chart and progress report.
7. Settings includes export, sample-data removal, profile details, and clear-data controls.

## What personalization means

Daily actions are selected by simple, inspectable rules using the person’s selected focus areas, chosen apps, difficult moments, and preferred practice size. The goal is stable for a given date and changes on a different day. There is no AI inference. The weekly report computes comparisons from saved usage labels and daily practice check-ins.

## Data and accounts

The server stores full state separately by normalized email, including app settings, survey choices, usage, sessions, reflections, daily goals, experiments, and weekly reviews. Sign-in restores that profile on any device using the same server. The server operator can enroll a legacy profile or reset an account password from the terminal.

Sign-up and sign-in require a server connection. A previously signed-in browser can continue offline and sync pending changes when the connection returns.

## iPhone

Kaizen is an installable web app. Host it over HTTPS, open the URL in Safari, then choose **Share → Add to Home Screen**. It is still a browser product: it cannot read iOS Screen Time, monitor other apps, inspect browser history, or block apps. Usage is simulated sample data or entered by the user.

## Code map and tests

- `app.js`: state, onboarding, daily goal rules, views, event handlers, and local/API persistence.
- `nature.css` and `kaizen.css`: responsive interface and visual styles.
- `server.py`: local static server, state validation, SQLite persistence, and API routes.
- `manifest.webmanifest` and `service-worker.js`: home-screen install metadata and cached app shell.
- `tests/`: state validation, SQLite, and API integration coverage.

Run backend tests with:

```bash
python3 -m unittest discover -s tests -v
```

Preserve the v4 state schema when extending the app, and update backend validation and tests when changing saved fields or API behavior.
