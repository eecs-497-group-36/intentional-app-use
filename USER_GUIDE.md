# Kaizen User Guide

Kaizen helps you understand screen time through small, practical reflections. It is not a general diary and does not judge whether a number is good or bad.

## The basic loop

1. Notice a pattern in Today or Insights.
2. Reflect on what you were looking for.
3. Choose one small adjustment.
4. Try it for a short period.
5. Review whether it helped, then keep, adjust, or stop it.

## Data sources

Every usage record has a source:

- **Sample usage** is simulated so the product is meaningful on first launch.
- **User-entered** sessions and reflections are records you add yourself.

Kaizen cannot read iOS Screen Time, monitor apps, inspect browser history, block other apps, or send device notifications.

## Today

Today shows:

- Total screen time
- Comparison with your own recent daily average
- Time marked intentional versus automatic or unplanned
- Time by app
- Progress toward optional app limits
- Your active Kaizen experiment

Use **Start intentionally** before a session. Choose an app, why you are opening it, and roughly how long you intend to use it. When finished, record the approximate actual time and whether it met the need.

Use **Log a session** if the session already happened. A basic record takes only an app and approximate duration; the other questions are optional context.

## Daily reflection

Select **Reflect** or tap Pip in the header. You can answer any of these prompts:

- Which app took more time than expected?
- What were you looking for?
- Did using it meet that need?
- Was the use intentional or automatic?
- What is one small change to try tomorrow?

Partial reflections are allowed. Select **Skip** or close the sheet when reflection is not useful.

## Apps

Open an app or website to view its seven-day usage and recent related entries. You can edit:

- Name and category
- Purpose
- Optional concern
- Helpful-use or purpose tags
- Daily limit or goal

Select **Add** to create a new app or website.

Limits are personal cues. When a logged session reaches one, Kaizen offers the choice to stop, continue, take a short pause, or reflect. It cannot enforce a limit in another app.

## Journal

The Journal is specifically for digital habits. It combines user-entered sessions and screen-time reflections by date.

You can:

- Search by app, category, tag, or reflection text
- Filter sessions, reflections, intentional use, or automatic use
- Filter by app
- Edit sessions and reflections
- Delete individual records after confirmation

## Kaizen experiments

An experiment is one small adjustment, such as:

- Pause before opening a short-video app at night
- Keep social apps out of the first 30 minutes after waking
- Open Instagram with one person in mind
- Plan the length of YouTube study sessions

Choose the relevant apps, situation, and a period of three, five, or seven days. The daily check-in asks only whether you tried it, how it felt, and an optional note.

The review summarizes the recorded check-ins. You decide whether to keep, adjust, or stop the experiment. Missing a day does not break a streak because Kaizen does not use streak pressure.

## Insights and weekly reflection

Insights are computed from available records and show their evidence period. They describe patterns without claiming to know why they occurred.

The weekly reflection asks for:

- One pattern you noticed
- One small next step

## Data controls

Settings lets you:

- Export the full state as JSON
- Remove only simulated sample usage
- Clear all usage, sessions, reflections, experiments, and reviews

Clearing everything requires confirmation. Apps remain as an empty starting point.

When started with `python3 server.py`, changes are stored in local SQLite and cached in the browser. If the backend is unavailable, the browser continues with local-only storage.

Each email receives a separate local SQLite profile. Use **Sign in to an existing profile** on the welcome screen to reload that profile on the same computer and server. This is not a secure online account: email addresses are not verified, there are no passwords, and profiles do not sync to another device.

During setup, choose the apps you want to use more intentionally, the amount of time you would like back, the life areas that matter, difficult moments, and a comfortable challenge size. These answers determine the app, context, theme, and size of the daily practice shown on Today.

Daily-practice check-ins appear in the Journal. Insights includes a weekly Kaizen report showing intentional-use percentage, practices tried, reclaimed time compared with the previous week, progress toward the selected time-back target, and a suggested next step computed from those records.

On an iPhone, open an HTTPS-hosted copy in Safari and select **Share → Add to Home Screen**. Kaizen can run as a home-screen web app, but it still cannot monitor or block other iOS applications.
