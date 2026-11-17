# Mindful Minutes Developer Handoff

This document explains how Mindful Minutes is built, how to run and debug it, and how another developer can extend it safely.

## 1. Project status

Mindful Minutes is a dependency-free browser application for reflecting on app and website use. The current application includes:

- A dashboard with daily, weekly, app, and category summaries
- Thirty fictional profiles with fourteen days of simulated usage
- Week-over-week comparisons and weekly goals
- App purpose, concern, and custom-tag editing
- Daily limits and a simulated limit-reached interaction
- Pip, a plush panda reflection companion
- A skippable 30-second pause
- A dated reflection journal
- A weekly review
- Local deletion and sample-data restoration controls
- Responsive desktop and mobile layouts

Usage records are simulated. The application does not monitor a device, read browser history, block apps, access personal accounts, or send notifications.

## 2. Technology stack

The stack is intentionally small:

| Layer | Implementation |
| --- | --- |
| Structure | HTML5 in `index.html` |
| Base styling | Embedded CSS in `index.html` |
| Visual theme | Plain CSS in `theme.css` |
| Application logic | Browser JavaScript in `index.html` |
| Charts | CSS-generated bars; no chart library |
| Persistence | SQLite backend with browser `localStorage` fallback |
| Mascot asset | Transparent PNG at `assets/pip-panda.png` |
| Build system | None |
| Runtime dependencies | None |
| Backend | Python standard-library HTTP server and JSON API |
| Authentication | None |

There is no compilation step, framework, or package manager. `server.py` uses Python's standard-library HTTP and SQLite modules, so no third-party installation is required.

## 3. Repository map

```text
intentional-app-use/
├── assets/
│   └── pip-panda.png       # Transparent Pip mascot artwork
├── backend-sync.js         # API hydration/synchronization with offline fallback
├── index.html              # Markup, base CSS, sample data, and application logic
├── server.py               # Static server, REST-style API, validation, and SQLite
├── tests/
│   └── test_server.py      # Backend validation and persistence tests
├── theme.css               # Visual overrides, animations, and mascot components
├── README.md               # Project overview and presentation instructions
├── README.txt              # Minimal run instructions
├── USER_GUIDE.md           # Nontechnical user walkthrough
└── DEVELOPER_GUIDE.md      # This document
```

## 4. Running the application

### Clone for the first time

```bash
git clone https://github.com/eecs-497-group-36/intentional-app-use.git
cd intentional-app-use
```

The repository is private. The developer must have access through their GitHub account.

### Update an existing checkout

```bash
git switch main
git pull origin main
```

### Start a local server

```bash
python3 server.py
```

Open <http://localhost:8000>.

Opening `index.html` directly also works in modern browsers, but it uses localStorage-only fallback mode and does not exercise the backend.

Stop the server with `Ctrl+C`.

## 5. Application architecture

The application uses a simple state-render-event loop:

```text
SQLite API, localStorage, or seed data
          ↓
      state object
          ↓
 render() calls each view renderer
          ↓
 Browser DOM receives generated HTML
          ↓
 Delegated click/submit/change handlers
          ↓
 Update state → save() → render again
```

### Global state

The main mutable values are:

- `initial`: a fresh seeded copy used by sample-data restoration
- `state`: the currently loaded and edited application data
- `view`: the active navigation section
- `filter`: the selected Apps category filter
- `timer`: the optional pause countdown interval

`p()` returns the currently selected profile.

### Persistence

The frontend synchronizes state to `PUT /api/state`. The backend stores one shared workspace in `.data/mindful_minutes.sqlite3`, with a revision and timestamp. State is also cached under this `localStorage` key:

```text
mindful_minutes_v3
```

The main persistence helpers are:

- `load()`: reads and parses the local cache; falls back to seeded data
- `save()`: updates the local cache
- `backend-sync.js`: hydrates from the API, synchronizes changes, and reports connection state in the sample-data badge
- Sample-data restoration: replaces `state` with a deep copy of `initial`

The backend exposes:

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Service and schema health |
| `GET` | `/api/state` | Current state, revision, and update time |
| `PUT` | `/api/state` | Validate and save complete state |
| `POST` | `/api/reset` | Remove server state |
| `GET` | `/api/export` | Download a JSON state export |
| `GET` | `/api/events` | Read recent persistence audit events |

