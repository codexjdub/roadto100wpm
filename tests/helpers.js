// Shared Node test helpers for Road to 100 WPM v2.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");

function sandbox(extra = {}) {
  const data = new Map();
  const ctx = {
    console, setTimeout, clearTimeout, setInterval, clearInterval, performance,
    localStorage: {
      getItem: (k) => (data.has(k) ? data.get(k) : null),
      setItem: (k, v) => { data.set(k, String(v)); },
      removeItem: (k) => { data.delete(k); },
    },
    document: { dispatchEvent() {}, addEventListener() {} },
    CustomEvent: class CustomEvent {
      constructor(type, init) { this.type = type; this.detail = init && init.detail; }
    },
    ...extra,
  };
  ctx.window = ctx;
  const listeners = {};
  ctx.addEventListener = (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); };
  ctx.removeEventListener = (type, fn) => { listeners[type] = (listeners[type] || []).filter((f) => f !== fn); };
  ctx.fire = (type, event) => (listeners[type] || []).forEach((fn) => fn(event));
  return vm.createContext(ctx);
}

function load(files, ctx = sandbox()) {
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx, { filename: f });
  return ctx;
}

const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

/**
 * Scripted typist driving RT.recorder in js/engine.js.
 * script: [key, msSincePreviousKey, extraMeta?][]
 * where key is a character, " ", "BS", or "WBS" (whole-word backspace).
 */
function simulate(RT, words, script, { durationMs } = {}) {
  const R = RT.recorder;
  if (!R) throw new Error("simulate needs js/engine.js loaded");
  const s = R.create(words);
  let t = 0;
  for (const entry of script) {
    const [k, dt, meta] = entry;
    if (durationMs && t + dt > durationMs) break;
    t += dt;
    while (t >= (s.snapshots.length + 1) * 1000) {
      s.snapshots.push(RT.stats.correctChars(words, s.typed, s.wi));
    }
    if (k === "BS") R.backspace(s, t, false);
    else if (k === "WBS") R.backspace(s, t, true);
    else if (k === " ") {
      if (R.space(s, t, meta && meta.roll) && s.wi < words.length - 1) s.wi++;
    } else {
      R.char(s, k, t, meta || null);
    }
  }
  return R.recordOf(s, durationMs || t, false);
}

function steadyScript(words, msPerKey, rollPattern = null) {
  const script = [];
  let idx = 0;
  words.forEach((w, j) => {
    for (const c of w) {
      const meta = rollPattern ? { roll: rollPattern(idx++) ? 1 : 0 } : null;
      script.push([c, msPerKey, meta]);
    }
    if (j < words.length - 1) {
      const meta = rollPattern ? { roll: rollPattern(idx++) ? 1 : 0 } : null;
      script.push([" ", msPerKey, meta]);
    }
  });
  return script;
}

module.exports = { ROOT, sandbox, load, read, simulate, steadyScript };
