"use strict";

const STORAGE_KEY = "kaizen_screen_time_v4";
const AUTH_KEY = "kaizen_authenticated_email";
const PENDING_KEY = "kaizen_pending_profile";
const COLORS = ["#5968d8", "#3fa985", "#ec8c68", "#9471cf", "#d29b35", "#4d8bc8"];
const CATEGORIES = ["Social", "Entertainment", "Learning", "Productivity", "Communication", "News", "Other"];
const CONTEXT_TAGS = ["bored", "stressed", "waiting", "social", "studying", "relaxing"];
const PURPOSE_TAGS = ["connection", "relaxation", "learning", "news", "entertainment", "work"];
const DAILY_GOALS = {
  focus: ["Put your phone out of reach for one 20-minute focus block.", "Before opening a distracting app, write down the one task you want to finish.", "Keep one study or work session notification-free today."],
  sleep: ["Give yourself a screen-free final 20 minutes before bed.", "Charge your phone somewhere other than beside your bed tonight.", "Choose one calm, finite activity instead of scrolling at bedtime."],
  connection: ["Use one social app to message a specific person, then close it.", "Turn one passive scroll into a real check-in with someone you care about.", "Before opening social media, name the connection you are looking for."],
  presence: ["Leave your phone behind for one meal or short walk.", "Notice one automatic unlock and take one breath before choosing what to do.", "Pick one ordinary moment today to experience without a screen."],
  mood: ["When you reach for a screen from stress or boredom, name the feeling first.", "Try a two-minute non-screen reset before your next comfort scroll.", "After one entertainment session, note whether it gave you what you needed."],
  time: ["Set an intention and rough end time before your next entertainment session.", "Make one app session five minutes shorter than usual—only if that feels useful.", "Choose one app to open only with a specific purpose today."]
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const iso = (date = new Date()) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};
function offsetDate(days, date = new Date()) {
  const localDay = new Date(date);
  localDay.setHours(12, 0, 0, 0);
  localDay.setDate(localDay.getDate() - days);
  return iso(localDay);
}
const uid = (prefix = "id") => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
const esc = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
const fmt = (minutes = 0) => {
  const rounded = Math.max(0, Math.round(Number(minutes) || 0));
  return rounded >= 60 ? `${Math.floor(rounded / 60)}h${rounded % 60 ? ` ${rounded % 60}m` : ""}` : `${rounded}m`;
};
const prettyDate = (date) => new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
const sum = (items, key = "minutes") => items.reduce((total, item) => total + (Number(item[key]) || 0), 0);
const groupSum = (items, key, valueKey = "minutes") => items.reduce((result, item) => {
  result[item[key]] = (result[item[key]] || 0) + (Number(item[valueKey]) || 0);
  return result;
}, {});

function seedApps() {
  return [
    { id: "tiktok", name: "TikTok", category: "Social", icon: "♪", color: "#232630", purpose: "Relaxation and creative inspiration", concern: "Short breaks sometimes run longer than I planned", tags: ["relaxation", "entertainment"], limit: 35 },
    { id: "instagram", name: "Instagram", category: "Social", icon: "◎", color: "#c1459f", purpose: "Connection with friends", concern: "I sometimes keep scrolling after I have caught up", tags: ["connection"], limit: 30 },
    { id: "youtube", name: "YouTube", category: "Entertainment", icon: "▶", color: "#ed4a4d", purpose: "Course tutorials and entertainment", concern: "Autoplay makes time harder to notice", tags: ["learning", "entertainment"], limit: 60 },
    { id: "canvas", name: "Canvas", category: "Learning", icon: "C", color: "#cf4545", purpose: "Assignments and course updates", concern: "", tags: ["learning", "work"], limit: 0 },
    { id: "messages", name: "Messages", category: "Communication", icon: "✉", color: "#32aa6d", purpose: "Friends, family, and project coordination", concern: "", tags: ["connection"], limit: 0 },
    { id: "spotify", name: "Spotify", category: "Entertainment", icon: "♫", color: "#28a962", purpose: "Music for focus and relaxation", concern: "", tags: ["relaxation"], limit: 0 }
  ];
}

function emptyState() {
  return {
    version: 4,
    user: { name: "", email: "", weekStartsOn: 1 },
    apps: seedApps(),
    usage: [], sessions: [], reflections: [], experiments: [],
    dailyReflections: [], weeklyReviews: [], dailyGoals: [], activeSession: null,
    onboarding: { completed: false, focusAreas: [], targetAppIds: [], timeBackMinutes: 30, moments: [], pace: "gentle", tone: "encouraging" },
    meta: { sampleData: false, createdAt: new Date().toISOString() }
  };
}

const legacySampleReflections = new Set([
  "m1", "m2", "m3", "j1", "j2", "a1", "nia1", "owen1", "lucia1", "marcus1",
  "priya1", "ben1", "aisha1", "diego1", "hannah1", "noah1", "fatima1", "ethan1",
  "zoe1", "caleb1", "mei1", "gabriel1", "elena1", "jamal1", "sophie1", "ravi1",
  "morgan1", "taylor1", "imani1", "liam1", "ren1"
]);

function isSample(record, collection) {
  if (record.source === "simulated") return true;
  if (collection === "usage") return /^sample_(?:[0-9]|1[0-3])_(?:tiktok|instagram|youtube|canvas|messages|spotify)$/.test(record.id);
  if (collection === "sessions") return /^session_seed_[1-3]$/.test(record.id);
  return /^reflection_seed_[1-3]$/.test(record.id) || legacySampleReflections.has(record.id);
}

function normalizeActivity(snapshot) {
  for (const collection of ["usage", "sessions", "reflections"]) {
    snapshot[collection] = snapshot[collection].map((record) => ({
      ...record,
      source: isSample(record, collection) ? "simulated" : "user-entered",
      ...(collection === "sessions" && record.planned === false ? { plannedMinutes: 0 } : {})
    }));
  }
  snapshot.meta = {
    ...snapshot.meta,
    sampleData: ["usage", "sessions", "reflections"].some((key) => snapshot[key].some((record) => record.source === "simulated"))
  };
  return snapshot;
}

function migrateLegacy(raw) {
  if (!raw || typeof raw !== "object") return emptyState();
  if (raw.version === 4 && Array.isArray(raw.apps)) {
    const defaults = emptyState();
    return normalizeActivity({ ...defaults, ...raw, user: { ...defaults.user, ...(raw.user || {}) }, onboarding: { ...defaults.onboarding, ...(raw.onboarding || {}) }, apps: raw.apps || [], usage: raw.usage || [], sessions: raw.sessions || [], reflections: raw.reflections || [], experiments: (raw.experiments || []).filter((item) => item.id !== "experiment_seed_1"), dailyReflections: raw.dailyReflections || [], weeklyReviews: raw.weeklyReviews || [], dailyGoals: raw.dailyGoals || [] });
  }
  if (raw.profiles) {
    const legacy = raw.profiles[raw.selected] || raw.profiles.maya || Object.values(raw.profiles)[0];
    const next = emptyState();
    if (!legacy) return next;
    const byName = new Map(next.apps.map((app) => [app.name.toLowerCase(), app.id]));
    for (const { app } of [...(legacy.usage || []), ...(legacy.reflections || [])]) {
      const name = String(app || "Other");
      if (byName.has(name.toLowerCase())) continue;
      const id = uid("app");
      next.apps.push({ id, name, category: "Other", icon: name[0].toUpperCase(), color: COLORS[next.apps.length % COLORS.length], purpose: "", concern: "", tags: [], limit: 0 });
      byName.set(name.toLowerCase(), id);
    }
    next.user.name = (legacy.name || "Maya").split(" ")[0];
    next.usage = (legacy.usage || []).map((record, index) => ({ id: `legacy_${index}_${record.date}`, appId: byName.get(String(record.app || "Other").toLowerCase()), date: record.date, minutes: Number(record.minutes) || 0, source: record.source || "simulated", intentional: /course|study|project|friend|family/i.test(record.reason || "") ? "intentional" : "automatic" }));
    next.reflections = (legacy.reflections || []).map((reflection) => ({ id: reflection.id || uid("reflection"), type: "daily", date: reflection.date, appId: byName.get(String(reflection.app || "Other").toLowerCase()), intentional: reflection.worth === "No" ? "automatic" : "intentional", lookingFor: reflection.reason || "", metNeed: String(reflection.worth || "Somewhat").toLowerCase(), smallChange: "", note: reflection.feeling || "", tags: [], source: reflection.source }));
    next.apps = next.apps.map((app) => ({ ...app, limit: Number(legacy.limits?.[app.name]) || app.limit, ...(legacy.purposes?.[app.name] ? { purpose: legacy.purposes[app.name].purpose || app.purpose, concern: legacy.purposes[app.name].concern || "", tags: legacy.purposes[app.name].tags || app.tags } : {}) }));
    return normalizeActivity(next);
  }
  return emptyState();
}

let signedInEmail = localStorage.getItem(AUTH_KEY) || "";
let state;
try {
  const snapshot = signedInEmail ? JSON.parse(localStorage.getItem(STORAGE_KEY)) : null;
  const matchesProfile = !snapshot?.user?.email || snapshot.user.email.toLowerCase() === signedInEmail;
  if (matchesProfile && (Array.isArray(snapshot?.apps) && snapshot.version === 4 || snapshot?.profiles)) {
    state = migrateLegacy(snapshot);
  }
} catch (error) {
  console.info("Could not read the local profile snapshot.", error);
}
if (!state) {
  if (signedInEmail) localStorage.removeItem(PENDING_KEY);
  state = emptyState();
}
if (signedInEmail) state.user.email ||= signedInEmail;
const validViews = ["today", "apps", "journal", "insights", "settings"];
let currentView = validViews.includes(location.hash.slice(1)) ? location.hash.slice(1) : "today";
let journalSearch = "";
let journalApp = "all";
let journalKind = "all";
let syncTimer = null;
let lastSynced = "";
let syncRequest = null;
let pauseTimer = null;
let onboardingStep = 0;
let onboardingDraft = null;

