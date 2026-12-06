const test = require("node:test");
const assert = require("node:assert/strict");
const { load, sandbox } = require("./helpers");

test("v2 storage saves sessions, baseline, skills, and merges JSON imports without duplicates", () => {
  const ctx = load(["js/storage.js"], sandbox());
  const { store } = ctx.RT;
  assert.equal(store.KEY, "rt100.v2");

  const s1 = { id: "run-1", ts: 1700000000000, wpm: 68, acc: 97.5, consistency: 80, durationMs: 60000, baseline: true };
  store.addSession(s1);
  assert.equal(store.sessions().length, 1);
  assert.equal(store.baseline().wpm, 68);

  store.setSkill("S1", { done: true });
  assert.equal(store.skill("S1").done, true);

  const exported = store.exportJSON();
  // Importing identical export adds 0 duplicates.
  assert.equal(store.importJSON(exported), 0);

  // Import into a fresh instance restores session, baseline, and skills.
  const ctx2 = load(["js/storage.js"], sandbox());
  assert.equal(ctx2.RT.store.importJSON(exported), 1);
  assert.equal(ctx2.RT.store.sessions().length, 1);
  assert.equal(ctx2.RT.store.skill("S1").done, true);
  assert.equal(ctx2.RT.store.baseline().wpm, 68);
});

test("storage syncs across tabs via window storage event", () => {
  const sb = sandbox();
  const ctx = load(["js/storage.js"], sb);
  const external = {
    version: 2,
    sessions: [{ id: "ext-1", ts: 1700000005000, wpm: 92, acc: 98, consistency: 88, durationMs: 30000 }],
    settings: {},
    skills: { S3: { done: true } },
    routine: null,
    routineDays: ["2026-12-06"],
    baseline: null,
  };
  sb.localStorage.setItem("rt100.v2", JSON.stringify(external));
  sb.fire("storage", { key: "rt100.v2" });
  assert.equal(ctx.RT.store.sessions().length, 1);
  assert.equal(ctx.RT.store.sessions()[0].wpm, 92);
  assert.equal(ctx.RT.store.routineDays()[0], "2026-12-06");
});
