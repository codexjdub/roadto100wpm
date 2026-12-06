const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { ROOT, read } = require("./helpers");

test("index.html script and style links all exist and match version.json", () => {
  const version = JSON.parse(read("version.json")).version;
  const html = read("index.html");
  assert.ok(html.includes(`window.APP_VERSION = "${version}";`), "APP_VERSION mismatch");

  const refs = [...html.matchAll(/(?:src|href)="(js\/[\w.-]+\.js|style\.css)\?v=([^"]+)"/g)];
  assert.ok(refs.length >= 10, `expected at least 10 versioned assets, got ${refs.length}`);
  for (const [, file, v] of refs) {
    assert.equal(v, version, `${file} has stale ?v=${v}`);
    assert.ok(fs.existsSync(path.join(ROOT, file)), `missing asset ${file}`);
  }
});

test("AGENTS.md and TODO.md stay in .gitignore", () => {
  const gi = read(".gitignore").split(/\r?\n/);
  assert.ok(gi.includes("AGENTS.md"));
  assert.ok(gi.includes("TODO.md"));
});