function appById(id) { return state.apps.find((app) => app.id === id) || { id, name: "Unknown app", category: "Other", icon: "?", color: "#7b8597", tags: [] }; }
function recordsForDate(date) { return state.usage.filter((record) => record.date === date); }
function recordsBetween(startDaysAgo, endDaysAgo = 0) {
  const start = offsetDate(startDaysAgo);
  const end = offsetDate(endDaysAgo);
  return state.usage.filter((record) => record.date >= start && record.date <= end);
}
function todayUsage(appId) { return sum(recordsForDate(iso()).filter((record) => !appId || record.appId === appId)); }
function save(message) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  localStorage.setItem(PENDING_KEY, signedInEmail);
  scheduleSync();
  if (message) toast(message);
}
function stateHeaders(extra = {}) {
  return { ...extra, "X-Kaizen-Expected-Account": signedInEmail };
}
function scheduleSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncBackend, 350);
}
function hasPendingSave() {
  return Boolean(signedInEmail && localStorage.getItem(PENDING_KEY) === signedInEmail);
}
async function syncBackend() {
  while (syncRequest) await syncRequest;
  if (!hasPendingSave()) return true;
  const email = signedInEmail;
  const encoded = JSON.stringify(state);
  setSyncStatus("saving");
  syncRequest = (async () => {
    try {
      const response = await fetch("/api/state", { method: "PUT", headers: stateHeaders({ "Content-Type": "application/json" }), body: JSON.stringify({ state }) });
      if ([401, 409].includes(response.status)) {
        lockAccount("Sign in again to sync your saved changes.");
        return false;
      }
      if (!response.ok) throw new Error(`Save failed: ${response.status}`);
      if (signedInEmail === email) {
        lastSynced = encoded;
        if (JSON.stringify(state) === encoded) localStorage.removeItem(PENDING_KEY);
        setSyncStatus(hasPendingSave() ? "saving" : "synced");
      }
      return true;
    } catch (error) {
      console.info("Using local browser storage.", error);
      setSyncStatus("local");
      return false;
    } finally {
      syncRequest = null;
    }
  })();
  return syncRequest;
}
function acceptSavedProfile(snapshot) {
  state = migrateLegacy(snapshot);
  state.user.email ||= signedInEmail;
  const encoded = JSON.stringify(state);
  lastSynced = encoded;
  localStorage.setItem(STORAGE_KEY, encoded);
  if (encoded !== JSON.stringify(snapshot)) save();
}
async function hydrate() {
  if (!signedInEmail) return;
  if (hasPendingSave()) { await syncBackend(); return; }
  const email = signedInEmail;
  const initialState = JSON.stringify(state);
  try {
    const response = await fetch("/api/state", { headers: stateHeaders({ Accept: "application/json" }) });
    if (signedInEmail !== email) return;
    if ([401, 409].includes(response.status)) {
      lockAccount("Sign in again to continue.");
      return;
    }
    if (!response.ok) throw new Error(`Load failed: ${response.status}`);
    const payload = await response.json();
    if (signedInEmail !== email || hasPendingSave() || JSON.stringify(state) !== initialState) return;
    if (payload.state) {
      acceptSavedProfile(payload.state);
      if (JSON.stringify(state) === initialState) {
        setSyncStatus("synced");
      } else if (document.activeElement?.id === "journalSearch") {
        $("#journalApp").innerHTML = journalAppOptions();
        updateJournalResults();
      } else {
        if ($(".onboarding") && state.onboarding.completed) { onboardingDraft = null; closeModal(); }
        render();
      }
    } else if (state.onboarding.completed) {
      save();
    }
  } catch (error) {
    console.info("Backend unavailable; continuing locally.", error);
    setSyncStatus("local");
  }
}
function setSyncStatus(status) {
  const node = $("[data-sync-status]");
  if (!node) return;
  node.innerHTML = `<span class="sync-dot ${status === "local" ? "offline" : ""}"></span>${status === "synced" ? "Saved locally" : status === "saving" ? "Saving…" : "Browser only"}`;
}
function toast(message) {
  $("#toastRoot").innerHTML = `<div class="toast">${esc(message)}</div>`;
  setTimeout(() => { $("#toastRoot").innerHTML = ""; }, 2600);
}
function accountMessage(message, kind = "error") {
  const node = $("#accountMessage");
  if (node) { node.textContent = message; node.className = `account-message ${kind}`; }
}
async function checkAccountServer() {
  const node = $("#accountStatus"); if (!node) return;
  try { const response = await fetch("/api/health", { cache: "no-store" }); if (!response.ok) throw new Error(); node.innerHTML = `<i></i> Account storage connected`; node.className = "account-status online"; }
  catch { node.innerHTML = `<i></i> Offline · connect to sign in or create an account`; node.className = "account-status offline"; }
}
function appIcon(app, size = "") { return `<div class="app-icon ${size}" style="background:${esc(app.color)}">${esc(app.icon)}</div>`; }
const sourceLabel = (source) => source === "simulated" ? "sample" : "user-entered";

function render() {
  document.body.classList.toggle("auth-locked", !signedInEmail);
  if (!signedInEmail) { $("#app").innerHTML = ""; if (!$(".onboarding")) setTimeout(openOnboarding, 0); return; }
  const renderers = { today: renderToday, apps: renderApps, journal: renderJournal, insights: renderInsights, settings: renderSettings };
  $("#app").innerHTML = renderers[currentView]();
  if (currentView === "settings" && state.onboarding?.completed) $("#app .stack")?.insertAdjacentHTML("afterbegin", `<div class="card"><div class="card-head"><div><h2>Your Kaizen profile</h2><p class="sub">${esc(state.user.name)} · ${esc(state.user.email || "Local profile")}</p></div><span class="app-icon" style="background:#ff4f91">改</span></div><p class="sub">Daily practices draw from ${state.onboarding.focusAreas.length} selected focus areas. Your profile stays local.</p><div class="button-row" style="margin-top:13px"><button class="btn secondary" data-action="retake-survey">Update goals survey</button><button class="btn danger" data-action="sign-out">Sign out</button></div></div>`);
  if (currentView === "insights") $("#app > section > .stack")?.insertAdjacentHTML("afterbegin", renderProgressReport());
  $$(".tab-bar button").forEach((button) => button.classList.toggle("active", button.dataset.view === currentView));
  setSyncStatus(hasPendingSave() || !lastSynced ? "local" : "synced");
  if (!state.onboarding?.completed && !$(".onboarding")) {
    onboardingStep = 1;
    setTimeout(openOnboarding, 0);
  }
}

function todaysGoal() {
  const areas = state.onboarding?.focusAreas?.length ? state.onboarding.focusAreas : ["time"];
  const seed = [...iso()].reduce((total, char) => total + char.charCodeAt(0), 0);
  const area = areas[seed % areas.length];
  const options = DAILY_GOALS[area] || DAILY_GOALS.time;
  const pace = state.onboarding?.pace || "gentle";
  let text = options[seed % options.length];
  if (pace === "tiny") text = text.replace("20-minute", "5-minute").replace("20 minutes", "5 minutes").replace("five minutes", "two minutes");
  if (pace === "focused") text = text.replace("20-minute", "30-minute").replace("20 minutes", "30 minutes").replace("five minutes", "ten minutes");
  const moments = state.onboarding?.moments || [];
  const moment = moments.length ? moments[seed % moments.length] : "anytime";
  const momentPrompt = { morning: "Try it in your first hour awake.", focus: "Try it during study or work time.", breaks: "Try it during a short break.", social: "Try it when you feel disconnected.", stress: "Try it when stress or boredom shows up.", night: "Try it this evening." }[moment];
  if (momentPrompt) text = `${text} ${momentPrompt}`;
  const targets = state.onboarding?.targetAppIds || [];
  const app = targets.length ? appById(targets[seed % targets.length]) : null;
  if (app) text = `Before opening ${app.name}, ${text.charAt(0).toLowerCase()}${text.slice(1)}`;
  return { area, text, moment, app, record: (state.dailyGoals || []).find((item) => item.date === iso()) };
}
function renderDailyGoal() {
  if (!state.onboarding?.completed) return "";
  const goal = todaysGoal();
  const label = { focus: "Focus", sleep: "Rest", connection: "Connection", presence: "Presence", mood: "Emotional reset", time: "Intentional time" }[goal.area];
  const momentLabel = { morning: "morning", focus: "study or work time", breaks: "short breaks", social: "disconnected moments", stress: "stress or boredom", night: "evening" }[goal.moment] || "today";
  return `<div class="card daily-goal"><div class="goal-mark">一</div><div><span class="metric-label">Today’s small practice · ${esc(label)}</span><h2>${esc(goal.text)}</h2><p class="sub">Chosen from your survey focus. A suggestion, not a requirement.</p><div class="button-row">${goal.record ? `<span class="status-pill">${goal.record.status === "tried" ? "Tried today" : "Skipped today"}</span><button class="btn text" data-action="goal-feedback">Update</button>` : `<button class="btn primary" data-action="complete-goal">I tried it</button><button class="btn secondary" data-action="skip-goal">Not today</button>`}</div></div></div>`;
}

function renderProgressReport() {
  const recent = recordsBetween(6); const previous = recordsBetween(13, 7);
  const recentTotal = sum(recent); const previousTotal = sum(previous);
  const reclaimed = Math.max(0, previousTotal - recentTotal);
  const intentional = sum(recent.filter((item) => item.intentional === "intentional"));
  const intentionalPercent = recentTotal ? Math.round(intentional / recentTotal * 100) : 0;
  const goals = (state.dailyGoals || []).filter((item) => item.date >= offsetDate(6));
  const tried = goals.filter((item) => item.status === "tried").length;
  const target = (state.onboarding?.timeBackMinutes || 30) * 7;
  const change = previousTotal ? Math.round((recentTotal - previousTotal) / previousTotal * 100) : 0;
  const headline = reclaimed > 0 ? `You reclaimed ${fmt(reclaimed)} compared with last week.` : intentionalPercent >= 60 ? "Most recorded time was used intentionally." : "This week gives you a useful starting point.";
  const next = tried < 3 ? "Try checking in with one daily practice before changing your target." : change > 0 ? "Your time rose this week; look for the one app or moment that contributed most." : "Your current approach appears workable. Keep the next change small.";
  return `<div class="card progress-report"><div class="card-head"><div><span class="metric-label">Your weekly Kaizen report</span><h2>${esc(headline)}</h2><p class="sub">A descriptive summary of your saved records—not a wellness score.</p></div><span class="report-change ${change <= 0 ? "good" : "warn"}">${change > 0 ? "+" : ""}${change}%</span></div><div class="report-metrics"><div><b>${intentionalPercent}%</b><span>intentional time</span><i><em style="width:${intentionalPercent}%"></em></i></div><div><b>${tried} / ${Math.max(goals.length, 7)}</b><span>daily practices tried</span><i><em style="width:${Math.min(100, tried / 7 * 100)}%"></em></i></div><div><b>${fmt(reclaimed)}</b><span>of ${fmt(target)} weekly target</span><i><em style="width:${Math.min(100, reclaimed / Math.max(target,1) * 100)}%"></em></i></div></div><div class="report-note"><strong>One useful next step</strong><p>${esc(next)}</p></div></div>`;
}