The server binds to `127.0.0.1` by default, limits request bodies to 5 MB, validates required state fields, uses SQLite WAL mode, and adds basic browser security headers. It intentionally has no production authentication or per-user authorization.

When the stored schema changes, increment the version checked by `load()` or add an explicit migration. Otherwise an older browser state may not contain newly required fields.

## 6. Data model

The top-level state shape is approximately:

```js
{
  version: 3,
  selected: "maya",
  profiles: {
    maya: { /* profile */ },
    // Additional profiles...
  }
}
```

### Profile

```js
{
  name: "Maya Chen",
  role: "Junior · Computer Science",
  concern: "A short description of what the person wants to notice.",
  tags: ["school", "relaxation", "stay connected"],
  limits: {
    TikTok: 35,
    Instagram: 30
  },
  goal: {
    app: "TikTok",
    target: 240
  },
  purposes: {
    TikTok: {
      purpose: "Relax and find creative inspiration",
      concern: "Short breaks sometimes become long scrolls",
      tags: ["relaxation", "avoidance"]
    }
  },
  usage: [],
  reflections: []
}
```

### Usage record

```js
{
  app: "TikTok",
  date: "2026-11-16",
  minutes: 42,
  reason: "Relax after class"
}
```

### Reflection

```js
{
  id: "unique-string",
  date: "2026-11-16",
  app: "TikTok",
  reason: "I wanted a short break.",
  feeling: "I feel more distracted than before.",
  worth: "Somewhat"
}
```

`worth` currently expects one of `Yes`, `Somewhat`, or `No` because those values also map to CSS classes.

### App metadata

`META` maps an app name to:

```js
AppName: [category, iconText, color]
```

Example:

```js
YouTube: ["Entertainment", "▶", "#e94245"]
```

When a usage record references an app that is not in `META`, the `meta()` helper supplies a generic fallback.

## 7. Sample-data generation

Three primary profiles are declared directly in `seed()`.

`fill()` creates repeated multi-day records for those profiles. `addProfileSuite()` adds the remaining profiles and deliberately varies:

- Baseline minutes
- Application mix
- Current-week trend
- Weekday and weekend concentration
- Uneven-use patterns
- Purpose and concern language

The suite spans very low usage through extremely high usage. It is intended to exercise ordinary and edge-case chart values.

`TODAY` is currently fixed to `2026-11-16`. This makes screenshots and presentations repeatable. If the application should follow the real calendar, replace the constant with a local-date helper and regenerate dates relative to the current day.

## 8. Rendering system

The top-level `render()` function calls all view renderers:

- `dash()` — Dashboard
- `apps()` — app details, tags, and limits
- `journal()` — usage/reflection timeline
- `review()` — weekly summary
- `settings()` — privacy and restoration controls

Each renderer derives summaries from the current profile and replaces the matching section's `innerHTML`.

Important helpers include:

- `week(profile, start)` — returns one seven-day window
- `sum(records)` — sums minutes
- `group(records, key)` — totals minutes by an object property
- `fmt(minutes)` — formats minutes as hours/minutes
- `pretty(date)` — produces a readable date
- `esc(text)` — escapes user-entered values before HTML insertion
- `icon(app)` — renders an app icon using `META`

Never interpolate new user-controlled text into generated HTML without passing it through `esc()`.

## 9. Events and forms

Most buttons are handled by one delegated `document` click listener. Behavior is identified with `data-*` attributes such as:

- `data-view`
- `data-action`
- `data-edit`
- `data-limit`
- `data-test`
- `data-reflect`
- `data-delete`
- `data-confirm`

Forms use a delegated submit listener and are distinguished by form `id`.

The profile selector has a direct `change` listener.

When adding an interaction, prefer the existing delegated pattern so rerendered buttons continue to work without rebinding listeners.

## 10. Modal and Pip flows

`modal(html)` inserts a modal backdrop into `#modal`. `close()` clears the modal and any pause timer.

Current modal flows include:

- Editing app purpose, concern, and tags
- Setting or removing a daily limit
- Simulating a reached limit
- Pausing for thirty seconds
- Recording a reflection with Pip
- Editing a weekly goal
- Adding a custom tag
- Confirming destructive actions

