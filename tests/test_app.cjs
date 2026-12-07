"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const app = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
const email = "riley@example.test";
const storageKey = "kaizen_screen_time_v4";
const pendingKey = "kaizen_pending_profile";

function boot({ local, remote, offline = false, pending = false } = {}) {
  const storage = new Map([["kaizen_authenticated_email", email]]);
  if (local !== undefined) storage.set(storageKey, JSON.stringify(local));
  if (pending) storage.set(pendingKey, email);
  const handlers = new Map();
  const nodes = new Map();
  const requests = [];
  const document = {
    activeElement: null,
    body: { classList: { toggle() {} } },
    addEventListener: (type, handler) => handlers.set(type, handler),
    querySelector: (selector) => nodes.get(selector) || null,
    querySelectorAll: () => []
  };
  function node(selector, properties = {}) {
    const element = {
      ...properties,
      innerHTML: "",
      setAttribute(name, value) { this[name] = value; },
      removeAttribute(name) { delete this[name]; },
      focus() { document.activeElement = this; }
    };
    nodes.set(selector, element);
    return element;
  }
  node("#app");
  node("#toastRoot");
  node("#modalRoot");
  const context = vm.createContext({
    document, navigator: {}, location: { hash: "" },
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key)
    },
    fetch: async (url, options) => {
      requests.push({ url, ...options });
      if (offline) throw new Error("Offline");
      return { ok: true, json: async () => ({ state: remote }) };
    },
    console: { info() {} },
    setTimeout() {}, clearTimeout() {}, clearInterval() {},
    window: { addEventListener: (type, handler) => handlers.set(type, handler) }
  });
  const run = (source) => vm.runInContext(source, context);
  const startup = run(app.replace("\nhydrate();", "\nconst startup = hydrate();") + "\nstartup");
  return { run, startup, storage, requests, handlers, node, document, reconnect() { offline = false; } };
}

function profile() {
  const app = boot();
  return JSON.parse(app.run(`JSON.stringify({
    ...emptyState(),
    user: { name: "Riley", email: "${email}", weekStartsOn: 1 },
    onboarding: { ...emptyState().onboarding, completed: true }
  })`));
}

const record = (id, extra = {}) => ({ id, appId: "tiktok", date: "2026-03-09", ...extra });

test("T02 missing and malformed snapshots recover without uploading fallback data", async () => {
  for (const local of [undefined, {}, { version: 4, apps: [], usage: {} }, { ...profile(), user: { email: "another@example.test" } }]) {
    for (const offline of [true, false]) {
      const app = boot({ local, offline, pending: true });
      await app.startup;
      assert.equal(app.run("state.usage.length + state.sessions.length + state.reflections.length"), 0);
      assert.equal(app.storage.has(pendingKey), false);
      assert.deepEqual(app.requests.map(({ method }) => method || "GET"), ["GET"]);
    }
  }
  const remote = profile();
  remote.usage.push(record("real_usage", { minutes: 37, source: "user-entered" }));
  const app = boot({ remote, pending: true });
  await app.startup;
  assert.equal(app.run("state.user.name"), "Riley");
  assert.equal(app.run("state.usage[0].minutes"), 37);
  assert.deepEqual(app.requests.map(({ method }) => method || "GET"), ["GET"]);
});

test("offline edits survive reload and reconnect before the remote snapshot can replace them", async () => {
  const local = profile();
  local.usage.push(record("offline_usage", { minutes: 8 }));
  const app = boot({ local, remote: profile(), offline: true, pending: true });
  await app.startup;
  assert.equal(app.storage.get(pendingKey), email);
  assert.equal(app.run("state.usage[0].minutes"), 8);
  app.reconnect();
  await app.handlers.get("online")();
  assert.deepEqual(app.requests.map(({ method }) => method), ["PUT", "PUT"]);
  assert.equal(JSON.parse(app.requests.at(-1).body).state.usage[0].minutes, 8);
  assert.equal(app.storage.has(pendingKey), false);
});

test("T03 and T04 migrate provenance, distinguish counts and remove only samples", async () => {
  const local = profile();
  local.usage = [record("sample_0_tiktok", { source: "user-entered" }), record("personal_usage")];
  local.sessions = [record("session_seed_2", { source: "user-entered" }), record("personal_session"), record("explicit_sample", { source: "simulated" })];
  local.reflections = [record("reflection_seed_1"), record("m2"), record("personal_reflection")];
  const app = boot({ local, offline: true });
  await app.startup;
  assert.match(app.run("renderSettings()"), /Sample records<\/strong><small>1 usage records · 2 sessions · 2 reflections/);
  assert.match(app.run("renderSettings()"), /User-entered records<\/strong><small>1 usage records · 1 sessions · 1 reflections/);
  assert.equal((app.run("renderJournalResults()").match(/· sample (?:session|reflection)/g) || []).length, 4);
  assert.equal((app.run("renderJournalResults()").match(/· user-entered (?:session|reflection)/g) || []).length, 2);
  app.run('executeConfirmed("remove-sample")');
  for (const collection of ["usage", "sessions", "reflections"]) {
    assert.equal(app.run(`state.${collection}.length`), 1);
    assert.match(app.run(`state.${collection}[0].id`), /^personal_/);
  }
  assert.doesNotMatch(app.run("renderJournalResults()"), /· sample /);
});