function renderToday() {
  const today = recordsForDate(iso());
  const total = sum(today);
  const recentDays = Array.from({ length: 7 }, (_, index) => sum(recordsForDate(offsetDate(index + 1))));
  const average = recentDays.length ? recentDays.reduce((a, b) => a + b, 0) / recentDays.length : 0;
  const difference = average ? Math.round((total - average) / average * 100) : 0;
  const intentional = sum(today.filter((record) => record.intentional === "intentional"));
  const automatic = Math.max(0, total - intentional);
  const byApp = Object.entries(groupSum(today, "appId")).sort((a, b) => b[1] - a[1]);
  const activeExperiment = state.experiments.find((experiment) => experiment.status === "active");
  return `<section>
    <div class="page-head"><div><h1>Today</h1><p>${prettyDate(iso())} · one small change at a time</p></div>${today.length ? `<span class="source-pill">${usageSourceLabel(today)}</span>` : ""}</div>
    ${state.activeSession ? renderActiveSession() : ""}
    <div class="stack">
      ${renderDailyGoal()}
      <div class="hero-total"><span class="metric-label">Total screen time</span><div class="metric-value">${fmt(total)}</div><span class="metric-note ${difference <= 0 ? "good" : ""}">${difference === 0 ? "About the same as" : `${Math.abs(difference)}% ${difference > 0 ? "above" : "below"}`} your recent daily average of ${fmt(average)}</span><div class="intent-split"><div><b>${fmt(intentional)}</b><span>marked intentional</span></div><div><b>${fmt(automatic)}</b><span>automatic or unplanned</span></div></div></div>
      <div class="quick-actions"><button class="quick-action" data-action="plan-session"><em>◎</em><b>Start intentionally</b><span>Choose a reason and a time before opening</span></button><button class="quick-action" data-action="log-session"><em>＋</em><b>Log a session</b><span>Add what happened in a few taps</span></button></div>
      <div class="card"><div class="card-head"><div><h2>Today by app</h2><p class="sub">Usage records are labeled by source</p></div><button class="btn text" data-view="apps">All apps</button></div>${byApp.length ? byApp.map(([appId, minutes]) => usageRow(appById(appId), minutes, total)).join("") : emptyInline("No usage recorded today", "Log a session when you are ready.")}</div>
      <div class="card"><div class="card-head"><div><h2>Limits, not locks</h2><p class="sub">Your own optional cues for a pause</p></div></div>${renderLimitProgress(today)}</div>
      <div class="card mint prompt-card"><img src="assets/pip-panda.png" alt="Pip the panda"><div><h3>What took more time than expected?</h3><p>Notice what you were looking for, whether it helped, and one small thing to try tomorrow.</p><div class="button-row"><button class="btn primary" data-action="daily-reflection">Reflect</button><button class="btn secondary" data-action="skip-prompt">Skip today</button></div></div></div>
      ${activeExperiment ? renderExperimentCard(activeExperiment, true) : renderGuidedExperimentCard()}
    </div>
  </section>`;
}

function usageSourceLabel(records) {
  const sources = new Set(records.map((record) => sourceLabel(record.source)));
  return sources.size > 1 ? "sample + user-entered" : [...sources][0] || "";
}

function usageRow(app, minutes, total) {
  const todayRecords = recordsForDate(iso()).filter((record) => record.appId === app.id);
  const intentional = sum(todayRecords.filter((record) => record.intentional === "intentional"));
  return `<div class="usage-row" data-action="app-detail" data-id="${esc(app.id)}">${appIcon(app)}<div><strong>${esc(app.name)}</strong><small>${esc(app.category)} · ${intentional >= minutes / 2 ? "mostly intentional" : "mostly automatic"}</small><div class="mini-progress"><i style="width:${Math.min(100, minutes / Math.max(total, 1) * 100)}%;background:${esc(app.color)}"></i></div></div><div class="minutes">${fmt(minutes)}<small>${usageSourceLabel(todayRecords)}</small></div></div>`;
}
function renderLimitProgress(today) {
  const limited = state.apps.filter((app) => app.limit > 0);
  if (!limited.length) return emptyInline("No limits set", "Set one from an app page if a gentle cue would help.");
  return limited.map((app) => {
    const used = sum(today.filter((record) => record.appId === app.id));
    const percent = Math.min(100, used / app.limit * 100);
    return `<div class="app-row">${appIcon(app)}<div><strong>${esc(app.name)}</strong><small>${fmt(used)} of ${fmt(app.limit)}</small><div class="mini-progress"><i style="width:${percent}%;background:${used > app.limit ? "#ec8c68" : app.color}"></i></div></div><div class="minutes ${used > app.limit ? "warn" : ""}">${Math.round(percent)}%</div></div>`;
  }).join("");
}
function renderActiveSession() {
  const session = state.activeSession;
  const app = appById(session.appId);
  return `<div class="card mint" style="margin-bottom:14px"><div class="card-head"><div><span class="status-pill">In progress</span><h3 style="margin-top:8px">${esc(app.name)} · ${fmt(session.plannedMinutes)} planned</h3><p class="sub">${esc(session.reason || "Intentional session")}</p></div>${appIcon(app)}</div><div class="button-row"><button class="btn primary" data-action="finish-session">Finish session</button><button class="btn secondary" data-action="cancel-session">Cancel</button></div></div>`;
}

function renderApps() {
  const recent = recordsBetween(6);
  return `<section><div class="page-head"><div><h1>Apps</h1><p>Purpose, patterns, goals, and related reflections</p></div><button class="btn primary small" data-action="add-app">＋ Add</button></div><div class="stack"><div class="card"><div class="field" style="margin:0"><input class="search" id="appSearch" type="search" placeholder="Search apps or websites" aria-label="Search apps and websites"></div></div><div id="appList" class="card">${state.apps.length ? state.apps.map((app) => appListRow(app, recent)).join("") : emptyInline("No apps yet", "Add an app or website to begin.")}</div></div></section>`;
}
function appListRow(app, recent) {
  const records = recent.filter((record) => record.appId === app.id);
  const average = sum(records) / 7;
  return `<div class="app-row" data-app-search="${esc(`${app.name} ${app.category} ${app.tags.join(" ")}`.toLowerCase())}">${appIcon(app)}<div><strong>${esc(app.name)}</strong><small>${esc(app.category)} · ${fmt(average)}/day average</small><div>${app.tags.map((tag) => `<span class="tag">${esc(tag)}</span>`).join("")}</div></div><div class="minutes"><button class="btn small secondary" data-action="app-detail" data-id="${esc(app.id)}">Open</button></div></div>`;
}

function renderJournalResults() {
  const combined = [
    ...state.reflections.map((item) => ({ ...item, kind: "reflection" })),
    ...state.sessions.map((item) => ({ ...item, kind: "session" })),
    ...(state.dailyGoals || []).map((item) => ({ ...item, kind: "goal", appId: item.appId || "" }))
  ].filter((item) => {
    const app = appById(item.appId);
    const haystack = `${app.name} ${app.category} ${item.text || item.reason || ""} ${item.note || ""} ${item.lookingFor || ""} ${(item.tags || []).join(" ")}`.toLowerCase();
    return (!journalSearch || haystack.includes(journalSearch)) && (journalApp === "all" || item.appId === journalApp) && (journalKind === "all" || item.kind === journalKind || item.intentional === journalKind);
  }).sort((a, b) => b.date.localeCompare(a.date));
  return combined.length ? combined.map(timelineItem).join("") : emptyInline("Nothing matches these filters", "Try another filter or add a screen-time reflection.");
}
function updateJournalResults() {
  $("#journalResults").innerHTML = renderJournalResults();
}
function journalAppOptions() {
  return `<option value="all">All apps</option>${state.apps.map((app) => `<option value="${esc(app.id)}" ${journalApp === app.id ? "selected" : ""}>${esc(app.name)}</option>`).join("")}`;
}
function renderJournal() {
  return `<section><div class="page-head"><div><h1>Journal</h1><p>Screen-time sessions and reflections, connected by date</p></div><button class="btn primary small" data-action="daily-reflection">＋ Reflect</button></div><div class="stack"><div class="card"><input class="search" id="journalSearch" type="search" aria-label="Search journal" value="${esc(journalSearch)}" placeholder="Search app, tag, or reflection"><div class="filter-bar" style="margin-top:10px"><button class="chip ${journalKind === "all" ? "active" : ""}" data-journal-kind="all" aria-pressed="${journalKind === "all"}">All</button><button class="chip ${journalKind === "reflection" ? "active" : ""}" data-journal-kind="reflection" aria-pressed="${journalKind === "reflection"}">Reflections</button><button class="chip ${journalKind === "session" ? "active" : ""}" data-journal-kind="session" aria-pressed="${journalKind === "session"}">Sessions</button><button class="chip ${journalKind === "intentional" ? "active" : ""}" data-journal-kind="intentional" aria-pressed="${journalKind === "intentional"}">Intentional</button><button class="chip ${journalKind === "automatic" ? "active" : ""}" data-journal-kind="automatic" aria-pressed="${journalKind === "automatic"}">Automatic</button></div><div class="field" style="margin:8px 0 0"><select id="journalApp" aria-label="Filter journal by app">${journalAppOptions()}</select></div></div><div class="card"><div class="timeline" id="journalResults">${renderJournalResults()}</div></div></div></section>`;
}
function timelineItem(item) {
  const app = appById(item.appId);
  if (item.kind === "goal") return `<article class="timeline-item goal"><time>${prettyDate(item.date)} · daily practice</time><div class="timeline-card"><h3>${item.status === "tried" ? "Tried" : "Skipped"} · ${esc(item.text)}</h3>${item.feeling ? `<p><b>How it felt:</b> ${esc(item.feeling)}</p>` : ""}${item.note ? `<p>${esc(item.note)}</p>` : ""}</div></article>`;
  if (item.kind === "session") return `<article class="timeline-item session"><time>${prettyDate(item.date)} · ${sourceLabel(item.source)} session</time><div class="timeline-card"><h3>${esc(app.name)} · ${fmt(item.actualMinutes)}</h3><p><b>Opened for:</b> ${esc(item.reason || "Not recorded")}</p><p>${item.planned && item.plannedMinutes ? `Planned ${fmt(item.plannedMinutes)} · ` : ""}${item.metNeed ? `Need met: ${esc(item.metNeed)}` : ""}</p><div>${(item.tags || []).map((tag) => `<span class="tag">${esc(tag)}</span>`).join("")}</div><div class="timeline-actions"><button class="btn small secondary" data-action="edit-session" data-id="${item.id}">Edit</button><button class="btn small danger" data-action="delete-record" data-kind="session" data-id="${item.id}">Delete</button></div></div></article>`;
  return `<article class="timeline-item"><time>${prettyDate(item.date)} · ${sourceLabel(item.source)} reflection</time><div class="timeline-card"><h3>${esc(app.name)} · <span class="tag ${item.intentional === "automatic" ? "automatic" : "intentional"}">${esc(item.intentional || "not marked")}</span></h3>${item.lookingFor ? `<p><b>Looking for:</b> ${esc(item.lookingFor)}</p>` : ""}${item.note ? `<p>${esc(item.note)}</p>` : ""}${item.smallChange ? `<p><b>Small next step:</b> ${esc(item.smallChange)}</p>` : ""}<div>${(item.tags || []).map((tag) => `<span class="tag">${esc(tag)}</span>`).join("")}</div><div class="timeline-actions"><button class="btn small secondary" data-action="edit-reflection" data-id="${item.id}">Edit</button><button class="btn small danger" data-action="delete-record" data-kind="reflection" data-id="${item.id}">Delete</button></div></div></article>`;
}

