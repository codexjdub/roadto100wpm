const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers");

const ctx = load(["js/words.js", "js/texts.js", "js/stats.js", "js/drills.js"]);
const { RT } = ctx;

test("rolloverWords returns alternating-hand words without immediate repeats", () => {
  const src = RT.sources.rolloverWords();
  const batch = src.initial();
  assert.equal(batch.length, 80);
  for (let i = 1; i < batch.length; i++) assert.notEqual(batch[i], batch[i - 1]);
  // Spot check that average alternation ratio is high.
  let alt = 0;
  let tot = 0;
  for (const w of batch) {
    for (let i = 0; i < w.length - 1; i++) {
      tot++;
      if (RT.stats.isAlternatingPair(w[i], w[i + 1])) alt++;
    }
  }
  assert.ok(alt / tot > 0.65, `expected high hand alternation, got ${(alt / tot).toFixed(2)}`);
});

test("weakPairList supports both bigrams and trigrams with defaults and history", () => {
  const defBg = RT.sources.weakPairList([], "bigrams");
  assert.equal(defBg.fromHistory, false);
  assert.equal(defBg.items.length, 8);

  const defTg = RT.sources.weakPairList([], "trigrams");
  assert.equal(defTg.fromHistory, false);
  assert.equal(defTg.items.length, 8);
});

test("progressiveWords expands beyond WORDS_200 once avg >= 85", () => {
  const set200 = new Set(ctx.WORDS_200);
  const low = RT.sources.progressiveWords(70).initial();
  assert.ok(low.every((w) => set200.has(w)));

  const high = RT.sources.progressiveWords(92).initial();
  const outside = high.filter((w) => !set200.has(w));
  assert.ok(outside.length > 5, "expected broader WORDS_LARGE vocabulary above 85 WPM");
});

test("troubleDrill clears a word after two smooth passes and resets cleanly", () => {
  const drill = RT.sources.troubleDrill(["alpha", "beta"], { gapMs: 200, perCharMs: 150 });
  assert.equal(drill.done(), false);
  assert.equal(drill.status(), "0/2 cleared");

  drill.onWord({ word: "alpha", correct: true, gapMs: 180, perCharMs: 140 });
  assert.equal(drill.remaining().length, 2);
  drill.onWord({ word: "alpha", correct: true, gapMs: 180, perCharMs: 140 });
  assert.equal(drill.remaining().length, 1);
  assert.equal(drill.status(), "1/2 cleared");

  drill.reset();
  assert.equal(drill.remaining().length, 2);
  assert.equal(drill.status(), "0/2 cleared");
});
