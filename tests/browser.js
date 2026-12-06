// End-to-end browser tests driving Road to 100 WPM v2 (3-tab Guided Path) inside tests/browser.html.
(function () {
  const frame = document.getElementById("frame");
  const resultsEl = document.getElementById("results");
  const summaryEl = document.getElementById("summary");

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFrame = () => sleep(40);

  function assert(cond, msg) {
    if (!cond) throw new Error(msg || "Assertion failed");
  }

  function loadApp(hash = "#/today") {
    return new Promise((resolve, reject) => {
      const done = () => {
        frame.removeEventListener("load", done);
        resolve(frame.contentWindow);
      };
      frame.addEventListener("load", done);
      frame.addEventListener("error", () => reject(new Error("iframe failed to load")), { once: true });
      frame.src = `../index.html?test${hash}`;
    });
  }

  async function go(win, hash) {
    if (win.location.hash === hash) win.RT.app.route();
    else win.location.hash = hash;
    await sleep(60);
    await waitFrame();
  }

  function keyCodeFor(ch) {
    if (ch === " ") return "Space";
    if (/^[a-zA-Z]$/.test(ch)) return `Key${ch.toUpperCase()}`;
    return "";
  }

  // Simulates realistic typing with optional rollover (next keydown fires before previous keyup).
  async function typeText(win, text, { delayMs = 20, rollover = true } = {}) {
    const input = win.document.querySelector(".sr-input");
    assert(input, "Missing .sr-input typing box");
    input.focus();
    let prevCode = null;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const code = keyCodeFor(ch);
      const isUpper = /^[A-Z]$/.test(ch);
      if (isUpper) {
        win.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Shift", code: "ShiftRight", bubbles: true }));
      }
      input.dispatchEvent(new win.KeyboardEvent("keydown", { key: ch, code, bubbles: true, cancelable: true }));
      if (rollover && prevCode && prevCode !== code) {
        win.dispatchEvent(new win.KeyboardEvent("keyup", { key: "", code: prevCode, bubbles: true }));
      } else if (!rollover && code) {
        win.dispatchEvent(new win.KeyboardEvent("keyup", { key: ch, code, bubbles: true }));
      }
      if (isUpper) {
        win.dispatchEvent(new win.KeyboardEvent("keyup", { key: "Shift", code: "ShiftRight", bubbles: true }));
      }
      prevCode = rollover ? code : null;
      await sleep(delayMs);
    }
    if (prevCode) {
      win.dispatchEvent(new win.KeyboardEvent("keyup", { key: "", code: prevCode, bubbles: true }));
    }
  }

  function checkNoBrokenText(win, label) {
    const txt = win.document.body.innerText || "";
    assert(!/\bNaN\b/.test(txt), `Found "NaN" on ${label}`);
    assert(!/\bundefined\b/.test(txt), `Found "undefined" on ${label}`);
    assert(!/\bnull\b/.test(txt), `Found "null" on ${label}`);
  }

  const tests = [
    ["Fresh onboarding loads Today starting speed check with 3 simple nav tabs", async () => {
      localStorage.removeItem("rt100.test");
      const win = await loadApp("#/today");
      await waitFrame();
      const navLinks = [...win.document.querySelectorAll(".nav a")].map((a) => a.textContent.trim());
      assert(navLinks.join(",") === "Today,Practice,Progress", `Expected 3 tabs, got ${navLinks.join(",")}`);
      assert(win.document.querySelector("h1").textContent.includes("starting speed"), "Expected starting speed heading");
      assert(win.document.querySelectorAll(".word").length >= 40, "Expected calibration words rendered");
      checkNoBrokenText(win, "#/today onboarding");
    }],

    ["Practice hub shows plain-English drill cards and all 8 lessons", async () => {
      const win = frame.contentWindow;
      await go(win, "#/practice");
      assert(win.document.querySelectorAll(".drill-card").length === 7, "Expected 7 drill cards");
      assert(win.document.querySelectorAll(".skill-card").length === 8, "Expected 8 lesson cards");
      checkNoBrokenText(win, "#/practice hub");
    }],

    ["Real Sentences run completes with true rollover %, results graph, and zero stage movement", async () => {
      const win = frame.contentWindow;
      win.RT.store.set("textLength", "quote");
      win.RT.store.set("simplified", true);
      await go(win, "#/practice/text");

      const stage = win.document.querySelector(".typing-stage");
      const topBefore = Math.round(stage.getBoundingClientRect().top);
      const words = [...win.document.querySelectorAll(".word")].map((w) => w.textContent);
      assert(words.length >= 4, `Expected quote words, got ${words.length}`);

      await typeText(win, words.join(" "), { delayMs: 18, rollover: true });
      await sleep(80);

      const topAfter = Math.round(stage.getBoundingClientRect().top);
      assert(Math.abs(topAfter - topBefore) <= 2, `Stage shifted vertically (${topBefore} -> ${topAfter})`);

      const sessions = win.RT.store.sessions();
      assert(sessions.length >= 1, "Expected completed prose run saved");
      const last = sessions[sessions.length - 1];
      assert(last.acc === 100, `Expected 100% acc, got ${last.acc}`);
      assert(last.rollover && last.rollover.pct > 50, `Expected rollover > 50%, got ${JSON.stringify(last.rollover)}`);
      assert(win.document.querySelector(".result-card"), "Expected result card rendered");
      checkNoBrokenText(win, "#/practice/text result");

      // Pressing Enter right after finishing should immediately start the next run.
      win.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true }));
      await sleep(60);
      assert(!win.document.querySelector(".result-card"), "Expected Enter to advance to the next run");
    }],

    ["Read-ahead drill masks active word on first keystroke", async () => {
      const win = frame.contentWindow;
      await go(win, "#/practice/readahead");

      const firstWord = win.document.querySelector(".word");
      assert(firstWord && !firstWord.classList.contains("masked"), "Should not be masked before typing");
      await typeText(win, firstWord.textContent[0], { delayMs: 15, rollover: false });
      assert(firstWord.classList.contains("masked"), "Active word should mask on first letter");
    }],

    ["Finger hints strip displays active finger zone and updates on keystroke", async () => {
      const win = frame.contentWindow;
      win.RT.store.set("fingerGuide", "on");
      await go(win, "#/practice/words");

      const guide = win.document.querySelector(".finger-guide");
      assert(guide, "Expected .finger-guide rendered");
      const firstChar = win.document.querySelector(".word").textContent[0];
      await typeText(win, firstChar, { delayMs: 15, rollover: false });
      assert(guide.querySelector(".fg-dot.on"), "Expected active finger dot highlighted");
    }],

    ["Ghost pace guide renders and activates on Speed Test push pace", async () => {
      const win = frame.contentWindow;
      await go(win, "#/practice/words");
      const sel = win.document.getElementById("pace-select");
      assert(sel, "Expected labeled Pace guide select");
      sel.value = "push";
      sel.dispatchEvent(new win.Event("change", { bubbles: true }));
      await waitFrame();

      const caret = win.document.querySelector(".pace-caret");
      assert(caret, "Expected .pace-caret element");
      const firstChar = win.document.querySelector(".word").textContent[0];
      await typeText(win, firstChar, { delayMs: 20, rollover: false });
      await sleep(160);
      assert(parseFloat(caret.style.opacity || "0") > 0, "Expected pace caret visible once started");
    }],

    ["Theme toggle switches data-theme and persists", async () => {
      const win = frame.contentWindow;
      const btn = win.document.getElementById("theme-btn");
      assert(btn, "Missing #theme-btn");
      btn.click();
      const first = win.document.documentElement.dataset.theme;
      assert(first === "dark" || first === "light", "Expected explicit theme set");
      btn.click();
      const second = win.document.documentElement.dataset.theme;
      assert(second !== first, "Expected theme to toggle");
    }],

    ["Today dashboard, Daily Routine, Lessons, Progress QWERTY map, and Plan render cleanly", async () => {
      const win = frame.contentWindow;
      win.RT.store.addSession({
        id: "seed-2", ts: Date.now(), mode: "words", seconds: 60, wpm: 72, raw: 74, acc: 97.5,
        consistency: 82, durationMs: 60000, chars: { correct: 350, incorrect: 2, extra: 0, missed: 0 },
        perSecond: { raw: [70, 74, 72, 76, 72], wpm: [70, 72, 72, 73, 72], err: [0, 0, 0, 0, 0], word: ["a", "b", "c", "d", "e"] },
        dips: [], rollover: { count: 140, total: 300, pct: 47, altCount: 90, altTotal: 160, altPct: 56 },
        bigrams: { th: [1200, 10, 0], ed: [1400, 5, 1] },
        trigrams: { the: [2400, 8, 0] },
        keyStats: { e: [1200, 10, 0], t: [1100, 10, 0], p: [1500, 5, 1] },
        hesitations: ["general"], slowWords: ["between"], medGapMs: 180, medPerCharMs: 140,
        typos: { n: 1, fixed: 1, totalMs: 500, avgMs: 500, wholeWordUsed: 0 },
        shift: { opp: 8, same: 1 }, wordsTyped: 70, label: "Weekly benchmark", check: true,
      });

      for (const route of ["#/today", "#/session", "#/practice", "#/lesson/S3", "#/lesson/S8", "#/progress", "#/plan"]) {
        await go(win, route);
        checkNoBrokenText(win, route);
      }

      // Check S8 checklist toggles and marks lesson passed.
      await go(win, "#/lesson/S8");
      const boxes = [...win.document.querySelectorAll(".checklist input[type=checkbox]")];
      assert(boxes.length >= 4, "Expected S8 checklist items");
      boxes.forEach((b) => { if (!b.checked) b.click(); });
      assert(win.RT.store.skill("S8").done === true, "Expected S8 marked passed after checking all items");

      // Check Progress QWERTY heatmap + activity calendar render cleanly.
      await go(win, "#/progress");
      assert(win.document.querySelectorAll(".kb-key").length === 26, "Expected 26 keys on QWERTY heatmap");
      assert(win.document.querySelector(".cal-card"), "Expected monthly calendar on Progress");
    }],
  ];

  async function run() {
    let passed = 0;
    let failed = 0;
    for (const [name, fn] of tests) {
      const li = document.createElement("li");
      try {
        await fn();
        passed++;
        li.innerHTML = `<span class="pass">PASS</span> — ${name}`;
      } catch (err) {
        failed++;
        li.innerHTML = `<span class="fail">FAIL</span> — ${name}<div class="why"></div>`;
        li.querySelector(".why").textContent = String(err && err.stack ? err.stack : err);
      }
      resultsEl.appendChild(li);
    }
    summaryEl.dataset.status = failed === 0 ? "pass" : "fail";
    summaryEl.textContent = `${passed} passed, ${failed} failed`;
  }

  run();
})();