function renderInsights() {
  const last7 = recordsBetween(6);
  const previous7 = recordsBetween(13, 7);
  const days = Array.from({ length: 7 }, (_, index) => ({ date: offsetDate(6 - index), minutes: sum(recordsForDate(offsetDate(6 - index))) }));
  const max = Math.max(...days.map((day) => day.minutes), 1);
  const insights = computeInsights();
  const active = state.experiments.find((experiment) => experiment.status === "active");
  const completed = state.experiments.filter((experiment) => experiment.status !== "active");
  return `<section><div class="page-head"><div><h1>Insights</h1><p>Patterns from your records—not guesses about why</p></div><span class="status-pill">Last 7 days</span></div><div class="stack"><div class="card"><div class="card-head"><div><h2>Weekly rhythm</h2><p class="sub">${fmt(sum(last7))} this week · ${fmt(sum(previous7))} the week before</p></div></div><div class="day-chart">${days.map((day) => `<div class="day-bar ${day.date === iso() ? "today" : ""}"><span>${fmt(day.minutes)}</span><i style="height:${Math.max(5, day.minutes / max * 105)}px"></i><span>${prettyDate(day.date).split(",")[0]}</span></div>`).join("")}</div></div><div class="stack">${insights.map((insight) => `<div class="card insight-card"><span class="insight-icon">${insight.icon}</span><h3>${esc(insight.title)}</h3><p>${esc(insight.body)}</p><p class="evidence">Based on ${esc(insight.evidence)}</p></div>`).join("")}</div>${active ? renderExperimentCard(active, false) : `<div class="card mint"><h2>One small experiment</h2><p class="sub">Turn a pattern into a short, optional adjustment.</p><button class="btn primary" style="margin-top:13px" data-action="new-experiment">Start an experiment</button></div>`}${completed.length ? `<div class="card"><div class="card-head"><div><h2>Past experiments</h2><p class="sub">Keep what helped; leave what did not.</p></div></div>${completed.map((experiment) => `<div class="entry-row"><div class="app-icon" style="background:#6875d7">✓</div><div><strong>${esc(experiment.title)}</strong><small>${experiment.status} · ${experiment.checks.length} check-ins</small></div><button class="btn small secondary" data-action="experiment-summary" data-id="${experiment.id}">Review</button></div>`).join("")}</div>` : ""}<div class="card"><div class="card-head"><div><h2>Weekly reflection</h2><p class="sub">Choose one pattern and one small next step.</p></div></div>${renderWeeklyReview()}</div></div></section>`;
}
function computeInsights() {
  const recentSessions = state.sessions.filter((session) => session.date >= offsetDate(13));
  const study = recentSessions.filter((session) => session.tags?.includes("studying"));
  const studyIntentional = study.filter((session) => session.planned || state.reflections.some((reflection) => reflection.sessionId === session.id && reflection.intentional === "intentional"));
  const planned = recentSessions.filter((session) => session.planned && session.plannedMinutes > 0 && session.actualMinutes > 0);
  const over = planned.filter((session) => session.actualMinutes > session.plannedMinutes);
  const automaticByApp = Object.entries(groupSum(state.usage.filter((record) => record.date >= offsetDate(6) && record.intentional === "automatic"), "appId")).sort((a, b) => b[1] - a[1]);
  const topAutomatic = automaticByApp[0];
  const result = [];
  if (topAutomatic) result.push({ icon: "◎", title: `${appById(topAutomatic[0]).name} had the most automatic time`, body: `${fmt(topAutomatic[1])} was marked automatic or unplanned. This describes the records, not the reason behind them.`, evidence: "the last 7 days of usage labels" });
  if (study.length) {
    const studyRatio = studyIntentional.length / study.length;
    const title = studyRatio === 0 ? "No study sessions were marked intentional"
      : studyRatio < 0.5 ? "Fewer than half of study sessions were intentional"
      : studyRatio === 0.5 ? "Half of study sessions were intentional"
      : studyRatio === 1 ? "All study sessions were intentional"
      : "Most study sessions were intentional";
    result.push({ icon: "⌁", title, body: `${studyIntentional.length} of ${study.length} study-tagged sessions were planned or connected to an intentional reflection.`, evidence: `${study.length} study-tagged sessions from the last 14 days` });
  }
  if (planned.length) result.push({ icon: "↗", title: over.length > planned.length / 2 ? "Planned sessions often ran longer" : "Planned and actual time were usually close", body: `${over.length} of ${planned.length} planned sessions went beyond the intended duration.`, evidence: `${planned.length} sessions with both planned and actual time` });
  if (!result.length) result.push({ icon: "·", title: "More records will reveal patterns", body: "Log a few sessions and mark whether they felt intentional. Insights stay descriptive and traceable to your data.", evidence: "the records currently available" });
  return result;
}
function renderWeeklyReview() {
  const latest = state.weeklyReviews.slice().sort((a, b) => b.date.localeCompare(a.date))[0];
  return `<form id="weeklyReviewForm"><div class="field"><label>One pattern I noticed</label><textarea id="weeklyPattern" placeholder="For example: short breaks often became longer at night">${esc(latest?.pattern || "")}</textarea></div><div class="field"><label>One small next step</label><textarea id="weeklyStep" placeholder="For example: pause before opening TikTok after 10 p.m.">${esc(latest?.nextStep || "")}</textarea></div><button class="btn primary" type="submit">Save weekly reflection</button></form>`;
}

function renderExperimentCard(experiment, compact) {
  const days = Array.from({ length: experiment.durationDays }, (_, index) => offsetDate(-index, new Date(`${experiment.startDate}T12:00:00`)));
  const todayCheck = experiment.checks.find((check) => check.date === iso());
  return `<div class="card experiment"><div class="card-head"><div><span class="status-pill">Kaizen experiment</span><h3 style="margin-top:8px">${esc(experiment.title)}</h3><p class="sub">${esc(experiment.situation || "Any relevant moment")} · ${experiment.durationDays} days</p></div><button class="btn small text" data-action="edit-experiment" data-id="${experiment.id}">Edit</button></div><div class="experiment-checks">${days.map((date) => { const check = experiment.checks.find((item) => item.date === date); return `<span class="${check ? check.tried ? "done" : "missed" : ""}" title="${prettyDate(date)}">${check ? check.tried ? "✓" : "–" : "·"}</span>`; }).join("")}</div><div class="button-row">${todayCheck ? `<span class="status-pill">Checked in today</span>` : `<button class="btn mint" data-action="experiment-checkin" data-id="${experiment.id}">Daily check-in</button>`}<button class="btn secondary" data-action="experiment-summary" data-id="${experiment.id}">${compact ? "Review" : "Summarize"}</button></div></div>`;
}

function renderGuidedExperimentCard() {
  return `<div class="card coach-card"><span class="metric-label">Build a useful experiment</span><h2>What would you like your screen time to make easier?</h2><p class="sub">Answer three quick questions. Kaizen will turn your answers into one specific practice you can actually evaluate.</p><div class="coach-options"><button data-action="guided-experiment" data-area="focus">Finish something important</button><button data-action="guided-experiment" data-area="sleep">Wind down more easily</button><button data-action="guided-experiment" data-area="connection">Connect with someone</button><button data-action="guided-experiment" data-area="presence">Be present for a moment</button></div></div>`;
}

function renderSettings() {
  const counts = (source) => ["usage", "sessions", "reflections"].map((key) => state[key].filter((record) => record.source === source).length);
  const [sampleUsage, sampleSessions, sampleReflections] = counts("simulated");
  const [personalUsage, personalSessions, personalReflections] = counts("user-entered");
  return `<section><div class="page-head"><div><h1>Settings</h1><p>Data sources, export, and clear controls</p></div><span class="status-pill" data-sync-status><span class="sync-dot"></span>Checking…</span></div><div class="stack"><div class="card"><h2>Data sources</h2><div class="entry-row"><div class="app-icon" style="background:#d29b35">S</div><div><strong>Sample records</strong><small>${sampleUsage} usage records · ${sampleSessions} sessions · ${sampleReflections} reflections</small></div><button class="btn small danger" data-action="remove-sample">Remove</button></div><div class="entry-row"><div class="app-icon" style="background:#3fa985">U</div><div><strong>User-entered records</strong><small>${personalUsage} usage records · ${personalSessions} sessions · ${personalReflections} reflections</small></div><span></span></div><p class="sub" style="margin-top:12px">Kaizen cannot read iOS Screen Time, inspect browser history, monitor other apps, or enforce limits.</p></div><div class="card"><h2>Export</h2><p class="sub">Download apps, settings, usage, sessions, reflections, tags, limits, experiments, and weekly reviews as JSON.</p><button class="btn primary" style="margin-top:13px" data-action="export-data">Export my data</button></div><div class="card"><h2>Storage</h2><p class="sub">The local server stores data in SQLite and the browser keeps a fallback copy. There are no cloud accounts or third-party trackers.</p></div><div class="card peach"><h2>Clear saved activity</h2><p class="sub">This removes usage, sessions, reflections, experiments, and reviews. Your profile and app settings are kept.</p><button class="btn danger" style="margin-top:13px" data-action="clear-all">Clear activity</button></div></div></section>`;
}

function emptyInline(title, body) { return `<div class="empty"><h3>${esc(title)}</h3><p>${esc(body)}</p></div>`; }
function modal(content, label = "Dialog") {
  $("#modalRoot").innerHTML = `<div class="modal-backdrop" role="presentation"><section class="modal" role="dialog" aria-modal="true" aria-label="${esc(label)}"><div class="modal-handle"></div>${content}</section></div>`;
  setTimeout(() => $("#modalRoot input, #modalRoot select, #modalRoot textarea, #modalRoot button")?.focus(), 20);
}
function closeModal() { clearInterval(pauseTimer); $("#modalRoot").innerHTML = ""; }
function modalHead(title, subtitle = "") { return `<div class="modal-head"><div><h2>${esc(title)}</h2>${subtitle ? `<p class="sub">${esc(subtitle)}</p>` : ""}</div><button class="close" data-close aria-label="Close">×</button></div>`; }
function pandaMessage(title, body) { return `<div class="panda-message"><img src="assets/pip-panda.png" alt="Pip the panda"><p><strong>${esc(title)}</strong>${esc(body)}</p></div>`; }
function appOptions(selected = "") { return state.apps.map((app) => `<option value="${esc(app.id)}" ${app.id === selected ? "selected" : ""}>${esc(app.name)}</option>`).join(""); }
function tagsPicker(selected = []) { return `<div class="filter-bar">${CONTEXT_TAGS.map((tag) => `<button type="button" class="chip ${selected.includes(tag) ? "active" : ""}" data-pick-tag="${tag}">${tag}</button>`).join("")}</div>`; }

