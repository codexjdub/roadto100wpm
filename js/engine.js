// Typing engine: zero-jump 3-line stage, true keydown/keyup rollover tracking,
// live ghost pace caret, read-ahead masking, and optional on-screen finger guide.
(function () {
  const RT = (window.RT = window.RT || {});
  const MAX_EXTRA = 10;
  const SHOW_WPM = 120;
  const BUFFER_AHEAD = 18;
  const BUFFER_CHUNK = 28;
  const SHIFTED = /[A-Z~!@#$%^&*()_+{}|:"<>?]/;
  const MOD_CODES = new Set([
    "ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight",
    "AltLeft", "AltRight", "MetaLeft", "MetaRight", "CapsLock",
  ]);

  // Global Shift & held-key trackers (keyup can occur outside the focused box).
  const shiftDown = { ShiftLeft: false, ShiftRight: false };
  const heldCodes = new Set();

  window.addEventListener("keydown", (e) => {
    if (e.code in shiftDown) shiftDown[e.code] = true;
  }, true);
  window.addEventListener("keyup", (e) => {
    if (e.code in shiftDown) shiftDown[e.code] = false;
    heldCodes.delete(e.code);
  }, true);
  window.addEventListener("blur", () => {
    shiftDown.ShiftLeft = shiftDown.ShiftRight = false;
    heldCodes.clear();
  });

  function shiftSide() {
    if (shiftDown.ShiftLeft && !shiftDown.ShiftRight) return "L";
    if (shiftDown.ShiftRight && !shiftDown.ShiftLeft) return "R";
    return null;
  }

  // ------------------------------------------------------------ recorder
  // Pure recording logic, shared directly with Node unit tests.

  function newRecord(words) {
    return {
      words,
      typed: words.map(() => ""),
      wi: 0,
      events: [],
      wordTimes: [],
      typos: [],
      open: null,
      snapshots: [],
    };
  }

  function closeTypo(s, t) {
    s.typos.push({ w: s.open.w, i: s.open.i, t: s.open.t, ms: t - s.open.t });
    s.open = null;
  }

  // Character press. extraMeta: { sh, hand, roll } (optional).
  function recordChar(s, k, t, extraMeta) {
    const j = s.wi;
    const word = s.words[j];
    if (word === undefined) return false;
    const cur = s.typed[j];
    if (cur.length >= word.length + MAX_EXTRA) return false;
    const i = cur.length;
    const expected = word[i];
    const ok = expected === k;
    s.typed[j] = cur + k;
    const ev = { t, k, w: j, i, ok };
    if (expected === undefined) ev.x = 1;
    if (extraMeta) Object.assign(ev, extraMeta);
    s.events.push(ev);
    if (!s.wordTimes[j]) s.wordTimes[j] = { start: t, end: null };
    if (!ok && (!s.open || s.open.w !== j)) s.open = { w: j, i, t };
    else if (
      ok && s.open && s.open.w === j &&
      i + 1 >= Math.min(s.open.i + 1, word.length) &&
      s.typed[j] === word.slice(0, i + 1)
    ) {
      closeTypo(s, t);
    }
    return true;
  }

  // Space after a word. roll: 0 | 1 | undefined.
  function recordSpace(s, t, roll) {
    const j = s.wi;
    const typed = s.typed[j];
    if (!typed) return false;
    const ev = { t, k: " ", w: j, i: typed.length, ok: typed.length >= s.words[j].length, sp: 1 };
    if (roll !== undefined) ev.roll = roll;
    s.events.push(ev);
    if (s.wordTimes[j]) s.wordTimes[j].end = t;
    if (s.open && s.open.w === j) {
      s.typos.push({ w: j, i: s.open.i, t: s.open.t, ms: null });
      s.open = null;
    }
    return true;
  }

  // Backspace (wholeWord = Option/Ctrl + Backspace). Returns modified word index or -1.
  function recordBackspace(s, t, wholeWord) {
    let j = s.wi;
    if (!s.typed[j]) {
      if (j === 0 || s.typed[j - 1] === s.words[j - 1]) return -1;
      s.wi = --j;
      const last = s.typos[s.typos.length - 1];
      if (last && last.w === j && last.ms == null && (!s.open || s.open.w !== j + 1)) {
        s.typos.pop();
        s.open = { w: j, i: last.i, t: last.t };
      } else if (s.open && s.open.w === j + 1) {
        s.open = null;
      }
      s.events.push({ t, k: "Backspace", w: j, bs: wholeWord ? 2 : 1 });
      if (!wholeWord) return j;
    }
    s.typed[j] = wholeWord ? "" : s.typed[j].slice(0, -1);
    s.events.push({ t, k: "Backspace", w: j, bs: wholeWord ? 2 : 1 });
    if (s.open && s.open.w === j && s.open.i >= s.words[j].length && s.typed[j] === s.words[j]) {
      closeTypo(s, t);
    }
    return j;
  }

  function recordOf(s, durationMs, endedOnSpace) {
    return {
      words: s.words,
      typed: s.typed,
      wi: s.wi,
      events: s.events.filter((e) => e.t <= durationMs),
      wordTimes: s.wordTimes,
      typos: s.typos.concat(s.open ? [{ w: s.open.w, i: s.open.i, t: s.open.t, ms: null }] : []),
      snapshots: s.snapshots,
      durationMs,
      endedOnSpace: !!endedOnSpace,
    };
  }

  RT.recorder = { create: newRecord, char: recordChar, space: recordSpace, backspace: recordBackspace, recordOf };

  // ------------------------------------------------------------- finger guide

  const FINGER_ZONES = [
    { id: "LP", short: "L5", side: "L" },
    { id: "LR", short: "L4", side: "L" },
    { id: "LM", short: "L3", side: "L" },
    { id: "LI", short: "L2", side: "L" },
    { id: "TH", short: "Space", side: "T" },
    { id: "RI", short: "R2", side: "R" },
    { id: "RM", short: "R3", side: "R" },
    { id: "RR", short: "R4", side: "R" },
    { id: "RP", short: "R5", side: "R" },
  ];

  function createFingerGuide(h) {
    const pills = new Map();
    const row = h("div", { class: "fg-dots", "aria-hidden": "true" },
      FINGER_ZONES.map((z) => {
        const el = h("span", { class: "fg-dot" + (z.id === "TH" ? " thumb" : ""), "data-zone": z.id }, z.short);
        pills.set(z.id, el);
        return el;
      }));
    const text = h("span", { class: "fg-label" }, "Eyes up — fingers on F & J");
    const root = h("div", { class: "finger-guide" }, row, text);
    return {
      el: root,
      update(ch) {
        for (const el of pills.values()) el.classList.remove("on");
        if (!ch) { text.textContent = "Keep hands steady on home row"; return; }
        const zone = RT.stats.fingerOfChar(ch);
        if (zone && pills.has(zone)) pills.get(zone).classList.add("on");
        const needsShift = SHIFTED.test(ch);
        const hand = RT.stats.handOfChar(ch);
        const shiftHint = needsShift && hand ? ` + ${hand === "L" ? "Right" : "Left"} Shift` : "";
        const display = ch === " " ? "Space" : ch;
        const fingerName = zone ? RT.stats.FINGER_LABEL[zone] : "Standard key";
        text.textContent = `Next "${display}" \u00b7 ${fingerName}${shiftHint}`;
      },
    };
  }

  // ------------------------------------------------------------- mount test

  /**
   * opts:
   *   source        { initial(): string[], more?(n): string[], onWord?(info), done?(): bool, status?(): string, reset?() }
   *   seconds       timed limit (0 = finish full text)
   *   maxSeconds    hard ceiling for open-ended drills
   *   hideActive    mask current word once typing begins (read-ahead mode)
   *   paceWpm       optional target WPM for the live ghost pace caret
   *   fingerGuide   boolean: show subtle on-screen finger-zone strip
   *   onStart(), onFinish(result, record), onProgress(progress)
   */
  function mount(host, opts) {
    const h = RT.ui.h;
    let s = null;
    let startTs = null;
    let finished = false;
    let timerId = null;
    let rafId = null;
    let idleStart = null;
    let idleMs = 0;
    let lastKeyTs = 0;
    let wordEls = [];
    let scrollY = 0;
    let liveRollCount = 0;
    let liveRollTotal = 0;
    let lastPressChar = null;
    let lastPressTs = 0;
    let lastGoodCount = 0;
    let lastTotalPresses = 0;

    // Layout: fixed-height HUD + recessed typing box + optional finger guide.
    const hudTime = h("span", { class: "hud-val accent" }, opts.seconds ? `${opts.seconds}s` : "0s");
    const hudWpm = h("span", { class: "hud-val" }, "\u2014");
    const hudAcc = h("span", { class: "hud-val" }, "\u2014");
    const hudRoll = h("span", { class: "hud-val" }, "\u2014");
    const hudStatus = h("span", { class: "hud-status" }, "");
    const hudPace = opts.paceWpm
      ? h("span", { class: "hud-pace" }, `Pace caret ${Math.round(opts.paceWpm)} WPM`)
      : null;

    const hud = h("div", { class: "stage-hud" },
      h("div", { class: "hud-metrics" },
        h("div", { class: "hud-item" }, h("span", { class: "hud-k" }, opts.seconds ? "Left" : "Time"), hudTime),
        h("div", { class: "hud-item" }, h("span", { class: "hud-k" }, "WPM"), hudWpm),
        h("div", { class: "hud-item" }, h("span", { class: "hud-k" }, "Acc"), hudAcc),
        h("div", { class: "hud-item" }, h("span", { class: "hud-k" }, "Rollover"), hudRoll),
      ),
      h("div", { class: "hud-right" }, hudPace, hudStatus),
    );

    const wordsEl = h("div", { class: "words" });
    const caretEl = h("div", { class: "caret", "aria-hidden": "true" });
    const paceEl = opts.paceWpm ? h("div", { class: "pace-caret", "aria-hidden": "true" }) : null;
    const viewport = h("div", { class: "words-viewport" }, wordsEl, caretEl, paceEl);
    const input = h("input", {
      class: "sr-input",
      type: "text",
      autocomplete: "off",
      autocapitalize: "off",
      autocorrect: "off",
      spellcheck: "false",
      "aria-label": "Typing input",
    });
    const prompt = h("div", { class: "stage-prompt" }, "Start typing — timer begins on your first key");
    const stage = h("div", { class: "typing-stage" + (opts.hideActive ? " hide-active" : "") }, viewport, input, prompt);
    const guide = opts.fingerGuide ? createFingerGuide(h) : null;

    host.innerHTML = "";
    host.append(hud, stage);
    if (guide) host.append(guide.el);

    // Focus helpers.
    const focusInput = () => {
      if (!finished) input.focus({ preventScroll: true });
    };
    stage.addEventListener("mousedown", (e) => {
      e.preventDefault();
      focusInput();
    });
    input.addEventListener("focus", () => stage.classList.add("focused"));
    input.addEventListener("blur", () => stage.classList.remove("focused"));

    function makeWordEl(word) {
      const el = document.createElement("span");
      el.className = "word";
      for (const ch of word) {
        const sp = document.createElement("span");
        sp.className = "ch";
        sp.textContent = ch;
        el.appendChild(sp);
      }
      return el;
    }

    function appendWords(list) {
      const frag = document.createDocumentFragment();
      for (const w of list) {
        s.words.push(w);
        s.typed.push("");
        const el = makeWordEl(w);
        wordEls.push(el);
        frag.appendChild(el);
      }
      wordsEl.appendChild(frag);
    }

    function renderWord(j) {
      const el = wordEls[j];
      const w = s.words[j];
      const t = s.typed[j] || "";
      if (!el) return;
      el.classList.toggle("active", j === s.wi);
      el.classList.toggle("masked", Boolean(opts.hideActive && j === s.wi && t.length > 0));
      el.classList.toggle("wrong-word", j < s.wi && t !== w);
      el.classList.toggle("done-word", j < s.wi && t === w);

      // Update base letters.
      const children = el.children;
      for (let i = 0; i < w.length; i++) {
        const sp = children[i];
        if (i < t.length) {
          sp.className = t[i] === w[i] ? "ch ok" : "ch bad";
        } else {
          sp.className = "ch";
        }
      }
      // Remove stale extra letters.
      while (el.children.length > w.length) el.removeChild(el.lastChild);
      // Append current extra letters.
      for (let i = w.length; i < t.length; i++) {
        const sp = document.createElement("span");
        sp.className = "ch extra";
        sp.textContent = t[i];
        el.appendChild(sp);
      }
    }

    function positionCaret() {
      const el = wordEls[s.wi];
      if (!el) return;
      const t = s.typed[s.wi] || "";
      const idx = t.length;
      const target = idx < el.children.length ? el.children[idx] : null;

      // Scroll words smoothly so active word stays on line 1 or 2 of the 3-line viewport.
      const lineTop = el.offsetTop;
      const lineHeight = el.offsetHeight || 40;
      if (lineTop - scrollY > lineHeight * 1.45) {
        scrollY = Math.max(0, lineTop - lineHeight);
        wordsEl.style.transform = `translateY(${-scrollY}px)`;
      } else if (lineTop < scrollY) {
        scrollY = Math.max(0, lineTop);
        wordsEl.style.transform = `translateY(${-scrollY}px)`;
      }

      let x;
      let y;
      let hPx;
      if (target) {
        x = el.offsetLeft + target.offsetLeft;
        y = el.offsetTop + target.offsetTop - scrollY;
        hPx = target.offsetHeight || lineHeight * 0.78;
      } else {
        const lastCh = el.lastElementChild;
        x = el.offsetLeft + (lastCh ? lastCh.offsetLeft + lastCh.offsetWidth : 0);
        y = el.offsetTop + (lastCh ? lastCh.offsetTop : 0) - scrollY;
        hPx = (lastCh && lastCh.offsetHeight) || lineHeight * 0.78;
      }
      caretEl.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
      caretEl.style.height = `${Math.round(hPx)}px`;
    }

    function positionPaceCaret(elapsedMs) {
      if (!paceEl || !opts.paceWpm) return;
      const charsSoFar = (opts.paceWpm * 5 * elapsedMs) / 60000;
      let rem = Math.floor(charsSoFar);
      let wi = 0;
      while (wi < s.words.length - 1 && rem > s.words[wi].length) {
        rem -= s.words[wi].length + 1;
        wi++;
      }
      const el = wordEls[wi];
      if (!el) { paceEl.style.opacity = "0"; return; }
      const ci = Math.min(rem, el.children.length);
      const target = ci < el.children.length ? el.children[ci] : null;
      const y = (el.offsetTop + (target ? target.offsetTop : 0)) - scrollY;
      if (y < -10 || y > viewport.clientHeight + 10) {
        paceEl.style.opacity = "0";
        return;
      }
      const x = target
        ? el.offsetLeft + target.offsetLeft
        : el.offsetLeft + (el.lastElementChild ? el.lastElementChild.offsetLeft + el.lastElementChild.offsetWidth : 0);
      const hPx = (target && target.offsetHeight) || el.offsetHeight * 0.78 || 28;
      paceEl.style.opacity = "0.55";
      paceEl.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
      paceEl.style.height = `${Math.round(hPx)}px`;
    }

    function nextExpectedChar() {
      const w = s.words[s.wi];
      if (!w) return null;
      const t = s.typed[s.wi] || "";
      if (t.length < w.length) return w[t.length];
      return " ";
    }

    function updateHud(nowMs) {
      if (!startTs) {
        hudTime.textContent = opts.seconds ? `${opts.seconds}s` : "0s";
        hudWpm.textContent = "\u2014";
        hudAcc.textContent = "\u2014";
        hudRoll.textContent = "\u2014";
        hudStatus.textContent = opts.source.status ? opts.source.status() : "";
        return;
      }
      const elapsed = Math.max(1, nowMs - startTs);
      if (opts.seconds) {
        const left = Math.max(0, Math.ceil((opts.seconds * 1000 - elapsed) / 1000));
        hudTime.textContent = `${left}s`;
      } else {
        hudTime.textContent = `${Math.floor(elapsed / 1000)}s`;
      }
      const charsOk = RT.stats.correctChars(s.words, s.typed, s.wi);
      hudWpm.textContent = elapsed >= 600 ? String(Math.round(RT.stats.wpmOf(charsOk, elapsed))) : "\u2014";
      hudAcc.textContent = lastTotalPresses > 0 ? `${Math.round((lastGoodCount / lastTotalPresses) * 100)}%` : "\u2014";
      hudRoll.textContent = liveRollTotal >= 5 ? `${Math.round((liveRollCount / liveRollTotal) * 100)}%` : "\u2014";
      hudStatus.textContent = opts.source.status ? opts.source.status() : "";
    }

    function checkBuffer() {
      if (!opts.source.more) return;
      if (s.words.length - s.wi < BUFFER_AHEAD) {
        const more = opts.source.more(BUFFER_CHUNK);
        if (more && more.length) appendWords(more);
      }
    }

    function stopTimers() {
      if (timerId) { clearInterval(timerId); timerId = null; }
      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    }

    function finish(endedOnSpace) {
      if (finished) return;
      finished = true;
      stopTimers();
      input.blur();
      const now = performance.now();
      const durationMs = opts.seconds && startTs
        ? Math.min(opts.seconds * 1000, now - startTs)
        : startTs ? Math.max(1, now - startTs) : 0;
      const rec = recordOf(s, durationMs, endedOnSpace);
      const result = RT.stats.compute(rec);
      result.idleMs = idleMs;
      if (opts.onFinish) opts.onFinish(result, rec);
    }

    function tick() {
      if (finished || !startTs) return;
      const now = performance.now();
      const elapsed = now - startTs;
      while (elapsed >= (s.snapshots.length + 1) * 1000) {
        s.snapshots.push(RT.stats.correctChars(s.words, s.typed, s.wi));
      }
      if (lastKeyTs && now - lastKeyTs > 4000) {
        if (!idleStart) idleStart = lastKeyTs + 4000;
        idleMs = Math.max(idleMs, now - idleStart);
      }
      updateHud(now);
      if (paceEl) positionPaceCaret(elapsed);
      if (opts.seconds && elapsed >= opts.seconds * 1000) {
        finish(false);
        return;
      }
      if (opts.maxSeconds && elapsed >= opts.maxSeconds * 1000) {
        finish(false);
        return;
      }
      if (opts.onProgress) {
        opts.onProgress({
          elapsedMs: elapsed,
          wi: s.wi,
          totalWords: s.words.length,
        });
      }
    }

    function animatePace() {
      if (finished || !startTs) return;
      positionPaceCaret(performance.now() - startTs);
      rafId = requestAnimationFrame(animatePace);
    }

    function startIfNeeded(now) {
      if (startTs) return 0;
      startTs = now;
      lastKeyTs = now;
      stage.classList.add("started");
      prompt.hidden = true;
      timerId = setInterval(tick, 100);
      if (paceEl) {
        positionPaceCaret(0);
        rafId = requestAnimationFrame(animatePace);
      }
      if (opts.onStart) opts.onStart();
      return 0;
    }

    function trackLiveRollover(ch, t, roll) {
      if (lastPressChar !== null && t - lastPressTs < 700) {
        if (ch.toLowerCase() !== lastPressChar.toLowerCase()) {
          liveRollTotal++;
          if (roll) liveRollCount++;
        }
      }
      lastPressChar = ch;
      lastPressTs = t;
    }

    function onKeyDown(e) {
      if (finished) return;
      if (e.key === "Tab") {
        e.preventDefault();
        if (opts.onTab) opts.onTab();
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        reset();
        return;
      }
      if (MOD_CODES.has(e.code) || e.key === "Dead") return;

      const altGraph = typeof e.getModifierState === "function" && e.getModifierState("AltGraph");
      if ((e.metaKey || e.ctrlKey) && e.key !== "Backspace" && !altGraph) return;

      const now = performance.now();

      if (e.key === "Backspace") {
        e.preventDefault();
        if (!startTs) return;
        const t = now - startTs;
        const wholeWord = Boolean(e.altKey || e.ctrlKey || e.metaKey);
        const prevWi = s.wi;
        const changed = recordBackspace(s, t, wholeWord);
        if (changed >= 0) {
          renderWord(prevWi);
          if (changed !== prevWi) renderWord(changed);
          positionCaret();
          if (guide) guide.update(nextExpectedChar());
          lastKeyTs = now;
          idleStart = null;
          lastPressChar = null;
        }
        return;
      }

      if (e.key === " ") {
        e.preventDefault();
        if (!startTs) return;
        const t = now - startTs;
        const roll = heldCodes.size > 0 && !heldCodes.has(e.code) ? 1 : 0;
        if (e.code) heldCodes.add(e.code);
        if (!recordSpace(s, t, roll)) return;

        lastKeyTs = now;
        idleStart = null;
        lastTotalPresses++;
        const doneIdx = s.wi;
        const w = s.words[doneIdx];
        const typedW = s.typed[doneIdx];
        if (typedW.length >= w.length) lastGoodCount++;
        trackLiveRollover(" ", t, roll);

        // Notify drill callback (e.g., trouble-word mastery).
        if (opts.source.onWord) {
          const wt = s.wordTimes[doneIdx];
          const prevWt = doneIdx > 0 ? s.wordTimes[doneIdx - 1] : null;
          opts.source.onWord({
            word: w,
            typed: typedW,
            correct: typedW === w,
            gapMs: wt && prevWt && prevWt.end != null ? wt.start - prevWt.end : null,
            perCharMs: wt && wt.end != null ? (wt.end - wt.start) / Math.max(1, w.length) : 999,
          });
        }

        if (opts.source.done && opts.source.done()) {
          renderWord(doneIdx);
          finish(true);
          return;
        }

        if (s.wi < s.words.length - 1) {
          s.wi++;
          renderWord(doneIdx);
          renderWord(s.wi);
          checkBuffer();
          positionCaret();
          if (guide) guide.update(nextExpectedChar());
          updateHud(now);
        } else {
          renderWord(doneIdx);
          finish(true);
        }
        return;
      }

      // Printable character (supports standard keys and AltGr international characters).
      if (e.key.length === 1 && (!e.altKey || altGraph)) {
        e.preventDefault();
        const t = startTs ? now - startTs : startIfNeeded(now);
        const roll = heldCodes.size > 0 && !heldCodes.has(e.code) ? 1 : 0;
        if (e.code) heldCodes.add(e.code);

        const meta = { roll };
        if (SHIFTED.test(e.key)) {
          const sh = shiftSide();
          const hand = RT.stats.handOf(e.code);
          if (sh && hand) { meta.sh = sh; meta.hand = hand; }
        }
        const ok = recordChar(s, e.key, t, meta);
        if (!ok) return;

        lastKeyTs = now;
        idleStart = null;
        lastTotalPresses++;
        const lastEv = s.events[s.events.length - 1];
        if (lastEv && lastEv.ok) lastGoodCount++;
        trackLiveRollover(e.key, t, roll);

        renderWord(s.wi);
        positionCaret();
        if (guide) guide.update(nextExpectedChar());
        updateHud(now);

        // Auto-finish on exact last letter of non-timed text (like Monkeytype quotes).
        if (!opts.seconds && !opts.source.more && !opts.source.done &&
            s.wi === s.words.length - 1 && s.typed[s.wi] === s.words[s.wi]) {
          if (s.wordTimes[s.wi]) s.wordTimes[s.wi].end = t;
          finish(false);
        }
      }
    }

    input.addEventListener("keydown", onKeyDown);

    function reset() {
      stopTimers();
      heldCodes.clear();
      if (opts.source.reset) opts.source.reset();
      const initial = opts.source.initial().slice();
      const minWords = opts.seconds ? Math.ceil((SHOW_WPM * opts.seconds) / 60) : 0;
      if (opts.source.more && initial.length < minWords) {
        initial.push(...opts.source.more(minWords - initial.length));
      }
      s = newRecord(initial);
      startTs = null;
      finished = false;
      idleStart = null;
      idleMs = 0;
      lastKeyTs = 0;
      scrollY = 0;
      liveRollCount = 0;
      liveRollTotal = 0;
      lastPressChar = null;
      lastPressTs = 0;
      lastGoodCount = 0;
      lastTotalPresses = 0;

      wordsEl.innerHTML = "";
      wordsEl.style.transform = "translateY(0px)";
      wordEls = [];
      const frag = document.createDocumentFragment();
      for (const w of s.words) {
        const el = makeWordEl(w);
        wordEls.push(el);
        frag.appendChild(el);
      }
      wordsEl.appendChild(frag);
      if (wordEls.length) wordEls[0].classList.add("active");
      stage.classList.remove("started");
      prompt.hidden = false;
      if (paceEl) paceEl.style.opacity = "0";
      if (guide) guide.update(nextExpectedChar());
      updateHud(0);
      requestAnimationFrame(() => positionCaret());
      focusInput();
    }

    const onResize = () => { if (!finished) positionCaret(); };
    window.addEventListener("resize", onResize);

    reset();

    return {
      focus: focusInput,
      reset,
      destroy() {
        stopTimers();
        window.removeEventListener("resize", onResize);
      },
    };
  }

  RT.engine = { mount };
})();
