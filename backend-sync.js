/* Optional same-origin backend synchronization.
 * The frontend remains usable with localStorage when the API is unavailable.
 */
(() => {
  let lastSynced = "";
  let syncInFlight = false;

  function setBackendStatus(mode) {
    const badge = document.querySelector(".sample");
    if (!badge) return;
    if (mode === "connected") {
      badge.innerHTML = "● &nbsp; SAMPLE DATA · SYNCED";
      badge.title = "Changes are stored in localStorage and the local SQLite backend.";
    } else if (mode === "saving") {
      badge.innerHTML = "● &nbsp; SAMPLE DATA · SAVING";
    } else {
      badge.innerHTML = "● &nbsp; SAMPLE DATA · LOCAL";
      badge.title = "Backend unavailable; changes remain in this browser.";
    }
  }

  async function pushState(force = false) {
    if (syncInFlight) return;
    const encoded = JSON.stringify(state);
    if (!force && encoded === lastSynced) return;
    syncInFlight = true;
    setBackendStatus("saving");
    try {
      const response = await fetch("/api/state", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state }),
      });
      if (!response.ok) throw new Error(`State save failed: ${response.status}`);
      lastSynced = encoded;
      setBackendStatus("connected");
    } catch (error) {
      console.info("Mindful Minutes is using local-only storage.", error);
      setBackendStatus("offline");
    } finally {
      syncInFlight = false;
    }
  }

  async function connectBackend() {
    try {
      const response = await fetch("/api/state", {
        headers: { Accept: "application/json" },
      });
      if (!response.ok) throw new Error(`State load failed: ${response.status}`);
      const payload = await response.json();
      if (payload.state) {
        state = payload.state;
        addProfileSuite(state);
        localStorage.setItem(KEY, JSON.stringify(state));
        lastSynced = JSON.stringify(state);
        render();
        setBackendStatus("connected");
      } else {
        await pushState(true);
      }
    } catch (error) {
      console.info("Backend not detected; localStorage remains active.", error);
      setBackendStatus("offline");
    }
  }

  connectBackend().finally(() => {
    window.setInterval(() => pushState(), 750);
  });

  window.addEventListener("online", () => pushState(true));
})();