function openSessionForm(mode = "log", existing = null) {
  const session = existing || { appId: state.apps[0]?.id, date: iso(), reason: "", plannedMinutes: mode === "plan" ? 15 : 0, actualMinutes: 15, planned: mode === "plan", metNeed: "somewhat", tags: [], note: "" };
  modal(`${modalHead(existing ? "Edit session" : mode === "plan" ? "Start with intention" : "Log a screen-time session", mode === "plan" ? "A reason and a rough time are enough." : "Approximate is okay—keep it quick.")}<form id="sessionForm" data-mode="${mode}" data-id="${existing?.id || ""}"><div class="field"><label>App or website</label><select id="sessionApp" required>${appOptions(session.appId)}</select></div><div class="field"><label>What are you opening it for?</label><input id="sessionReason" value="${esc(session.reason)}" placeholder="Relax, reply to someone, study…"></div><div class="field-grid"><div class="field"><label>${mode === "plan" ? "Intended minutes" : "Planned minutes (optional)"}</label><input id="sessionPlanned" type="number" ${mode !== "plan" && !session.planned ? "disabled" : ""} min="0" max="1440" value="${session.plannedMinutes || 0}"></div>${mode === "plan" ? "" : `<div class="field"><label>Actual minutes</label><input id="sessionActual" type="number" min="1" max="1440" required value="${session.actualMinutes || 1}"></div>`}</div>${mode === "plan" ? "" : `<div class="field"><label>Was this session planned?</label><select id="sessionWasPlanned"><option value="yes" ${session.planned ? "selected" : ""}>Yes</option><option value="no" ${!session.planned ? "selected" : ""}>No / automatic</option></select></div><div class="field"><label>Did it meet the need?</label><select id="sessionMetNeed"><option value="yes" ${session.metNeed === "yes" ? "selected" : ""}>Yes</option><option value="somewhat" ${session.metNeed === "somewhat" ? "selected" : ""}>Somewhat</option><option value="no" ${session.metNeed === "no" ? "selected" : ""}>No</option></select></div><div class="field"><label>Context tags (optional)</label>${tagsPicker(session.tags)}</div><div class="field"><label>Short reflection (optional)</label><textarea id="sessionNote" placeholder="What did you notice?">${esc(session.note)}</textarea></div>`}<div class="modal-actions"><button type="button" class="btn secondary" data-close>Cancel</button><button class="btn primary" type="submit">${existing ? "Save changes" : mode === "plan" ? "Start session" : "Save session"}</button></div></form>`, "Session form");
}

function openFinishSession() {
  const session = state.activeSession;
  if (!session) return;
  modal(`${modalHead("How did the session go?", "A few taps are enough.")}<form id="finishSessionForm"><div class="field"><label>Approximate actual minutes</label><input id="finishActual" type="number" min="1" max="1440" required value="${session.plannedMinutes}"></div><div class="field"><label>Did it meet the need?</label><select id="finishMetNeed"><option value="yes">Yes</option><option value="somewhat" selected>Somewhat</option><option value="no">No</option></select></div><div class="field"><label>Context tags</label>${tagsPicker([])}</div><div class="field"><label>Optional note</label><textarea id="finishNote" placeholder="What did you notice?"></textarea></div><div class="modal-actions"><button type="button" class="btn secondary" data-close>Skip for now</button><button class="btn primary" type="submit">Save session</button></div></form>`, "Finish session");
}

function openReflection(existing = null, appId = "") {
  const reflection = existing || { appId: appId || state.apps[0]?.id, intentional: "intentional", unexpected: "", lookingFor: "", metNeed: "somewhat", smallChange: "", note: "", tags: [] };
  modal(`${modalHead(existing ? "Edit reflection" : "A short screen-time reflection", "Save any answers you want; partial reflections are welcome.")}${pandaMessage("Pip says", "Notice first. Change only what feels useful.")}<form id="reflectionForm" data-id="${existing?.id || ""}"><div class="field"><label>App or website</label><select id="reflectionApp">${appOptions(reflection.appId)}</select></div><div class="field"><label>Which app took more time than expected?</label><input id="reflectionUnexpected" value="${esc(reflection.unexpected || "")}" placeholder="Optional"></div><div class="field"><label>What were you looking for when you opened it?</label><textarea id="reflectionLooking" placeholder="Connection, relief, information…">${esc(reflection.lookingFor || "")}</textarea></div><div class="field"><label>Did using it meet that need?</label><select id="reflectionMet"><option value="yes" ${reflection.metNeed === "yes" ? "selected" : ""}>Yes</option><option value="somewhat" ${reflection.metNeed === "somewhat" ? "selected" : ""}>Somewhat</option><option value="no" ${reflection.metNeed === "no" ? "selected" : ""}>No</option><option value="" ${!reflection.metNeed ? "selected" : ""}>Skip</option></select></div><div class="field"><label>How would you describe the use?</label><select id="reflectionIntentional"><option value="intentional" ${reflection.intentional === "intentional" ? "selected" : ""}>Intentional / planned</option><option value="automatic" ${reflection.intentional === "automatic" ? "selected" : ""}>Automatic / unplanned</option><option value="" ${!reflection.intentional ? "selected" : ""}>Not sure</option></select></div><div class="field"><label>One small change for tomorrow</label><input id="reflectionChange" value="${esc(reflection.smallChange || "")}" placeholder="Optional and specific"></div><div class="field"><label>Anything else?</label><textarea id="reflectionNote" placeholder="Optional note">${esc(reflection.note || "")}</textarea></div><div class="field"><label>Context tags</label>${tagsPicker(reflection.tags || [])}</div><div class="modal-actions"><button type="button" class="btn secondary" data-close>Skip</button><button class="btn primary" type="submit">Save reflection</button></div></form>`, "Screen-time reflection");
}

function openAppDetail(id) {
  const app = appById(id);
  const records = state.usage.filter((record) => record.appId === id && record.date >= offsetDate(6));
  const days = Array.from({ length: 7 }, (_, index) => ({ date: offsetDate(6 - index), minutes: sum(records.filter((record) => record.date === offsetDate(6 - index))) }));
  const max = Math.max(...days.map((day) => day.minutes), 1);
  const relatedRefs = state.reflections.filter((item) => item.appId === id).slice(-3).reverse();
  const relatedSessions = state.sessions.filter((item) => item.appId === id).slice(-3).reverse();
  modal(`${modalHead(app.name, `${app.category} · ${fmt(sum(records) / 7)}/day recent average`)}<div class="day-chart">${days.map((day) => `<div class="day-bar ${day.date === iso() ? "today" : ""}"><span>${fmt(day.minutes)}</span><i style="height:${Math.max(5, day.minutes / max * 90)}px;background:${app.color}"></i><span>${prettyDate(day.date).split(",")[0]}</span></div>`).join("")}</div><form id="appForm" data-id="${app.id}" style="margin-top:20px"><div class="field-grid"><div class="field"><label for="appName">Name</label><input id="appName" value="${esc(app.name)}" required aria-describedby="appNameError"><small id="appNameError" role="alert"></small></div><div class="field"><label>Category</label><select id="appCategory">${CATEGORIES.map((category) => `<option ${app.category === category ? "selected" : ""}>${category}</option>`).join("")}</select></div></div><div class="field"><label>What is this app for?</label><input id="appPurpose" value="${esc(app.purpose || "")}" placeholder="Connection, learning, relaxation…"></div><div class="field"><label>Optional concern</label><textarea id="appConcern" placeholder="A pattern you want to notice">${esc(app.concern || "")}</textarea></div><div class="field"><label>Daily limit or goal in minutes (0 for none)</label><input id="appLimit" type="number" min="0" max="1440" value="${app.limit || 0}"></div><div class="field"><label>Purpose and helpful-use tags</label><div class="filter-bar">${PURPOSE_TAGS.map((tag) => `<button type="button" class="chip ${app.tags.includes(tag) ? "active" : ""}" data-pick-purpose="${tag}">${tag}</button>`).join("")}</div></div><div class="modal-actions"><button type="button" class="btn secondary" data-action="reflect-app" data-id="${app.id}">Reflect</button><button class="btn primary" type="submit">Save app</button></div></form><div class="card soft" style="margin-top:18px"><h3>Recent sessions & reflections</h3>${[...relatedSessions.map((item) => ({ date: item.date, text: `${fmt(item.actualMinutes)} ${sourceLabel(item.source)} session · ${item.reason || "No reason recorded"}` })), ...relatedRefs.map((item) => ({ date: item.date, text: `${sourceLabel(item.source)} reflection · ${item.note || item.lookingFor || "No note recorded"}` }))].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5).map((item) => `<div class="entry-row"><span class="tag">${prettyDate(item.date)}</span><div><small>${esc(item.text)}</small></div><span></span></div>`).join("") || `<p class="sub">No related entries yet.</p>`}</div>`, `${app.name} details`);
}

function openAddApp() {
  modal(`${modalHead("Add an app or website", "You can edit every field later.")}<form id="addAppForm"><div class="field-grid"><div class="field"><label for="newAppName">Name</label><input id="newAppName" required aria-describedby="newAppNameError" placeholder="App or website"><small id="newAppNameError" role="alert"></small></div><div class="field"><label>Category</label><select id="newAppCategory">${CATEGORIES.map((category) => `<option>${category}</option>`).join("")}</select></div></div><div class="field"><label>Purpose</label><input id="newAppPurpose" placeholder="What do you use it for?"></div><div class="field"><label>Daily limit (optional)</label><input id="newAppLimit" type="number" min="0" max="1440" value="0"></div><div class="modal-actions"><button type="button" class="btn secondary" data-close>Cancel</button><button class="btn primary" type="submit">Add app</button></div></form>`, "Add app");
}

function openExperiment(existing = null) {
  const experiment = existing || { title: "", appIds: [], situation: "", durationDays: 5 };
  modal(`${modalHead(existing ? "Adjust experiment" : "Choose one small change", "Specific, short, and optional works best.")}<form id="experimentForm" data-id="${existing?.id || ""}"><div class="field"><label>Small adjustment</label><input id="experimentTitle" required value="${esc(experiment.title)}" placeholder="Pause before short-video apps at night"></div><div class="field"><label>When or where does it apply?</label><input id="experimentSituation" value="${esc(experiment.situation || "")}" placeholder="After waking, after 10 p.m., while studying…"></div><div class="field"><label>Apps or websites</label><div class="filter-bar">${state.apps.map((app) => `<button type="button" class="chip ${experiment.appIds.includes(app.id) ? "active" : ""}" data-pick-app="${app.id}">${esc(app.name)}</button>`).join("")}</div></div><div class="field"><label>Try it for</label><select id="experimentDuration"><option value="3" ${experiment.durationDays === 3 ? "selected" : ""}>3 days</option><option value="5" ${experiment.durationDays === 5 ? "selected" : ""}>5 days</option><option value="7" ${experiment.durationDays === 7 ? "selected" : ""}>7 days</option></select></div><div class="modal-actions"><button type="button" class="btn secondary" data-close>Cancel</button><button class="btn primary" type="submit">${existing ? "Save adjustment" : "Start experiment"}</button></div></form>`, "Kaizen experiment");
}