Pip's reusable visual components are defined in `theme.css`:

- `.companion-fab`
- `.panda-prompt`
- `.panda-bubble`
- `.panda-name`

Keep Pip's language supportive and curious. Avoid shame, diagnoses, moral judgments, or claims that Pip can monitor or block a real application.

## 11. Styling strategy

`index.html` contains the original structural CSS. `theme.css` adds the newer visual layer:

- Color and shadow overrides
- Plush-inspired mint and lavender gradients
- Card and button motion
- Pip layout and animation
- Responsive companion behavior

Later CSS wins when specificity is equal because `theme.css` is loaded after the embedded stylesheet.

When making a small visual change, prefer `theme.css`. A future cleanup should move all CSS out of `index.html` and consolidate duplicate rules.

## 12. Common extension recipes

### Add an app

1. Add its metadata to `META`.
2. Add usage records containing the exact same app name.
3. Add an optional `purposes` entry to applicable profiles.
4. Check Dashboard, Apps, and Weekly Review for the new app.

### Add a profile manually

1. Add an object beneath `profiles` in `seed()` or add a new specification in `addProfileSuite()`.
2. Include every required profile field.
3. Provide at least seven days of usage if charts should be populated.
4. Add one or more reflections if the profile should demonstrate the journal immediately.
5. Use **Restore sample data** or clear `localStorage` to see new seed data in a browser that already ran the application.

### Add a new navigation section

1. Add a navigation button with `data-view="new-section"`.
2. Add `<section id="new-section">` inside `<main>`.
3. Add a title mapping in `nav()`.
4. Create a renderer and call it from `render()`.
5. Verify desktop and mobile navigation overflow.

### Add another reflection question

1. Add the input in `reflect()`.
2. Store its value in the reflection object in the submit handler.
3. Render it in `journal()` and `review()`.
4. Decide how older reflections without the new field should display.
5. Update the schema version or add a migration if the field is required.

### Add a new chart

Derive chart values from `week()` or another explicit date range. Keep data calculation separate from generated markup when possible. Ensure empty arrays and zero totals do not result in division by zero, `NaN`, or `Infinity`.

## 13. Debugging guide

### Browser tools

Open Chrome DevTools with `Command+Option+I` on macOS or `Ctrl+Shift+I` on Windows/Linux.

Useful panels:

- **Console:** JavaScript exceptions and manual state inspection
- **Elements:** generated markup and computed CSS
- **Application → Local Storage:** persisted `mindful_minutes_v3` state
- **Network:** verify `theme.css` and `assets/pip-panda.png` return HTTP 200

Useful console checks:

```js
state
p()
Object.keys(state.profiles).length
week(p())
localStorage.getItem("mindful_minutes_v3")
```

### Reset during development

Use **Settings → Restore sample data**, or run:

```js
localStorage.removeItem("mindful_minutes_v3")
location.reload()
```

### Common problems

#### Changes to seed data do not appear

An older state is probably still in `localStorage`. Restore sample data, remove the storage key, or introduce a schema-version migration.

#### A button stops working after rendering

Check that it uses a supported `data-*` attribute and that the delegated click handler has a matching branch.

#### A profile produces blank charts

Check its dates against `TODAY`, confirm that `minutes` is numeric, and inspect `week(profile)` in the console.

#### `NaN` or `Infinity` appears

Look for a division by an empty total or previous week of zero minutes. Add an explicit zero-value fallback.

#### Pip or the theme does not load

Confirm the local server is running from the repository root and check these URLs:

```text
http://localhost:8000/theme.css
http://localhost:8000/assets/pip-panda.png
```

## 14. Testing strategy

Backend validation and persistence tests exist in `tests/test_server.py` and run with:

```bash
python3 -m unittest discover -s tests -v
```

There is currently no automated frontend unit or browser suite. Do not report frontend coverage until those tests are added.

The current one-file architecture mixes data calculation and DOM rendering. The best testing path is to extract pure calculations first.

### Recommended first refactor

Create:

```text
src/data.js       # Seed data and schemas
src/metrics.js    # Pure totals, grouping, comparison, and insight functions
src/app.js        # Rendering and event behavior
tests/            # Automated tests
```

Keep `index.html` as the entry point. This can still remain a buildless application by loading JavaScript modules with `type="module"`.

