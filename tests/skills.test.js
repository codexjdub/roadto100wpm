const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers");

const ctx = load(["js/words.js", "js/texts.js", "js/storage.js", "js/stats.js", "js/drills.js", "js/skills.js"]);
const { LABS } = ctx.RT.skills;

test("defines all 8 research-backed skill labs with valid pass targets", () => {
  assert.equal(LABS.length, 8);
  const ids = [...LABS.map((l) => l.id)];
  assert.deepEqual(ids, ["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8"]);

  const dummyCtx = { sessions: [], avg: 70 };
  for (const lab of LABS) {
    assert.ok(lab.title && lab.why);
    if (lab.checklist) {
      assert.ok(lab.checklist.length >= 4);
    } else {
      const step = lab.steps[0];
      assert.equal(typeof step.check, "function");
      assert.ok(step.goal(dummyCtx).length > 5);
      const made = step.make(dummyCtx);
      assert.ok(made.source && made.source.initial().length > 0);
    }
  }
});

test("rollover skill lab S3 enforces both rollover >= 35% and accuracy >= 96%", () => {
  const s3 = LABS.find((l) => l.id === "S3").steps[0];
  assert.equal(s3.check({ acc: 98, rollover: { pct: 20 } }), false);
  assert.equal(s3.check({ acc: 93, rollover: { pct: 50 } }), false);
  assert.equal(s3.check({ acc: 97, rollover: { pct: 45 } }), true);
});

test("opposite Shift lab S7 rejects zero Shift presses and passes at >= 90%", () => {
  const s7 = LABS.find((l) => l.id === "S7").steps[0];
  assert.equal(s7.check({ acc: 99, shift: { opp: 0, same: 0 } }), false);
  assert.equal(s7.check({ acc: 99, shift: { opp: 7, same: 3 } }), false);
  assert.equal(s7.check({ acc: 98, shift: { opp: 9, same: 1 } }), true);
});