function openGuidedExperiment(area) {
  const copy = { focus: ["Finish something important", "What do you want to make room for?"], sleep: ["Wind down more easily", "What would make bedtime feel calmer?"], connection: ["Connect with someone", "Who or what kind of connection matters?"], presence: ["Be present for a moment", "What moment do you want back?"] }[area] || ["Use time with intention", "What would feel more worthwhile?"];
  modal(`${modalHead(copy[0], "Three answers create a small, testable practice.")}<form id="guidedExperimentForm" data-area="${area}"><div class="field"><label>Which app usually pulls you away?</label><select id="guidedApp">${appOptions("")}</select></div><div class="field"><label>When does this usually happen?</label><select id="guidedMoment"><option value="morning">First thing in the morning</option><option value="work">While studying or working</option><option value="break">During a short break</option><option value="night">Late at night</option><option value="stress">When stressed or bored</option></select></div><div class="field"><label>${copy[1]}</label><input id="guidedInstead" required placeholder="For example: finish one problem, call a friend, fall asleep"></div><div class="field"><label>How small should the first attempt be?</label><select id="guidedSize"><option value="tiny">Tiny · one pause</option><option value="gentle" selected>Gentle · 10 minutes</option><option value="focused">Focused · 20 minutes</option></select></div><div class="modal-actions"><button type="button" class="btn secondary" data-close>Cancel</button><button class="btn primary" type="submit">Create my experiment</button></div></form>`, "Guided Kaizen experiment");
}

function saveGuidedExperiment(form) {
  const appId = $("#guidedApp").value; const app = appById(appId); const moment = $("#guidedMoment").value; const instead = $("#guidedInstead").value.trim(); const size = $("#guidedSize").value;
  const momentText = { morning: "in the morning", work: "while studying or working", break: "during a short break", night: "late at night", stress: "when stressed or bored" }[moment];
  const action = size === "tiny" ? "take one breath and choose" : size === "focused" ? "wait 20 minutes and do this first" : "wait 10 minutes and do this first";
  const experiment = { id: uid("experiment"), title: `${action}: ${instead}`, question: `When ${app.name} pulls me away ${momentText}, does pausing help me ${instead}?`, situation: `${app.name} · ${momentText}`, appIds: [appId], durationDays: 5, startDate: iso(), status: "active", checks: [], source: "guided-survey" };
  state.experiments.filter((item) => item.status === "active").forEach((item) => { item.status = "stopped"; }); state.experiments.push(experiment); save("Your experiment is ready"); closeModal(); render();
}

function openExperimentCheck(id) {
  const experiment = state.experiments.find((item) => item.id === id);
  modal(`${modalHead("Tiny daily check-in", experiment.title)}<form id="experimentCheckForm" data-id="${id}"><div class="field"><label>Did you try it today?</label><select id="checkTried"><option value="yes">Yes</option><option value="no">Not today</option></select></div><div class="field"><label>How did it feel?</label><select id="checkFeeling"><option value="helpful">Helpful</option><option value="neutral">Neutral</option><option value="difficult">Difficult</option></select></div><div class="field"><label>Optional note</label><textarea id="checkNote" placeholder="One sentence is enough"></textarea></div><div class="modal-actions"><button type="button" class="btn secondary" data-close>Skip</button><button class="btn primary" type="submit">Save check-in</button></div></form>`, "Experiment check-in");
}

function openExperimentSummary(id) {
  const experiment = state.experiments.find((item) => item.id === id);
  const tried = experiment.checks.filter((check) => check.tried).length;
  const helpful = experiment.checks.filter((check) => check.feeling === "helpful").length;
  modal(`${modalHead("Experiment review", experiment.title)}${pandaMessage("What happened?", `${tried} of ${experiment.checks.length} check-ins recorded trying the adjustment; ${helpful} felt helpful. This is a description, not a score.`)}<div class="card soft"><h3>Check-ins</h3>${experiment.checks.map((check) => `<div class="entry-row"><span class="tag">${prettyDate(check.date)}</span><div><strong>${check.tried ? "Tried it" : "Not today"}</strong><small>${esc(check.feeling)}${check.note ? ` · ${esc(check.note)}` : ""}</small></div><span></span></div>`).join("") || `<p class="sub">No check-ins yet.</p>`}</div><div class="modal-actions"><button class="btn secondary" data-action="experiment-decision" data-decision="stop" data-id="${id}">Stop</button><button class="btn secondary" data-action="edit-experiment" data-id="${id}">Adjust</button><button class="btn primary" data-action="experiment-decision" data-decision="keep" data-id="${id}">Keep it</button></div>`, "Experiment review");
}

function openGentlePause(appId, used, limit) {
  const app = appById(appId);
  modal(`${modalHead("A gentle pause", `${app.name} · ${fmt(used)} today`)}${pandaMessage("You reached your chosen cue", `Your ${fmt(limit)} goal is a moment to notice, not a lock. What would feel useful now?`)}<div class="modal-actions"><button class="btn secondary" data-close>Stop here</button><button class="btn secondary" data-action="start-pause" data-id="${appId}">Short pause</button><button class="btn primary" data-action="reflect-app" data-id="${appId}">Reflect first</button><button class="btn text" data-close>Continue</button></div>`, "Gentle limit pause");
}
function openPauseTimer(appId) {
  let seconds = 15;
  modal(`${modalHead("A short pause")}${pandaMessage("Fifteen quiet seconds", "You control this pause. Notice what you need, then choose again.")}<div class="pause-orb" id="pauseOrb" style="--progress:0deg"><b id="pauseCount">15</b></div><div class="modal-actions"><button class="btn secondary" data-action="reflect-app" data-id="${appId}">Skip and reflect</button><button class="btn primary" id="pauseDone" data-close disabled>Continue</button></div>`, "Pause timer");
  pauseTimer = setInterval(() => { seconds -= 1; const count = $("#pauseCount"); const orb = $("#pauseOrb"); if (count) count.textContent = seconds; if (orb) orb.style.setProperty("--progress", `${(15 - seconds) / 15 * 360}deg`); if (seconds <= 0) { clearInterval(pauseTimer); $("#pauseDone")?.removeAttribute("disabled"); } }, 1000);
}
function confirmAction(title, body, action, id = "", kind = "") {
  modal(`${modalHead(title)}<p class="sub">${esc(body)}</p><div class="modal-actions"><button class="btn secondary" data-close>Cancel</button><button class="btn danger" data-confirm-action="${action}" data-id="${esc(id)}" data-kind="${esc(kind)}">Confirm</button></div>`, "Confirmation");
}

function openOnboarding(reset = false) {
  if (reset || !onboardingDraft) onboardingDraft = { name: state.user.name || "", email: state.user.email || "", focusAreas: [...(state.onboarding?.focusAreas || [])], targetAppIds: [...(state.onboarding?.targetAppIds || [])], timeBackMinutes: state.onboarding?.timeBackMinutes || 30, moments: [...(state.onboarding?.moments || [])], pace: state.onboarding?.pace || "gentle", tone: state.onboarding?.tone || "encouraging" };
  if (reset) onboardingStep = 1;
  const steps = [
    `<div class="onboard-hero"><span class="onboard-kanji">改善</span><h1>Welcome to Kaizen</h1><span id="accountStatus" class="account-status"><i></i> Checking account storage…</span></div>
      <form id="accountForm">
        <div class="field"><label for="onboardName">Name (for new accounts)</label><input id="onboardName" autocomplete="name" value="${esc(onboardingDraft.name)}" placeholder="Your first name"></div>
        <div class="field"><label for="onboardEmail">Email</label><input id="onboardEmail" type="email" autocomplete="username" maxlength="254" value="${esc(onboardingDraft.email)}" required placeholder="you@example.com"></div>
        <div class="field"><label for="onboardPassword">Password</label><input id="onboardPassword" type="password" autocomplete="current-password" minlength="12" maxlength="256" required></div>
        <p id="accountMessage" class="account-message" aria-live="polite"></p>
        <button class="btn primary block" type="submit" value="login">Sign in</button>
        <button class="btn secondary block" type="submit" value="signup">Create account</button>
      </form>`,
    `${pandaMessage("What would feel better?", "Choose all that matter. There is no ideal answer.")}<div class="survey-grid">${[["focus","Focus without distraction","深"],["sleep","Rest and sleep","眠"],["connection","Meaningful connection","結"],["presence","Be more present","今"],["mood","Handle stress or boredom","心"],["time","Use time intentionally","時"]].map(([value,label,mark])=>`<button type="button" class="survey-choice ${onboardingDraft.focusAreas.includes(value)?"selected":""}" data-survey="focusAreas" data-value="${value}"><b>${mark}</b><span>${label}</span></button>`).join("")}</div>`,
    `<div class="onboard-hero compact"><span class="onboard-kanji">選</span><h1>Where do you want time back?</h1><p>Search for any app or website, or type a name to add it. Select every one you want to use more intentionally.</p></div><div class="field"><label>Find or add an app or website</label><input id="surveyAppSearch" type="search" placeholder="Search apps, websites, or type a name…" autocomplete="off"></div><div class="survey-add-row"><button type="button" class="btn secondary" data-action="add-survey-app">＋ Add <span id="surveyTypedName">an app</span></button><small>Any app or website name works.</small></div><div class="app-pick-grid">${state.apps.map((app)=>`<button type="button" class="app-pick ${onboardingDraft.targetAppIds.includes(app.id)?"selected":""}" data-survey="targetAppIds" data-value="${app.id}" data-survey-app-name="${esc(app.name.toLowerCase())}">${appIcon(app)}<span>${esc(app.name)}</span><i>${onboardingDraft.targetAppIds.includes(app.id)?"✓":"＋"}</i></button>`).join("")}</div><div class="field survey-time"><label>How much time would you like back each day?</label><div class="choice-grid">${[15,30,60,90].map((minutes)=>`<button type="button" class="choice ${onboardingDraft.timeBackMinutes===minutes?"selected":""}" data-survey="timeBackMinutes" data-value="${minutes}">${fmt(minutes)}</button>`).join("")}</div></div>`,
    `<div class="onboard-hero compact"><span class="onboard-kanji">間</span><h1>When is it hardest to choose?</h1><p>Select the moments when screen time most often drifts from your intention.</p></div><div class="survey-list">${[["morning","First thing in the morning"],["focus","While studying or working"],["breaks","During short breaks"],["social","When I feel disconnected"],["stress","When stressed or bored"],["night","Late at night"]].map(([value,label])=>`<button type="button" class="survey-row ${onboardingDraft.moments.includes(value)?"selected":""}" data-survey="moments" data-value="${value}"><span>${label}</span><i>${onboardingDraft.moments.includes(value)?"✓":"＋"}</i></button>`).join("")}</div>`,
    `<div class="onboard-hero compact"><span class="onboard-kanji">歩</span><h1>Choose your pace.</h1><p>Daily practices should fit your life, not take it over.</p></div><div class="survey-list">${[["tiny","Tiny","One action under 2 minutes"],["gentle","Gentle","A small adjustment today"],["focused","Focused","A more deliberate challenge"]].map(([value,label,detail])=>`<button type="button" class="survey-row ${onboardingDraft.pace===value?"selected":""}" data-survey="pace" data-value="${value}"><span><strong>${label}</strong><small>${detail}</small></span><i>${onboardingDraft.pace===value?"●":"○"}</i></button>`).join("")}</div>`,
    `<div class="onboard-hero"><span class="onboard-kanji">始</span><h1>Your practice is ready.</h1><p>Each day Kaizen will offer one different, optional action based on your focus, chosen apps, and desired time back.</p></div><div class="onboard-summary"><span>${onboardingDraft.focusAreas.length || 1} focus areas</span><span>${onboardingDraft.targetAppIds.length} selected apps</span><span>${fmt(onboardingDraft.timeBackMinutes)} back each day</span><span>${esc(onboardingDraft.pace)} pace</span></div>`
  ];
  const progress = Array.from({length:steps.length},(_,i)=>`<i class="${i<=onboardingStep?"active":""}"></i>`).join("");
  $("#modalRoot").innerHTML = `<div class="onboarding" role="dialog" aria-modal="true" aria-label="Set up Kaizen"><section class="onboarding-sheet"><div class="onboard-progress">${progress}</div><div class="onboard-body">${steps[onboardingStep]}</div>${onboardingStep ? `<div class="onboard-actions">${onboardingStep > 1 ? '<button class="btn secondary" data-action="onboard-back">Back</button>' : "<span></span>"}<button class="btn primary" data-action="onboard-next">${onboardingStep === steps.length - 1 ? "Begin with Kaizen" : "Continue"}</button></div>` : ""}</section></div>`;
  if (onboardingStep === 0) checkAccountServer();
}

