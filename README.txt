Run the full application with its local SQLite backend:
  cd ~/Downloads/eecs497/intentional-app-use
  python3 server.py
  Open http://localhost:8000

No third-party packages are required. Opening index.html directly still works in
localStorage-only fallback mode.

Use the presentation flow in README.md for a recommended walkthrough.
All 30 profiles and usage records are simulated samples. Changes are saved to
local SQLite with a browser localStorage fallback.
