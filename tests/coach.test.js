const test = require("node:test");
const assert = require("node:assert/strict");
const { load, sandbox } = require("./helpers");

function setup() {
  const sb = sandbox();
  const ctx = load(["js/words.js", "js/texts.js", "js/storage.js", "js/stats.js", "js/drills.js", "js/coach.js"], sb);
  ctx.RT.ui = {
    dayKey(ts) {
      const d = ts instanceof Date ? ts : new Date(ts);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    },
  };
  return ctx.RT;
}

test("stepsForPhase adapts daily session steps across Phases 1, 2, and 3", () => {
  const RT = setup();
  const p1 = [...RT.coach.stepsForPhase(1).map((s) => s.id)];
  const p2 = [...RT.coach.stepsForPhase(2).map((s) => s.id)];
  const p3 = [...RT.coach.stepsForPhase(3).map((s) => s.id)];

  assert.deepEqual(p1, ["weakkeys", "cleanbuild", "prose", "check"]);
  assert.deepEqual(p2, ["rollover", "pushclean", "trouble", "prose", "check"]);
  assert.deepEqual(p3, ["pairs", "pushclean", "trouble", "prose", "check"]);
});

test("fatigue guard stops the session after two clean runs below 90% accuracy", () => {
  const RT = setup();
  const steps = RT.coach.stepsForPhase(2);
  const ctx = { sessions: [], settings: RT.store.settings(), avg: 70, phaseId: 2 };
  const s = { day: "2026-12-06", phaseId: 2, started: true, step: 1, run: 0, cleanMisses: 0, skipped: [], stopped: null, done: false };

  RT.coach.recordRun(s, steps, ctx, "clean", 85);
  assert.equal(s.done, false);
  assert.equal(s.cleanMisses, 1);

  RT.coach.recordRun(s, steps, ctx, "clean", 88);
  assert.equal(s.done, true);
  assert.equal(s.stopped, "tired");
});

test("clean run above 90% resets fatigue miss counter", () => {
  const RT = setup();
  const steps = RT.coach.stepsForPhase(2);
  const ctx = { sessions: [], settings: RT.store.settings(), avg: 70, phaseId: 2 };
  const s = { day: "2026-12-06", phaseId: 2, started: true, step: 1, run: 0, cleanMisses: 1, skipped: [], stopped: null, done: false };

  RT.coach.recordRun(s, steps, ctx, "clean", 97);
  assert.equal(s.cleanMisses, 0);
  assert.equal(s.done, false);
});
