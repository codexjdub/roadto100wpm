const test = require("node:test");
const assert = require("node:assert/strict");
const { load, simulate, steadyScript } = require("./helpers");

const ctx = load(["js/stats.js", "js/engine.js"]);
const { RT } = ctx;

test("steady typing produces exact Monkeytype WPM and 100% accuracy", () => {
  // 100 WPM = 500 chars/min = 120ms per key.
  const words = Array.from({ length: 20 }, () => "their");
  const rec = simulate(RT, words, steadyScript(words, 120));
  const res = RT.stats.compute(rec);
  assert.ok(Math.abs(res.wpm - 100) < 1.5, `expected ~100 WPM, got ${res.wpm}`);
  assert.equal(res.acc, 100);
  assert.ok(res.consistency > 90);
});

test("rollover percentage tracks overlapping keystrokes and alternating-hand rollover", () => {
  const words = ["their", "world", "hand", "work", "with"];
  // Alternate roll=1 on even transitions (50%).
  const rec = simulate(RT, words, steadyScript(words, 120, (i) => i % 2 === 0));
  const res = RT.stats.compute(rec);
  assert.ok(res.rollover.total > 15);
  assert.ok(res.rollover.pct >= 45 && res.rollover.pct <= 55, `got ${res.rollover.pct}%`);
  assert.ok(res.rollover.altTotal > 5);
  assert.ok(res.rollover.altPct != null);
});

test("tracks bigrams, trigrams, space boundaries, and per-key stats", () => {
  const words = ["thinking", "working", "making", "looking"];
  const rec = simulate(RT, words, steadyScript(words, 140));
  const res = RT.stats.compute(rec);
  assert.ok(res.bigrams["in"][1] >= 4);
  assert.ok(res.trigrams["ing"][1] >= 4);
  assert.ok(res.boundaries["g_"][1] >= 3);
  assert.ok(res.boundaries["_w"][1] >= 1);
  assert.ok(res.keyStats["i"][1] >= 4);
});

test("whole-word backspace (Option/Ctrl+Backspace) is recorded and closes typo cost", () => {
  const words = ["hello", "world"];
  const script = [
    ["h", 100], ["x", 100], ["z", 100],
    ["WBS", 150],
    ["h", 100], ["e", 100], ["l", 100], ["l", 100], ["o", 100],
    [" ", 100],
    ["w", 100], ["o", 100], ["r", 100], ["l", 100], ["d", 100],
  ];
  const rec = simulate(RT, words, script);
  const res = RT.stats.compute(rec);
  assert.equal(res.typos.n, 1);
  assert.equal(res.typos.fixed, 1);
  assert.ok(res.typos.wholeWordUsed >= 1);
  assert.equal(res.chars.incorrect, 0);
});

test("diagnose places users into Phase 1, 2, or 3 and identifies #1 bottleneck", () => {
  // Phase 1: low accuracy
  const p1 = RT.stats.diagnose([
    { mode: "words", durationMs: 30000, wpm: 50, acc: 91, consistency: 70, rollover: { pct: 18, total: 80 } },
    { mode: "words", durationMs: 30000, wpm: 52, acc: 92, consistency: 72, rollover: { pct: 20, total: 80 } },
  ], null);
  assert.equal(p1.phase.id, 1);
  assert.equal(p1.bottleneck.id, "accuracy");

  // Phase 2: decent accuracy & speed, low rollover
  const p2 = RT.stats.diagnose([
    { mode: "words", durationMs: 30000, wpm: 68, acc: 97.5, consistency: 80, wordsTyped: 34, hesitations: [], rollover: { pct: 22, total: 120 } },
    { mode: "words", durationMs: 30000, wpm: 72, acc: 97.8, consistency: 82, wordsTyped: 36, hesitations: [], rollover: { pct: 25, total: 120 } },
  ], null);
  assert.equal(p2.phase.id, 2);
  assert.equal(p2.bottleneck.id, "rollover");

  // Phase 3: >= 82 WPM, clean accuracy, solid rollover
  const p3 = RT.stats.diagnose([
    { mode: "words", durationMs: 30000, wpm: 88, acc: 98.1, consistency: 85, wordsTyped: 44, hesitations: [], rollover: { pct: 52, total: 160 } },
    { mode: "words", durationMs: 30000, wpm: 90, acc: 97.9, consistency: 86, wordsTyped: 45, hesitations: [], rollover: { pct: 55, total: 160 } },
  ], null);
  assert.equal(p3.phase.id, 3);

  // Manual override
  const overridden = RT.stats.diagnose([], 3);
  assert.equal(overridden.phase.id, 3);
  assert.equal(overridden.isOverridden, true);
});