function saveGoalStatus(status) {
  const goal = todaysGoal();
  state.dailyGoals = state.dailyGoals || [];
  const existing = state.dailyGoals.find((item) => item.date === iso());
  if (existing) existing.status = status; else state.dailyGoals.push({ date: iso(), area: goal.area, appId: goal.app?.id || "", text: goal.text, status, feeling: "" });
  save(status === "tried" ? "Small practice recorded" : "No pressure—try again tomorrow"); render();
}

function addSurveyApp() {
  const input = $("#surveyAppSearch"); const name = input?.value.trim();
  if (!name) { input?.focus(); toast("Type an app or website name first"); return; }
  let app = state.apps.find((item) => item.name.toLowerCase() === name.toLowerCase());
  if (!app) {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "app";
    app = { id: `${slug}-${Math.random().toString(36).slice(2,6)}`, name, category: "Other", icon: name.slice(0,1).toUpperCase(), color: COLORS[state.apps.length % COLORS.length], purpose: "", concern: "", tags: [], limit: 0 };
    state.apps.push(app);
  }
  if (!onboardingDraft.targetAppIds.includes(app.id)) onboardingDraft.targetAppIds.push(app.id);
  openOnboarding();
  toast(`${app.name} added to your selection`);
}

function lockAccount(message = "") {
  clearTimeout(syncTimer);
  signedInEmail = "";
  localStorage.removeItem(AUTH_KEY);
  state = emptyState();
  onboardingDraft = null;
  onboardingStep = 0;
  lastSynced = "";
  closeModal();
  openOnboarding();
  render();
  if (message) accountMessage(message);
}

async function authenticate(form, signup) {
  const email = $("#onboardEmail").value.trim().toLowerCase();
  const name = $("#onboardName").value.trim();
  const passwordInput = $("#onboardPassword");
  const pendingEmail = localStorage.getItem(PENDING_KEY);
  if (pendingEmail && pendingEmail !== email) {
    accountMessage("Sign in to the account with unsynced changes first.");
    return;
  }
  if (signup && !name) {
    $("#onboardName").focus();
    accountMessage("Enter your name to create an account.");
    return;
  }
  const buttons = $$('button[type="submit"]', form);
  buttons.forEach((button) => { button.disabled = true; });
  try {
    const response = await fetch(signup ? "/api/signup" : "/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: passwordInput.value })
    });
    const payload = await response.json();
    if (!response.ok) {
      accountMessage(payload.error?.message || "Account sign-in is unavailable.");
      return;
    }
    let pendingSnapshot;
    if (pendingEmail === email) {
      try {
        const snapshot = JSON.parse(localStorage.getItem(STORAGE_KEY));
        if (snapshot?.user?.email === email) pendingSnapshot = migrateLegacy(snapshot);
      } catch (error) {
        console.info("Could not recover pending changes.", error);
      }
      if (!pendingSnapshot) localStorage.removeItem(PENDING_KEY);
    }
    signedInEmail = payload.email;
    localStorage.setItem(AUTH_KEY, signedInEmail);
    passwordInput.value = "";
    onboardingDraft = null;
    if (pendingSnapshot) {
      state = pendingSnapshot;
      scheduleSync();
    } else if (payload.state) {
      acceptSavedProfile(payload.state);
    } else {
      state = emptyState();
      state.user = { name: name || email.split("@")[0], email: signedInEmail, weekStartsOn: 1 };
      save();
    }
    closeModal();
    if (!state.onboarding.completed) {
      onboardingStep = 1;
      openOnboarding();
    }
    render();
  } catch {
    accountMessage("Connect to the Kaizen server and try again.");
  } finally {
    buttons.forEach((button) => { button.disabled = false; });
  }
}

async function signOut(button) {
  button.disabled = true;
  clearTimeout(syncTimer);
  while (hasPendingSave()) {
    if (!await syncBackend()) {
      button.disabled = false;
      if (signedInEmail) toast("Reconnect to save your changes before signing out.");
      return;
    }
  }
  try {
    const response = await fetch("/api/logout", { method: "POST" });
    if (!response.ok) throw new Error("Sign-out failed.");
    lockAccount();
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    button.disabled = false;
    toast("Reconnect to sign out.");
  }
}

document.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.survey) {
    const key = button.dataset.survey; const value = button.dataset.value;
    if (Array.isArray(onboardingDraft[key])) onboardingDraft[key] = onboardingDraft[key].includes(value) ? onboardingDraft[key].filter((item) => item !== value) : [...onboardingDraft[key], value]; else onboardingDraft[key] = key === "timeBackMinutes" ? Number(value) : value;
    if (Array.isArray(onboardingDraft[key])) { button.classList.toggle("selected", onboardingDraft[key].includes(value)); const mark = button.querySelector("i"); if (mark) mark.textContent = onboardingDraft[key].includes(value) ? "✓" : "＋"; }
    else { $$(`[data-survey="${key}"]`).forEach((item) => { item.classList.toggle("selected", item.dataset.value === value); const mark = item.querySelector("i"); if (mark) mark.textContent = item.dataset.value === value ? "●" : "○"; }); }
    return;
  }
  if (button.dataset.view) { currentView = button.dataset.view; history.replaceState(null, "", `#${currentView}`); closeModal(); render(); $("#app").focus(); return; }
  const action = button.dataset.action;
  if (action === "add-survey-app") { addSurveyApp(); return; }
  if (action === "sign-out") { signOut(button); return; }
  if (action === "onboard-back") { onboardingStep = Math.max(1, onboardingStep - 1); openOnboarding(); return; }
  if (action === "onboard-next") {
    if (onboardingStep === 1 && !onboardingDraft.focusAreas.length) { toast("Choose at least one focus area"); return; }
    if (onboardingStep === 2 && !onboardingDraft.targetAppIds.length) { toast("Choose at least one app to focus on"); return; }
    if (onboardingStep < 5) { onboardingStep += 1; openOnboarding(); return; }
    state.user.name = onboardingDraft.name; state.user.email = onboardingDraft.email; state.onboarding = { completed: true, focusAreas: onboardingDraft.focusAreas, targetAppIds: onboardingDraft.targetAppIds, timeBackMinutes: onboardingDraft.timeBackMinutes, moments: onboardingDraft.moments, pace: onboardingDraft.pace, tone: onboardingDraft.tone }; save("Welcome to your Kaizen practice"); closeModal(); render(); return;
  }
  if (action === "complete-goal") { saveGoalStatus("tried"); return; }
  if (action === "skip-goal") { saveGoalStatus("skipped"); return; }
  if (action === "goal-feedback") { const goal = todaysGoal(); modal(`${modalHead("Today’s small practice")}<p class="sub">${esc(goal.text)}</p><form id="goalFeedbackForm"><div class="field"><label>How did it feel?</label><select id="goalFeeling"><option value="helpful">Helpful</option><option value="neutral">Neutral</option><option value="difficult">Difficult</option><option value="not-tried">I did not try it</option></select></div><div class="field"><label>Optional note</label><textarea id="goalNote" placeholder="One sentence is enough"></textarea></div><div class="modal-actions"><button class="btn primary" type="submit">Save check-in</button></div></form>`, "Daily goal feedback"); return; }
  if (action === "retake-survey") { openOnboarding(true); return; }
  if (button.hasAttribute("data-close")) closeModal();
  if (button.dataset.pickTag) button.classList.toggle("active");
  if (button.dataset.pickPurpose) button.classList.toggle("active");
  if (button.dataset.pickApp) button.classList.toggle("active");
  if (button.dataset.journalKind) {
    journalKind = button.dataset.journalKind;
    $$("[data-journal-kind]").forEach((chip) => {
      const selected = chip.dataset.journalKind === journalKind;
      chip.classList.toggle("active", selected);
      chip.setAttribute("aria-pressed", String(selected));
    });
    updateJournalResults();
    return;
  }
  if (action === "open-checkin" || action === "daily-reflection") openReflection();
  if (action === "skip-prompt") toast("Prompt skipped—come back whenever it is useful.");
  if (action === "plan-session") openSessionForm("plan");
  if (action === "log-session") openSessionForm("log");
  if (action === "finish-session") openFinishSession();
  if (action === "cancel-session") { state.activeSession = null; save("Session canceled"); render(); }
  if (action === "add-app") openAddApp();
  if (action === "app-detail") openAppDetail(button.dataset.id);
  if (action === "reflect-app") openReflection(null, button.dataset.id);
  if (action === "edit-reflection") openReflection(state.reflections.find((item) => item.id === button.dataset.id));
  if (action === "edit-session") openSessionForm("log", state.sessions.find((item) => item.id === button.dataset.id));
  if (action === "delete-record") confirmAction("Delete this entry?", "This removes the selected local record and cannot be undone.", "delete-record", button.dataset.id, button.dataset.kind);
  if (action === "new-experiment") openExperiment();
  if (action === "guided-experiment") openGuidedExperiment(button.dataset.area);
  if (action === "edit-experiment") openExperiment(state.experiments.find((item) => item.id === button.dataset.id));
  if (action === "experiment-checkin") openExperimentCheck(button.dataset.id);
  if (action === "experiment-summary") openExperimentSummary(button.dataset.id);
  if (action === "experiment-decision") { const experiment = state.experiments.find((item) => item.id === button.dataset.id); experiment.status = button.dataset.decision === "keep" ? "kept" : "stopped"; save(`Experiment ${experiment.status}`); closeModal(); render(); }
  if (action === "start-pause") openPauseTimer(button.dataset.id);
  if (action === "export-data") exportData();
  if (action === "remove-sample") confirmAction("Remove all sample records?", "User-entered sessions, reflections, apps, and experiments will remain.", "remove-sample");
  if (action === "clear-all") confirmAction("Clear saved activity?", "Usage, sessions, reflections, experiments, and reviews will be removed. Your profile and app settings are kept.", "clear-all");
  if (button.dataset.confirmAction) executeConfirmed(button.dataset.confirmAction, button.dataset.id, button.dataset.kind);
});

