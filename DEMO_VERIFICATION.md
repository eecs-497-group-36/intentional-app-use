# Kaizen demo verification

The checklist follows the issue descriptions and required checks supplied in the request. The separately referenced Testing and Debugging Report was unavailable. The original uploaded archive was also unavailable, so T10 was verified against a newly built ZIP.

| Issue | Baseline finding | Verification |
| --- | --- | --- |
| T02 | A missing signed-in snapshot loaded 77 example usage records. | Empty recovery offline and with no server profile. Saved-profile recovery online. Missing, malformed, and mismatched snapshots cannot upload fallback data under a stale pending marker. |
| T03 | Settings counted three example sessions and three example reflections as user-entered. | Mixed fixtures distinguish sample and user-entered records in Settings and Journal. The migration recognizes the shipped v4 IDs and the earlier v3 reflection IDs. |
| T04 | Removing samples left example entries in Journal. | Removing samples from a mixed profile preserves personal usage, sessions, and reflections. The resulting journal and source counts were checked. |
| T05 | Clearing activity replaced the signed-in name and email. | Cleared a non-default profile, saved to SQLite, and reloaded. Name, email, and app settings were retained. |
| T06 | The study headline said “usually intentional” at zero intentional sessions. | Fixed fixtures verify headline and count at 0 of 4, 2 of 4, and 3 of 4. |
| T07 | A whitespace-only app name caused an exception while deriving the icon. | Chrome rejected whitespace with field feedback, then saved a valid trimmed name. |
| T09 | Slow typing replaced the focused journal input. | Chrome retained the same input through slow keystrokes. Tab reached the matching result and Enter opened it. |
| T10 | The checkout contained the shell files. The reported upload itself could not be reproduced from the checkout. | The demo ZIP contains root `index.html`, both stylesheets, JavaScript, manifest, worker, images, and server. The archive check and Chrome cold service-worker install verified the assembled bundle. |
| T11 | Subtracting 24 hours skipped March 8 and repeated November 1 in Detroit. | Fixed-time tests verify an ordinary date and both 2026 daylight-saving transitions in `America/Detroit`. |
| T12 | An unplanned session with residual planned minutes counted toward overruns. | A fixture with two planned sessions and one unplanned session yields one overrun out of two. New and migrated unplanned sessions store zero planned minutes. |

## Reproduce the automated checks

```sh
node --test tests/test_app.cjs
python3 -m unittest discover -s tests -v
node --check app.js
node --check service-worker.js
python3 -m py_compile server.py package_demo.py
git diff --check
```

Nine frontend regression tests and 18 Python tests passed. The repository has no separate lint, type-check, or frontend build script.

## Clean demo run

```sh
python3 package_demo.py kaizen-demo.zip
python3 -m zipfile -e kaizen-demo.zip kaizen-demo
cd kaizen-demo
python3 server.py --db .data/demo.sqlite3
```

The browser runs used a clean extraction, fresh Chrome storage, and temporary SQLite databases. The fresh profile logged 37 minutes, reached its limit, and saved through **Reflect first**. After signing back in, the returning profile repeated the flow with 18 more minutes. Insights and SQLite both showed 55 minutes. An 8-minute entry made offline survived a reload and synced on reconnect, bringing the stored total to 63 minutes. An independent reviewer inspected the changes and reran the affected checks.

Mobile Safari was checked on an iPhone 16 Pro simulator for startup with the API available and after it was stopped. The full interaction workflow was exercised in desktop Chrome. Physical-device testing and the full interactive Mobile Safari workflow remain unverified.