test("T05 clearing activity preserves profile and onboarding across save and reload", async () => {
  const local = profile();
  local.usage = [record("personal_usage", { minutes: 37 })];
  local.activeSession = { id: "active" };
  const app = boot({ local, remote: local });
  await app.startup;
  app.run('executeConfirmed("clear-all")');
  await app.run("syncBackend()");
  const saved = JSON.parse(app.requests.at(-1).body).state;
  assert.deepEqual(saved.user, local.user);
  assert.deepEqual(saved.onboarding, local.onboarding);
  assert.deepEqual(saved.apps, local.apps);
  assert.equal(saved.activeSession, null);
  assert.deepEqual(saved.usage, []);
  const reload = boot({ remote: saved });
  await reload.startup;
  assert.equal(reload.run("state.user.name"), "Riley");
  assert.equal(reload.run("state.user.email"), email);
  assert.equal(reload.run("state.usage.length"), 0);
});

test("T06 study insight reports zero, half and majority from the same count", () => {
  const { run } = boot({ offline: true });
  for (const [planned, expected] of [[0, "No study sessions"], [2, "Half of study sessions"], [3, "Most study sessions"]]) {
    run(`state.sessions = Array.from({ length: 4 }, (_, index) => ({
      date: iso(), tags: ["studying"], planned: index < ${planned}
    }));`);
    assert.ok(run('computeInsights().find(({ icon }) => icon === "⌁").title').startsWith(expected));
    assert.match(run('computeInsights().find(({ icon }) => icon === "⌁").body'), new RegExp(`^${planned} of 4`));
  }
});

test("T07 reports whitespace input in the field and accepts a subsequent app name", () => {
  const { run, node, document, handlers } = boot({ offline: true });
  const input = node("#newAppName", { id: "newAppName", value: "    " });
  const error = node("#newAppNameError");
  node("#newAppCategory", { value: "Other" });
  node("#newAppPurpose", { value: "" });
  node("#newAppLimit", { value: 0 });
  run("saveNewApp()");
  assert.equal(document.activeElement, input);
  assert.equal(input["aria-invalid"], "true");
  assert.equal(error.textContent, "Enter an app or website name.");
  assert.equal(run("state.apps.length"), 6);
  input.value = "  Demo App  ";
  handlers.get("input")({ target: input });
  run("saveNewApp()");
  assert.equal(error.textContent, "");
  assert.equal(run("state.apps.at(-1).name"), "Demo App");
});

test("T09 search updates results without repainting the app or changing focus", () => {
  const { run, node, document, handlers } = boot({ offline: true });
  run('state.sessions = [{ id: "test", appId: "tiktok", date: iso(), reason: "Algebra", source: "user-entered" }]');
  const app = node("#app");
  const results = node("#journalResults");
  const search = node("#journalSearch", { id: "journalSearch" });
  app.innerHTML = "unchanged shell";
  search.focus();
  for (const value of ["a", "al", "alg", "alge", "algeb", "algebra"]) {
    search.value = value;
    handlers.get("input")({ target: search });
    assert.match(results.innerHTML, /Algebra/);
    assert.equal(document.activeElement, search);
    assert.equal(app.innerHTML, "unchanged shell");
  }
});

test("T11 steps through ordinary dates and both Detroit DST transitions", () => {
  const oldTimezone = process.env.TZ;
  process.env.TZ = "America/Detroit";
  try {
    const { run } = boot({ offline: true });
    for (const [date, yesterday] of [
      ["2026-02-11T00:30:00", "2026-02-10"],
      ["2026-03-09T00:30:00", "2026-03-08"],
      ["2026-11-01T23:30:00", "2026-10-31"],
      ["2026-11-02T00:30:00", "2026-11-01"]
    ]) {
      assert.equal(run(`offsetDate(1, new Date("${date}"))`), yesterday);
    }
  } finally {
    if (oldTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = oldTimezone;
  }
});

test("T12 ignores unplanned minutes in legacy analytics and saves new unplanned records with zero", () => {
  const { run, node } = boot({ offline: true });
  run(`state.sessions = [
    { date: iso(), planned: true, plannedMinutes: 20, actualMinutes: 30 },
    { date: iso(), planned: true, plannedMinutes: 20, actualMinutes: 15 },
    { date: iso(), planned: false, plannedMinutes: 5, actualMinutes: 25 }
  ];`);
  assert.match(run("computeInsights()[0].body"), /^1 of 2 planned sessions/);
  assert.equal(run("migrateLegacy(state).sessions.at(-1).plannedMinutes"), 0);
  for (const [id, value] of Object.entries({
    sessionApp: "canvas", sessionReason: "Coursework", sessionPlanned: 15,
    sessionActual: 12, sessionWasPlanned: "no", sessionMetNeed: "yes", sessionNote: ""
  })) node(`#${id}`, { value });
  run('saveSessionForm({ dataset: { mode: "log", id: "" } })');
  assert.equal(run("state.sessions.at(-1).plannedMinutes"), 0);
  assert.equal(run("state.usage.at(-1).minutes"), 12);
  assert.equal(run("state.usage.at(-1).intentional"), "automatic");
  assert.match(run("computeInsights().find(({ icon }) => icon === '↗').body"), /^1 of 2 planned sessions/);
});