document.addEventListener("input", (event) => {
  if (event.target.id === "surveyAppSearch") {
    const query = event.target.value.trim().toLowerCase();
    $$("[data-survey-app-name]").forEach((row) => row.classList.toggle("hidden", query && !row.dataset.surveyAppName.includes(query)));
    const typed = $("#surveyTypedName"); if (typed) typed.textContent = query ? `“${event.target.value.trim()}”` : "an app";
  }
  if (event.target.id === "appSearch") {
    const query = event.target.value.toLowerCase();
    $$('[data-app-search]').forEach((row) => row.classList.toggle("hidden", !row.dataset.appSearch.includes(query)));
  }
  if (event.target.id === "journalSearch") {
    journalSearch = event.target.value.toLowerCase();
    updateJournalResults();
  }
  if (event.target.id === "newAppName" || event.target.id === "appName") {
    event.target.removeAttribute("aria-invalid");
    $(`#${event.target.id}Error`).textContent = "";
  }
});
document.addEventListener("change", (event) => {
  if (event.target.id === "journalApp") {
    journalApp = event.target.value;
    updateJournalResults();
  }
  if (event.target.id === "sessionWasPlanned") {
    const minutes = $("#sessionPlanned");
    minutes.disabled = event.target.value !== "yes";
    if (minutes.disabled) minutes.value = "0";
  }
});
document.addEventListener("invalid", (event) => {
  if (event.target.id === "newAppName" || event.target.id === "appName") appNameValue(event.target);
}, true);
document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !$(".onboarding") && $("#modalRoot").children.length) closeModal(); });

document.addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.target;
  if (form.id === "accountForm") { authenticate(form, event.submitter?.value === "signup"); return; }
  if (form.id === "sessionForm") saveSessionForm(form);
  if (form.id === "finishSessionForm") finishSessionForm();
  if (form.id === "reflectionForm") saveReflectionForm(form);
  if (form.id === "appForm") saveAppForm(form);
  if (form.id === "addAppForm") saveNewApp();
  if (form.id === "experimentForm") saveExperimentForm(form);
  if (form.id === "experimentCheckForm") saveExperimentCheck(form);
  if (form.id === "weeklyReviewForm") saveWeeklyReview();
  if (form.id === "guidedExperimentForm") saveGuidedExperiment(form);
  if (form.id === "goalFeedbackForm") { const record = todaysGoal().record; record.feeling = $("#goalFeeling").value; record.note = $("#goalNote").value.trim(); if (record.feeling === "not-tried") record.status = "skipped"; save("Daily check-in saved"); closeModal(); render(); }
});

function selectedTags(selector) { return $$(`${selector}.active`).map((button) => button.dataset.pickTag || button.dataset.pickPurpose || button.dataset.pickApp); }
function saveSessionForm(form) {
  const mode = form.dataset.mode;
  if (mode === "plan") {
    state.activeSession = { id: uid("active"), appId: $("#sessionApp").value, reason: $("#sessionReason").value.trim(), plannedMinutes: Number($("#sessionPlanned").value) || 0, startedAt: new Date().toISOString() };
    save("Intentional session started"); closeModal(); render(); return;
  }
  const existing = state.sessions.find((item) => item.id === form.dataset.id);
  const planned = $("#sessionWasPlanned").value === "yes";
  const session = { id: existing?.id || uid("session"), appId: $("#sessionApp").value, date: existing?.date || iso(), reason: $("#sessionReason").value.trim(), plannedMinutes: planned ? Number($("#sessionPlanned").value) || 0 : 0, actualMinutes: Number($("#sessionActual").value) || 1, planned, metNeed: $("#sessionMetNeed").value, tags: selectedTags("[data-pick-tag]"), note: $("#sessionNote").value.trim(), source: existing?.source || "user-entered" };
  if (existing) {
    Object.assign(existing, session);
    const usageRecord = state.usage.find((item) => item.sessionId === session.id);
    if (usageRecord) Object.assign(usageRecord, { appId: session.appId, date: session.date, minutes: session.actualMinutes, intentional: session.planned ? "intentional" : "automatic" });
  } else {
    state.sessions.push(session);
    state.usage.push({ id: uid("usage"), appId: session.appId, date: session.date, minutes: session.actualMinutes, source: "user-entered", intentional: session.planned ? "intentional" : "automatic", sessionId: session.id });
  }
  save(existing ? "Session updated" : "Session saved"); closeModal(); render(); if (!existing) maybeShowLimit(session.appId);
}
function finishSessionForm() {
  const active = state.activeSession;
  const session = { id: uid("session"), appId: active.appId, date: iso(), reason: active.reason, plannedMinutes: active.plannedMinutes, actualMinutes: Number($("#finishActual").value) || 1, planned: true, metNeed: $("#finishMetNeed").value, tags: selectedTags("[data-pick-tag]"), note: $("#finishNote").value.trim(), source: "user-entered" };
  state.sessions.push(session); state.usage.push({ id: uid("usage"), appId: session.appId, date: session.date, minutes: session.actualMinutes, source: "user-entered", intentional: "intentional", sessionId: session.id }); state.activeSession = null; save("Session saved"); closeModal(); render(); maybeShowLimit(session.appId);
}
function saveReflectionForm(form) {
  const existing = state.reflections.find((item) => item.id === form.dataset.id);
  const reflection = { ...existing, id: existing?.id || uid("reflection"), type: existing?.type || "daily", date: existing?.date || iso(), appId: $("#reflectionApp").value, unexpected: $("#reflectionUnexpected").value.trim(), lookingFor: $("#reflectionLooking").value.trim(), metNeed: $("#reflectionMet").value, intentional: $("#reflectionIntentional").value, smallChange: $("#reflectionChange").value.trim(), note: $("#reflectionNote").value.trim(), tags: selectedTags("[data-pick-tag]"), source: existing?.source || "user-entered" };
  if (existing) Object.assign(existing, reflection); else state.reflections.push(reflection);
  save(existing ? "Reflection updated" : "Reflection saved"); closeModal(); currentView = "journal"; render();
}
function appNameValue(input) {
  const name = input.value.trim();
  if (!name) {
    input.setAttribute("aria-invalid", "true");
    $(`#${input.id}Error`).textContent = "Enter an app or website name.";
    input.focus();
  }
  return name;
}
function saveAppForm(form) {
  const name = appNameValue($("#appName"));
  if (!name) return;
  const app = appById(form.dataset.id); app.name = name; app.category = $("#appCategory").value; app.purpose = $("#appPurpose").value.trim(); app.concern = $("#appConcern").value.trim(); app.limit = Number($("#appLimit").value) || 0; app.tags = selectedTags("[data-pick-purpose]"); save("App settings saved"); closeModal(); render();
}
function saveNewApp() {
  const name = appNameValue($("#newAppName"));
  if (!name) return;
  const id = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}-${Math.random().toString(36).slice(2, 5)}`;
  state.apps.push({ id, name, category: $("#newAppCategory").value, icon: [...name][0].toUpperCase(), color: COLORS[state.apps.length % COLORS.length], purpose: $("#newAppPurpose").value.trim(), concern: "", tags: [], limit: Number($("#newAppLimit").value) || 0 }); save("App added"); closeModal(); render();
}
function saveExperimentForm(form) {
  const existing = state.experiments.find((item) => item.id === form.dataset.id);
  const experiment = { id: existing?.id || uid("experiment"), title: $("#experimentTitle").value.trim(), situation: $("#experimentSituation").value.trim(), appIds: selectedTags("[data-pick-app]"), durationDays: Number($("#experimentDuration").value), startDate: existing?.startDate || iso(), status: "active", checks: existing?.checks || [] };
  if (existing) Object.assign(existing, experiment); else { state.experiments.filter((item) => item.status === "active").forEach((item) => { item.status = "stopped"; }); state.experiments.push(experiment); }
  save(existing ? "Experiment adjusted" : "Small experiment started"); closeModal(); render();
}
function saveExperimentCheck(form) {
  const experiment = state.experiments.find((item) => item.id === form.dataset.id); const existing = experiment.checks.find((check) => check.date === iso()); const check = { date: iso(), tried: $("#checkTried").value === "yes", feeling: $("#checkFeeling").value, note: $("#checkNote").value.trim() }; if (existing) Object.assign(existing, check); else experiment.checks.push(check); save("Experiment check-in saved"); closeModal(); render();
}
function saveWeeklyReview() { state.weeklyReviews.push({ id: uid("review"), date: iso(), pattern: $("#weeklyPattern").value.trim(), nextStep: $("#weeklyStep").value.trim() }); save("Weekly reflection saved"); render(); }
function maybeShowLimit(appId) { const app = appById(appId); const used = todayUsage(appId); if (app.limit > 0 && used >= app.limit) setTimeout(() => openGentlePause(appId, used, app.limit), 120); }
function executeConfirmed(action, id, kind) {
  if (action === "delete-record") { if (kind === "session") { state.sessions = state.sessions.filter((item) => item.id !== id); state.usage = state.usage.filter((item) => item.sessionId !== id); } else state.reflections = state.reflections.filter((item) => item.id !== id); save("Entry deleted"); }
  if (action === "remove-sample") {
    for (const collection of ["usage", "sessions", "reflections"]) {
      state[collection] = state[collection].filter((record) => !isSample(record, collection));
    }
    state.meta.sampleData = false;
    save("Sample records removed");
  }
  if (action === "clear-all") {
    for (const collection of ["usage", "sessions", "reflections", "experiments", "dailyReflections", "weeklyReviews", "dailyGoals"]) {
      state[collection] = [];
    }
    state.activeSession = null;
    state.meta.sampleData = false;
    save("Saved activity cleared");
  }
  closeModal(); render();
}
function exportData() {
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), product: "Kaizen", ...state }, null, 2)], { type: "application/json" }); const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = `kaizen-screen-time-${iso()}.json`; link.click(); URL.revokeObjectURL(url); toast("Data export downloaded");
}

render();
hydrate();
window.addEventListener("online", hydrate);
if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("service-worker.js").catch(() => {}));