### Unit tests

Pure functions should cover:

- Minute formatting below and above one hour
- Seven-day date-window boundaries
- App and category grouping
- Week-over-week percentage changes
- Zero-minute previous weeks
- Empty usage history
- Intentional-use ratios with no, one, and many reflections
- Extremely large daily totals
- Unknown app metadata
- HTML escaping
- Profile generation count and required fields

Node's built-in test runner can avoid new dependencies:

```bash
node --test
```

Example after extracting `groupByMinutes`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import { groupByMinutes } from "../src/metrics.js";

test("groups usage minutes by app", () => {
  const records = [
    { app: "YouTube", minutes: 20 },
    { app: "YouTube", minutes: 15 },
    { app: "Canvas", minutes: 10 }
  ];

  assert.deepEqual(groupByMinutes(records, "app"), {
    YouTube: 35,
    Canvas: 10
  });
});
```

### Browser tests

Playwright is a good fit for end-to-end testing once the team is comfortable adding development dependencies.

High-value browser tests:

1. The page loads with thirty profiles.
2. Switching profiles changes dashboard totals.
3. Adding a custom tag persists after reload.
4. Setting and removing a limit updates Apps.
5. The limit flow opens Pip's prompt.
6. The pause can be skipped.
7. A submitted reflection appears in Journal and Weekly Review.
8. Deleting a reflection requires confirmation.
9. Clearing usage creates a useful empty state.
10. Restoring sample data returns the original profile count and records.
11. Desktop and mobile layouts do not overflow horizontally.

Suggested commands after Playwright setup:

```bash
npm init -y
npm install --save-dev @playwright/test
npx playwright install
npx playwright test
```

Do not add those dependencies unless the team agrees to introduce a package-managed test setup.

### Manual regression checklist

Until automated tests exist, verify:

- [ ] Dashboard renders without console errors
- [ ] All thirty profiles appear
- [ ] Profile switching changes the content
- [ ] Category filters work
- [ ] Purpose and concern edits save
- [ ] Custom tags save
- [ ] Limits can be added, edited, and removed
- [ ] Pip's check-in opens from Apps and the floating button
- [ ] Pause counts down and can be skipped
- [ ] Reflections save into Journal
- [ ] Weekly Review displays the reflection
- [ ] Single-reflection deletion works
- [ ] Usage clearing and sample restoration require confirmation
- [ ] Changes persist after reload
- [ ] Desktop and mobile layouts remain readable

## 15. Current technical debt

These are known maintainability limitations, not hidden features:

1. Most JavaScript and the original CSS remain embedded in `index.html`.
2. Renderers build large HTML strings and are difficult to unit test directly.
3. Some element IDs are accessed through browser-generated global variables. Explicit `document.getElementById()` calls would be more robust.
4. `TODAY` is fixed for repeatable sample data.
5. There is no schema validator or migration framework.
6. There is no automated accessibility audit.
7. The backend has unit tests, but the frontend has no automated unit or browser test suite.
8. The 2.2 MB panda PNG could be optimized for faster loading.
9. The local backend has no authentication, per-user authorization, cloud synchronization, or true device integration.

Recommended cleanup order:

1. Extract JavaScript into modules.
2. Extract the remaining CSS into `theme.css` or a renamed consolidated stylesheet.
3. Add pure-function unit tests.
4. Add Playwright coverage for the primary flow.
5. Add accessibility checks and keyboard focus management for modals.
6. Add explicit data migration before changing required fields.

## 16. Git workflow for contributors

Create a branch for nontrivial work:

```bash
git switch main
git pull origin main
git switch -c feature/descriptive-name
```

After editing:

```bash
git status
git diff --check
git diff
git add <files>
git commit -m "Describe the change"
git push -u origin feature/descriptive-name
```

Then open a pull request into `main` so another teammate can review it.

Avoid committing personal data, credentials, generated browser profiles, or editor-specific files.

## 17. Definition of done for new features

A feature is complete when:

- It works for at least one normal and one edge-case profile
- Empty and zero-value states are handled
- User-entered content is escaped
- Data persists or intentionally does not persist
- Privacy wording remains accurate
- The interaction is keyboard accessible
- Desktop and mobile layouts are checked
- The user and developer documentation are updated
- Relevant manual or automated tests pass

