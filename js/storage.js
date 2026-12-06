// Local storage persistence for Road to 100 WPM (fresh v2 schema).
// Everything stays in the browser; test pages (?test) use an isolated key.
(function () {
  const RT = (window.RT = window.RT || {});
  const testing = typeof location !== "undefined" && /[?&]test\b/.test(location.search);
  const KEY = testing ? "rt100.test" : "rt100.v2";
  const DETAIL_LIMIT = 300;

  const DEFAULT_SETTINGS = {
    mode: "words",          // words | text | rollover | pairs | trouble | readahead | custom
    seconds: 30,
    wordList: "200",        // 200 | large
    textLength: "quote",    // quote | paragraph | long
    textTheme: "all",
    simplified: false,
    pairType: "bigrams",    // bigrams | trigrams
    pairAs: "words",        // words | sentences
    customText: "",
    fingerGuide: "auto",    // auto | on | off
    paceCaret: true,        // show ghost pace caret on push / benchmark runs
    phaseOverride: null,    // null (auto) | 1 | 2 | 3
    themeMode: "auto",      // auto | light | dark
    telemetryFilter: "all", // all | words | text | routine
    telemetryRange: "30",   // 7 | 30 | all
  };

  function empty() {
    return {
      version: 2,
      sessions: [],
      settings: Object.assign({}, DEFAULT_SETTINGS),
      skills: {},
      routine: null,
      routineDays: [],
      baseline: null,
    };
  }

  function read() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return empty();
      const d = JSON.parse(raw);
      if (!d || !Array.isArray(d.sessions)) return empty();
      d.version = 2;
      d.settings = Object.assign({}, DEFAULT_SETTINGS, d.settings || {});
      d.skills = d.skills && typeof d.skills === "object" ? d.skills : {};
      d.routine = d.routine || null;
      d.routineDays = Array.isArray(d.routineDays) ? d.routineDays : [];
      d.baseline = d.baseline || null;
      return d;
    } catch (e) {
      return empty();
    }
  }

  let db = read();
  let ok = true;

  window.addEventListener("storage", (e) => {
    if (e.key === KEY || e.key === null) db = read();
  });

  function write() {
    try {
      localStorage.setItem(KEY, JSON.stringify(db));
      ok = true;
    } catch (e) {
      ok = false;
    }
    document.dispatchEvent(new CustomEvent("rt:storage", { detail: { ok } }));
    return ok;
  }

  const num = (x) => typeof x === "number" && Number.isFinite(x);
  const validSession = (s) =>
    s && typeof s.id === "string" && num(s.ts) && num(s.wpm) && num(s.acc) && num(s.consistency) && num(s.durationMs);
  const DAY = /^\d{4}-\d{2}-\d{2}$/;

  function prune() {
    const extra = db.sessions.length - DETAIL_LIMIT;
    for (let i = 0; i < extra; i++) {
      const s = db.sessions[i];
      delete s.bigrams;
      delete s.trigrams;
      delete s.boundaries;
      delete s.keyStats;
      delete s.perSecond;
    }
  }

  RT.store = {
    KEY,
    DEFAULT_SETTINGS,
    get ok() { return ok; },
    sessions() { return db.sessions; },
    settings() { return db.settings; },
    set(key, value) {
      db.settings[key] = value;
      write();
    },
    addSession(session) {
      db.sessions.push(session);
      if (session.baseline && !db.baseline) {
        db.baseline = { ts: session.ts, wpm: session.wpm, acc: session.acc, rolloverPct: session.rollover ? session.rollover.pct : 0 };
      }
      prune();
      write();
    },
    baseline() { return db.baseline; },
    setBaseline(b) {
      db.baseline = b;
      write();
    },
    skill(id) { return db.skills[id] || {}; },
    setSkill(id, data) {
      db.skills[id] = Object.assign({}, db.skills[id], data);
      write();
    },
    routine() { return db.routine; },
    setRoutine(state) {
      db.routine = state;
      if (state && state.done && !db.routineDays.includes(state.day)) {
        db.routineDays.push(state.day);
      }
      write();
    },
    routineDays() { return db.routineDays; },
    exportJSON() {
      return JSON.stringify({ app: "road-to-100-wpm", version: 2, exported: new Date().toISOString(), data: db }, null, 2);
    },
    importJSON(text) {
      const parsed = JSON.parse(text);
      const data = parsed && parsed.data ? parsed.data : parsed;
      if (!data || !Array.isArray(data.sessions)) {
        throw new Error("This file doesn't look like a Road to 100 WPM export.");
      }
      const have = new Set(db.sessions.map((s) => s.id));
      let added = 0;
      for (const s of data.sessions) {
        if (validSession(s) && !have.has(s.id)) {
          db.sessions.push(s);
          have.add(s.id);
          added++;
        }
      }
      db.sessions.sort((a, b) => a.ts - b.ts);
      if (data.skills && typeof data.skills === "object") {
        for (const [id, v] of Object.entries(data.skills)) {
          if (v && typeof v === "object") {
            db.skills[id] = Object.assign({}, db.skills[id], v);
          }
        }
      }
      if (Array.isArray(data.routineDays)) {
        for (const day of data.routineDays) {
          if (typeof day === "string" && DAY.test(day) && !db.routineDays.includes(day)) {
            db.routineDays.push(day);
          }
        }
        db.routineDays.sort();
      }
      if (!db.baseline && data.baseline && typeof data.baseline === "object") {
        db.baseline = data.baseline;
      }
      prune();
      write();
      return added;
    },
    clearAll() {
      db = empty();
      write();
    },
  };
})();
