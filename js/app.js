// App shell: 3-tab Guided Path (Today, Practice, Progress) + distraction-free drill views.
(function () {
  const RT = (window.RT = window.RT || {});

  // --------------------------------------------------------------- helpers

  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v == null || v === false) continue;
        if (k === "class") el.className = v;
        else if (k === "checked" || k === "disabled" || k === "hidden" || k === "selected") el[k] = Boolean(v);
        else if (k === "value") el.value = String(v);
        else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
        else el.setAttribute(k, v === true ? "" : String(v));
      }
    }
    const append = (c) => {
      if (c == null || c === false) return;
      if (Array.isArray(c)) c.forEach(append);
      else if (c instanceof Node) el.appendChild(c);
      else el.appendChild(document.createTextNode(String(c)));
    };
    children.forEach(append);
    return el;
  }

  function dayKey(ts) {
    const d = ts instanceof Date ? ts : new Date(ts);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function fmtShortDate(ts) {
    const d = new Date(ts);
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

  RT.ui = { h, dayKey, fmtShortDate, uid };

  // ----------------------------------------------------------- app control

  let currentEngine = null;
  let activeKeys = null;
  let paceMode = "off"; // off | push | goal

  function setEngine(eng) {
    if (currentEngine) currentEngine.destroy();
    currentEngine = eng;
    activeKeys = null;
  }

  function setActive(handlers) {
    if (currentEngine) { currentEngine.destroy(); currentEngine = null; }
    activeKeys = handlers || null;
  }

  window.addEventListener("keydown", (e) => {
    if (!activeKeys) return;
    const el = document.activeElement;
    const tag = el && el.tagName;
    if (tag === "TEXTAREA" || tag === "SELECT") return;
    if (tag === "INPUT" && !el.classList.contains("sr-input")) return;
    if ((tag === "BUTTON" || tag === "A") && e.key === "Enter") return;
    if (e.key === "Enter" && activeKeys.onEnter) {
      e.preventDefault();
      activeKeys.onEnter();
    } else if (e.key === "Tab" && activeKeys.onTab) {
      e.preventDefault();
      activeKeys.onTab();
    }
  });

  function saveResult(r, meta = {}) {
    const session = Object.assign({
      id: uid(),
      ts: Date.now(),
      wpm: Math.round(r.wpm * 10) / 10,
      raw: Math.round(r.raw * 10) / 10,
      acc: Math.round(r.acc * 10) / 10,
      consistency: Math.round(r.consistency * 10) / 10,
      durationMs: Math.round(r.durationMs),
      chars: r.chars,
      perSecond: r.perSecond,
      dips: r.dips,
      rollover: r.rollover,
      bigrams: r.bigrams,
      trigrams: r.trigrams,
      boundaries: r.boundaries,
      keyStats: r.keyStats,
      hesitations: r.hesitations,
      slowWords: r.slowWords,
      medGapMs: r.medGapMs,
      medPerCharMs: r.medPerCharMs,
      typos: r.typos,
      shift: r.shift,
      wordsTyped: r.wordsTyped,
    }, meta);
    RT.store.addSession(session);
    updateHeaderChip();
    return session;
  }

  function updateHeaderChip() {
    const chip = document.getElementById("phase-chip");
    if (!chip) return;
    const diag = RT.stats.diagnose(RT.store.sessions(), RT.store.settings().phaseOverride);
    if (!diag.runs) {
      chip.hidden = true;
      return;
    }
    chip.hidden = false;
    chip.textContent = `${Math.round(diag.avgWpm)} / 100 WPM`;
  }

  // --------------------------------------------------- post-run diagnostic card

  function dipReason(d) {
    const w = d.word ? ` in "${d.word}"` : "";
    if (d.cause === "typo") return `right after a typo${w}`;
    if (d.cause === "pause") return d.word ? `paused before "${d.word}"` : "hesitation pause";
    return d.word ? `slowed down on "${d.word}"` : "slow stretch";
  }

  function renderResultCard(s, opts = {}) {
    const chart = RT.charts.runChart(s.perSecond, s.dips);

    const kpis = h("div", { class: "res-kpis" },
      h("div", { class: "res-kpi primary" },
        h("span", { class: "res-k" }, "Speed"),
        h("span", { class: "res-v" }, `${Math.round(s.wpm)} WPM`),
        h("span", { class: "res-s" }, `raw ${Math.round(s.raw)} WPM`),
      ),
      h("div", { class: "res-kpi" },
        h("span", { class: "res-k" }, "Accuracy"),
        h("span", { class: "res-v" }, `${s.acc.toFixed(1)}%`),
        h("span", { class: "res-s" }, `${s.chars.correct} right \u00b7 ${s.chars.incorrect + s.chars.extra} wrong`),
      ),
      h("div", { class: "res-kpi" },
        h("span", { class: "res-k" }, "Key overlap"),
        h("span", { class: "res-v" }, s.rollover && s.rollover.pct != null ? `${s.rollover.pct}%` : "\u2014"),
        h("span", { class: "res-s" }, s.rollover && s.rollover.altPct != null ? `alt-hand ${s.rollover.altPct}%` : "fast zone 40-70%"),
      ),
      h("div", { class: "res-kpi" },
        h("span", { class: "res-k" }, "Steadiness"),
        h("span", { class: "res-v" }, `${Math.round(s.consistency)}%`),
        h("span", { class: "res-s" }, `${(s.durationMs / 1000).toFixed(1)}s run`),
      ),
      h("div", { class: "res-kpi" },
        h("span", { class: "res-k" }, "Typo fix time"),
        h("span", { class: "res-v" }, s.typos && s.typos.fixed ? `${(s.typos.avgMs / 1000).toFixed(2)}s` : "0s"),
        h("span", { class: "res-s" }, s.typos && s.typos.n
          ? `${s.typos.n} typo${s.typos.n === 1 ? "" : "s"}${s.typos.wholeWordUsed ? " \u00b7 word-del used" : ""}`
          : "clean run"),
      ),
    );

    const dipsBlock = s.dips && s.dips.length
      ? h("div", { class: "res-section" },
          h("h3", {}, "Where you slowed down"),
          h("ol", { class: "dip-list" }, s.dips.map((d) =>
            h("li", {}, h("strong", {}, `${d.s + 1}s`), ` (${d.value} WPM) \u2014 ${dipReason(d)}`))),
        )
      : h("p", { class: "small muted res-clean-note" }, "Smooth run — no major slowdowns.");

    const runPairs = Object.entries(s.bigrams || {})
      .filter(([, v]) => v[1] >= 1)
      .map(([bg, [ms, c, err]]) => ({ bg, avgMs: Math.round(ms / c), err, score: (ms / c) * (1 + err * 2) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);

    const detailsRow = h("div", { class: "res-details" },
      s.hesitations && s.hesitations.length
        ? h("div", { class: "res-section" },
            h("h3", {}, "Words you paused before"),
            h("div", { class: "pill-row" }, s.hesitations.slice(0, 8).map((w) => h("span", { class: "tag" }, w))),
          )
        : null,
      runPairs.length
        ? h("div", { class: "res-section" },
            h("h3", {}, "Slowest letter pairs this run"),
            h("div", { class: "pill-row" }, runPairs.map((p) =>
              h("span", { class: "tag mono" }, `${p.bg} ${p.avgMs}ms`))),
          )
        : null,
    );

    return h("div", { class: "card result-card" + (opts.compact ? " compact" : "") },
      kpis,
      chart ? h("div", { class: "chart-box" }, chart) : null,
      dipsBlock,
      detailsRow,
    );
  }

  // ------------------------------------------------ Practice catalog (#/practice)

  const DRILLS = [
    {
      id: "words",
      badge: "Speed check",
      title: "Speed Test",
      desc: "Timed 15s, 30s, or 60s word test scored like Monkeytype. Optionally set a quiet speed target in the header.",
      action: "Start speed test",
    },
    {
      id: "text",
      badge: "Real writing",
      title: "Real Sentences",
      desc: "Quotes and paragraphs from classic books and Wikipedia, with real capitals and punctuation.",
      action: "Type real text",
    },
    {
      id: "rollover",
      badge: "Key habit",
      title: "Key Overlap (Rollover)",
      desc: "Alternating-hand words that train your fingers to overlap keystrokes — the #1 trait of 100+ WPM typists.",
      action: "Practice overlap",
    },
    {
      id: "readahead",
      badge: "Eye habit",
      title: "Read-Ahead Drill",
      desc: "Hides each word as soon as you type its first letter, training your eyes to stay one word ahead.",
      action: "Practice read-ahead",
    },
    {
      id: "pairs",
      badge: "Weak spots",
      title: "Fix Your Slowest Pairs",
      desc: "Builds practice around the exact 2-letter and 3-letter combinations where your fingers hesitate or slip.",
      action: "Drill slow pairs",
    },
    {
      id: "trouble",
      badge: "Weak spots",
      title: "Trouble Words",
      desc: "Brings back every word you hesitate on until you type each one smoothly twice in a row.",
      action: "Clear trouble words",
    },
    {
      id: "custom",
      badge: "Bring your own",
      title: "Type Your Own Text",
      desc: "Paste any paragraph, email, or notes to practice typing material you actually write.",
      action: "Paste text",
    },
  ];

  function renderPracticeHub(main) {
    const passedCount = RT.skills.LABS.filter((l) => RT.store.skill(l.id).done).length;
    main.innerHTML = "";

    main.append(
      h("div", { class: "page-head" },
        h("h1", {}, "Practice"),
        h("p", { class: "ink-2" }, "Pick any drill or short technique lesson below. Not sure where to start? ",
          h("a", { href: "#/today" }, "Follow Today's guided routine \u2192")),
      ),

      h("div", { class: "section-head" },
        h("h2", {}, "Choose a drill"),
        h("span", { class: "small muted" }, "Every run updates your weak-spot diagnostics"),
      ),
      h("div", { class: "drill-grid" },
        DRILLS.map((d) => h("a", { class: "drill-card", href: `#/practice/${d.id}` },
          h("span", { class: "eyebrow" }, d.badge),
          h("strong", { class: "drill-title" }, d.title),
          h("p", { class: "drill-desc" }, d.desc),
          h("span", { class: "drill-cta" }, d.action, " \u2192"),
        )),
      ),

      h("div", { class: "section-head", style: "margin-top: 28px;" },
        h("h2", {}, "8 Technique Lessons"),
        h("span", { class: "small muted" }, `${passedCount} of ${RT.skills.LABS.length} passed`),
      ),
      h("div", { class: "skill-grid" },
        RT.skills.LABS.map((lab, idx) => {
          const done = Boolean(RT.store.skill(lab.id).done);
          return h("a", { class: `skill-card${done ? " done" : ""}`, href: `#/lesson/${lab.id}` },
            h("div", { class: "skill-card-top" },
              h("span", { class: "skill-num" }, done ? "\u2713" : String(idx + 1)),
              h("span", { class: "skill-phase" }, `Phase ${lab.phase}`),
            ),
            h("strong", { class: "skill-title" }, lab.title),
            h("p", { class: "skill-sub" }, lab.sub),
            h("span", { class: `skill-status${done ? " done" : ""}` }, done ? "Passed" : "Start lesson \u2192"),
          );
        }),
      ),
    );
    setActive(null);
  }

  // ----------------------------------------- Focused single drill (#/practice/:mode)

  function renderPracticeMode(main, modeId) {
    const drill = DRILLS.find((d) => d.id === modeId);
    if (!drill) { renderPracticeHub(main); return; }

    RT.store.set("mode", modeId);
    const st = RT.store.settings();
    const sessions = RT.store.sessions();
    const avg = RT.stats.recentAverage(sessions) || 60;
    main.innerHTML = "";

    const field = (labelText, control) => h("label", { class: "opt-field" },
      h("span", { class: "opt-lbl" }, labelText),
      control,
    );

    const fingerCheck = h("label", { class: "opt-check" },
      h("input", {
        type: "checkbox",
        checked: st.fingerGuide === "on",
        onchange: (e) => {
          RT.store.set("fingerGuide", e.target.checked ? "on" : "off");
          renderPracticeMode(main, modeId);
        },
      }),
      h("span", {}, "Show finger hints"),
    );

    const controls = h("div", { class: "opt-bar" });
    if (modeId === "words") {
      controls.append(
        field("Length", h("select", {
          class: "select",
          onchange: (e) => { RT.store.set("seconds", Number(e.target.value)); renderPracticeMode(main, modeId); },
        },
          [15, 30, 60].map((sec) => h("option", { value: sec, selected: st.seconds === sec }, `${sec} seconds`)),
        )),
        field("Words", h("select", {
          class: "select",
          onchange: (e) => { RT.store.set("wordList", e.target.value); renderPracticeMode(main, modeId); },
        },
          h("option", { value: "200", selected: st.wordList === "200" }, "Top 200 common"),
          h("option", { value: "large", selected: st.wordList === "large" }, "1,200 everyday words"),
        )),
        field("Speed target", h("select", {
          class: "select",
          id: "pace-select",
          onchange: (e) => { paceMode = e.target.value; renderPracticeMode(main, modeId); },
        },
          h("option", { value: "off", selected: paceMode === "off" }, "Off"),
          h("option", { value: "push", selected: paceMode === "push" }, `Push target (${Math.round(avg + 15)} WPM)`),
          h("option", { value: "goal", selected: paceMode === "goal" }, "100 WPM goal"),
        )),
        fingerCheck,
      );
    } else if (modeId === "text") {
      controls.append(
        field("Passage length", h("select", {
          class: "select",
          onchange: (e) => { RT.store.set("textLength", e.target.value); renderPracticeMode(main, modeId); },
        },
          h("option", { value: "quote", selected: st.textLength === "quote" }, "Short quote"),
          h("option", { value: "paragraph", selected: st.textLength === "paragraph" }, "Paragraph"),
          h("option", { value: "long", selected: st.textLength === "long" }, "Long passage"),
        )),
        field("Topic", h("select", {
          class: "select",
          onchange: (e) => { RT.store.set("textTheme", e.target.value); renderPracticeMode(main, modeId); },
        },
          h("option", { value: "all", selected: st.textTheme === "all" }, "Any topic"),
          RT.sources.themes().map((t) => h("option", { value: t, selected: st.textTheme === t }, t)),
        )),
        h("label", { class: "opt-check" },
          h("input", {
            type: "checkbox",
            checked: st.simplified,
            onchange: (e) => { RT.store.set("simplified", e.target.checked); renderPracticeMode(main, modeId); },
          }),
          h("span", {}, "Lowercase only (no punctuation)"),
        ),
        fingerCheck,
      );
    } else if (modeId === "rollover" || modeId === "readahead") {
      controls.append(
        field("Length", h("select", {
          class: "select",
          onchange: (e) => { RT.store.set("seconds", Number(e.target.value)); renderPracticeMode(main, modeId); },
        },
          [15, 30, 60].map((sec) => h("option", { value: sec, selected: st.seconds === sec }, `${sec} seconds`)),
        )),
        fingerCheck,
      );
    } else if (modeId === "pairs") {
      controls.append(
        field("Focus", h("select", {
          class: "select",
          onchange: (e) => { RT.store.set("pairType", e.target.value); renderPracticeMode(main, modeId); },
        },
          h("option", { value: "bigrams", selected: st.pairType === "bigrams" }, "2-letter pairs (bigrams)"),
          h("option", { value: "trigrams", selected: st.pairType === "trigrams" }, "3-letter chunks (trigrams)"),
        )),
        field("Format", h("select", {
          class: "select",
          onchange: (e) => { RT.store.set("pairAs", e.target.value); renderPracticeMode(main, modeId); },
        },
          h("option", { value: "words", selected: st.pairAs === "words" }, "Word drill (30s)"),
          h("option", { value: "sentences", selected: st.pairAs === "sentences" }, "Real sentences"),
        )),
        fingerCheck,
      );
    } else if (modeId === "custom") {
      controls.append(
        h("button", {
          type: "button",
          class: "btn ghost sm",
          onclick: () => { RT.store.set("customText", ""); renderPracticeMode(main, modeId); },
        }, "Edit pasted text"),
        h("label", { class: "opt-check" },
          h("input", {
            type: "checkbox",
            checked: st.simplified,
            onchange: (e) => { RT.store.set("simplified", e.target.checked); renderPracticeMode(main, modeId); },
          }),
          h("span", {}, "Lowercase only"),
        ),
      );
    } else {
      controls.append(fingerCheck);
    }

    const noteEl = h("p", { class: "small muted train-note" }, "");
    const stageHost = h("div");
    const resultHost = h("div");

    function buildAndMount() {
      resultHost.innerHTML = "";
      noteEl.textContent = "";
      const cur = RT.store.settings();
      const showGuide = cur.fingerGuide === "on";
      let mountOpts = null;
      let meta = { mode: modeId };

      if (modeId === "words") {
        const list = cur.wordList === "large" ? window.WORDS_LARGE : window.WORDS_200;
        const paceWpm = paceMode === "push" ? Math.round(avg + 15) : paceMode === "goal" ? 100 : null;
        mountOpts = { source: RT.sources.randomWords(list), seconds: cur.seconds, paceWpm, fingerGuide: showGuide };
        meta = { mode: "words", seconds: cur.seconds, wordList: cur.wordList, label: `Speed test ${cur.seconds}s` };
      } else if (modeId === "text") {
        const t = RT.sources.chooseText(cur.textLength, cur.textTheme);
        mountOpts = { source: RT.sources.textSource(t.text, cur.simplified), seconds: 0, fingerGuide: showGuide };
        meta = { mode: "text", textId: t.id, label: t.work };
        noteEl.textContent = `${t.work} \u2014 ${t.author} (${t.words} words)`;
      } else if (modeId === "rollover") {
        mountOpts = { source: RT.sources.rolloverWords(), seconds: cur.seconds, fingerGuide: showGuide };
        meta = { mode: "rollover", seconds: cur.seconds, label: "Key overlap drill" };
        noteEl.textContent = "Let the next finger land slightly before lifting the previous key (aim for 40-70% overlap).";
      } else if (modeId === "pairs") {
        const wp = RT.sources.weakPairList(RT.store.sessions(), cur.pairType);
        if (cur.pairAs === "sentences") {
          const t = RT.sources.pairText(wp.items);
          mountOpts = { source: RT.sources.textSource(t.text, false), seconds: 0, fingerGuide: showGuide };
          meta = { mode: "pairs", textId: t.id, label: `Slow ${cur.pairType} prose` };
          noteEl.textContent = `Targeting (${wp.fromHistory ? "from your history" : "common slow pairs"}): ${wp.items.join("  ")} \u00b7 ${t.work}`;
        } else {
          mountOpts = { source: RT.sources.pairWords(wp.items), seconds: 30, fingerGuide: showGuide };
          meta = { mode: "pairs", seconds: 30, label: `Slow ${cur.pairType} drill` };
          noteEl.textContent = `Targeting (${wp.fromHistory ? "from your history" : "common slow pairs"}): ${wp.items.join("  ")}`;
        }
      } else if (modeId === "trouble") {
        const list = RT.stats.troubleWords(RT.store.sessions()).slice(0, 12).map((x) => x.word);
        if (list.length < 2) {
          setActive(null);
          stageHost.innerHTML = "";
          stageHost.append(
            h("div", { class: "card empty-card" },
              h("h2", {}, "No trouble words recorded yet"),
              h("p", { class: "ink-2" }, "Complete a speed test or real sentence run first — any word you hesitate on will automatically show up here."),
              h("a", { class: "btn primary", href: "#/practice/words" }, "Take a 30s speed test"),
            ),
          );
          return;
        }
        mountOpts = {
          source: RT.sources.troubleDrill(list, RT.stats.timingBaseline(RT.store.sessions())),
          seconds: 0,
          maxSeconds: 180,
          fingerGuide: showGuide,
        };
        meta = { mode: "trouble", label: "Trouble words drill" };
        noteEl.textContent = `Each word returns until you type it smoothly twice: ${list.join(", ")}`;
      } else if (modeId === "readahead") {
        mountOpts = {
          source: RT.sources.randomWords(window.WORDS_200),
          seconds: cur.seconds,
          hideActive: true,
          fingerGuide: showGuide,
        };
        meta = { mode: "readahead", seconds: cur.seconds, label: "Read-ahead drill" };
        noteEl.textContent = "Each word masks out on your first keystroke — keep your eyes on the next word.";
      } else if (modeId === "custom") {
        const clean = RT.sources.normalize(cur.customText || "");
        if (clean.split(" ").filter(Boolean).length < 3) {
          setActive(null);
          stageHost.innerHTML = "";
          const ta = h("textarea", { class: "custom-ta", rows: 5, placeholder: "Paste any paragraph, email, or notes (at least 3 words)..." }, cur.customText || "");
          stageHost.append(
            h("div", { class: "card" },
              h("h2", {}, "Paste text to practice"),
              ta,
              h("div", { class: "btn-row" },
                h("button", {
                  class: "btn primary",
                  type: "button",
                  onclick: () => { RT.store.set("customText", ta.value); renderPracticeMode(main, modeId); },
                }, "Start typing this text"),
              ),
            ),
          );
          return;
        }
        mountOpts = { source: RT.sources.textSource(clean, cur.simplified), seconds: 0, fingerGuide: showGuide };
        meta = { mode: "custom", label: "Custom text" };
      }

      const eng = RT.engine.mount(stageHost, Object.assign({}, mountOpts, {
        onTab: buildAndMount,
        onFinish(r) {
          const saved = saveResult(r, meta);
          resultHost.innerHTML = "";
          resultHost.append(
            h("div", { class: "btn-row" },
              h("button", { class: "btn primary", type: "button", onclick: buildAndMount }, "Go again ", h("kbd", {}, "tab")),
              h("a", { class: "btn", href: "#/practice" }, "Pick another drill"),
            ),
            renderResultCard(saved),
          );
          setActive({ onTab: buildAndMount, onEnter: buildAndMount });
        },
      }));
      setEngine(eng);
    }

    main.append(
      h("div", { class: "page-head" },
        h("p", { class: "small" }, h("a", { href: "#/practice" }, "\u2190 All practice drills & lessons")),
        h("h1", {}, drill.title),
        h("p", { class: "ink-2" }, drill.desc),
      ),
      controls,
      noteEl,
      stageHost,
      resultHost,
    );

    buildAndMount();
  }

  // --------------------------------------------------------- Progress (#/progress)

  let progressMetric = "wpm";
  let confirmReset = false;

  function renderProgress(main) {
    const sessions = RT.store.sessions();
    const st = RT.store.settings();
    const diag = RT.stats.diagnose(sessions, st.phaseOverride);
    const core = sessions.filter((s) => s.mode !== "skill");
    main.innerHTML = "";

    const filterFn = (s) => {
      if (st.telemetryFilter === "words") return s.mode === "words";
      if (st.telemetryFilter === "text") return s.mode === "text";
      return true;
    };
    const cutoff = st.telemetryRange === "7" ? Date.now() - 7 * 86400000
      : st.telemetryRange === "30" ? Date.now() - 30 * 86400000 : 0;
    const filtered = core.filter((s) => s.ts >= cutoff && filterFn(s));

    let points = [];
    if (filtered.length <= 16) {
      points = filtered
        .filter((s) => progressMetric !== "rollover" || (s.rollover && s.rollover.pct != null))
        .map((s) => ({
          label: fmtShortDate(s.ts),
          value: progressMetric === "rollover" ? s.rollover.pct : s[progressMetric],
        }));
    } else {
      const byDay = new Map();
      for (const s of filtered) {
        if (progressMetric === "rollover" && (!s.rollover || s.rollover.pct == null)) continue;
        const k = dayKey(s.ts);
        const arr = byDay.get(k) || [];
        arr.push(progressMetric === "rollover" ? s.rollover.pct : s[progressMetric]);
        byDay.set(k, arr);
      }
      points = [...byDay.entries()].map(([k, vals]) => ({
        label: k.slice(5),
        value: Math.round(RT.stats.mean(vals) * 10) / 10,
      }));
    }

    const best60 = core.filter((s) => s.mode === "words" && s.seconds === 60).reduce((m, s) => Math.max(m, s.wpm), 0);
    const base = RT.store.baseline();
    const delta = base && diag.avgWpm ? Math.round(diag.avgWpm - base.wpm) : null;
    const totalMins = Math.round(core.reduce((a, s) => a + s.durationMs, 0) / 60000);

    const kpiStrip = h("div", { class: "stat-strip" },
      h("div", { class: "stat-tile" },
        h("span", { class: "stat-k" }, "Average speed"),
        h("span", { class: "stat-v accent" }, diag.avgWpm ? `${Math.round(diag.avgWpm)} WPM` : "\u2014"),
        h("span", { class: "stat-s" }, delta !== null ? `${delta >= 0 ? "+" : ""}${delta} WPM since start` : "Goal: 100 WPM"),
      ),
      h("div", { class: "stat-tile" },
        h("span", { class: "stat-k" }, "Best 60s test"),
        h("span", { class: "stat-v" }, best60 ? `${Math.round(best60)} WPM` : "\u2014"),
        h("span", { class: "stat-s" }, "Weekly benchmark"),
      ),
      h("div", { class: "stat-tile" },
        h("span", { class: "stat-k" }, "Key overlap"),
        h("span", { class: "stat-v" }, diag.roll ? `${diag.roll.pct}%` : "\u2014"),
        h("span", { class: "stat-s" }, diag.roll && diag.roll.altPct != null ? `Alt-hand ${diag.roll.altPct}%` : "Fast zone 40-70%"),
      ),
      h("div", { class: "stat-tile" },
        h("span", { class: "stat-k" }, "Time practiced"),
        h("span", { class: "stat-v" }, `${totalMins} min`),
        h("span", { class: "stat-s" }, `${core.length} run${core.length === 1 ? "" : "s"} logged`),
      ),
    );

    const calHost = h("div", { style: "margin-bottom: 16px;" });
    RT.charts.renderCalendar(calHost, sessions, RT.store.routineDays());

    const seg = (items, cur, onPick) => h("div", { class: "seg" },
      items.map((it) => h("button", {
        type: "button",
        class: "seg-btn" + (it.id === cur ? " on" : ""),
        onclick: () => onPick(it.id),
      }, it.label)));

    const trajSvg = RT.charts.trajectoryChart(points, progressMetric);
    const chartCard = h("div", { class: "card" },
      h("h2", {}, "Speed & habits over time"),
      h("div", { class: "chart-controls" },
        seg([
          { id: "wpm", label: "Speed (WPM)" },
          { id: "acc", label: "Accuracy" },
          { id: "rollover", label: "Key overlap %" },
          { id: "consistency", label: "Steadiness" },
        ], progressMetric, (id) => { progressMetric = id; renderProgress(main); }),
        seg([
          { id: "7", label: "7 days" },
          { id: "30", label: "30 days" },
          { id: "all", label: "All time" },
        ], st.telemetryRange, (id) => { RT.store.set("telemetryRange", id); renderProgress(main); }),
        seg([
          { id: "all", label: "All" },
          { id: "words", label: "Speed tests" },
          { id: "text", label: "Real text" },
        ], st.telemetryFilter, (id) => { RT.store.set("telemetryFilter", id); renderProgress(main); }),
      ),
      trajSvg
        ? h("div", { class: "chart-box" }, trajSvg)
        : h("p", { class: "muted small" }, "Finish a run to start plotting your trend."),
    );

    const weakKeyMap = RT.stats.weakKeys(core, 3);
    const wb = RT.stats.weakBigrams(core, 3).slice(0, 8);
    const wt = RT.stats.weakTrigrams(core, 3).slice(0, 8);

    const heatmapCard = h("div", { class: "card" },
      h("h2", {}, "Keys that slow you down"),
      h("p", { class: "ink-2 small" }, "Redder keys are slower or missed more often. Hover or tap any key to see which finger owns it."),
      RT.charts.qwertyHeatmap(weakKeyMap),
    );

    const ngramsGrid = h("div", { class: "two-col" },
      h("div", { class: "card" },
        h("div", { class: "section-head compact" },
          h("h3", {}, "Slowest 2-letter pairs"),
          wb.length ? h("a", { class: "small", href: "#/practice/pairs" }, "Drill these \u2192") : null,
        ),
        wb.length
          ? h("div", { class: "ngram-list" }, wb.map((r) =>
              h("div", { class: "ngram-row" },
                h("span", { class: "mono strong" }, r.bg),
                h("span", { class: "muted small" }, `${Math.round(r.avgMs)} ms${r.errs ? ` \u00b7 ${Math.round(r.errRate * 100)}% miss` : ""}`),
                r.sameFinger ? h("span", { class: "badge-sf" }, "same finger") : null,
              )))
          : h("p", { class: "muted small" }, "Complete a few runs to rank your slowest letter pairs."),
      ),
      h("div", { class: "card" },
        h("h3", {}, "Slowest 3-letter chunks"),
        wt.length
          ? h("div", { class: "ngram-list" }, wt.map((r) =>
              h("div", { class: "ngram-row" },
                h("span", { class: "mono strong" }, r.tg),
                h("span", { class: "muted small" }, `${Math.round(r.avgMs)} ms${r.errs ? ` \u00b7 ${Math.round(r.errRate * 100)}% miss` : ""}`),
              )))
          : h("p", { class: "muted small" }, "Complete a few runs to rank your slowest 3-letter chunks."),
      ),
    );

    const recentRows = core.slice(-15).reverse();
    const logCard = h("div", { class: "card" },
      h("h2", {}, "Recent runs"),
      recentRows.length
        ? h("div", { class: "table-wrap" },
            h("table", { class: "log-table" },
              h("thead", {}, h("tr", {},
                h("th", {}, "Date"), h("th", {}, "Activity"), h("th", {}, "WPM"), h("th", {}, "Accuracy"), h("th", {}, "Overlap"), h("th", {}, "Steadiness"),
              )),
              h("tbody", {}, recentRows.map((s) => h("tr", {},
                h("td", { class: "muted" }, fmtShortDate(s.ts)),
                h("td", {}, s.label || s.mode),
                h("td", { class: "mono strong" }, String(Math.round(s.wpm))),
                h("td", { class: "mono" }, `${s.acc.toFixed(1)}%`),
                h("td", { class: "mono" }, s.rollover && s.rollover.pct != null ? `${s.rollover.pct}%` : "\u2014"),
                h("td", { class: "mono muted" }, `${Math.round(s.consistency)}%`),
              ))),
            ),
          )
        : h("p", { class: "muted small" }, "No runs saved yet."),
    );

    const importMsg = h("span", { class: "small ink-2", id: "import-status" }, "");
    const fileInput = h("input", {
      type: "file",
      accept: "application/json,.json",
      hidden: true,
      onchange: (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const added = RT.store.importJSON(String(reader.result));
            updateHeaderChip();
            renderProgress(main);
            const note = document.getElementById("import-status");
            if (note) note.textContent = `Imported ${added} new run${added === 1 ? "" : "s"}.`;
          } catch (err) {
            importMsg.textContent = err.message || "Could not import file.";
          }
        };
        reader.readAsText(file);
      },
    });

    const exportData = () => {
      const blob = new Blob([RT.store.exportJSON()], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `roadto100wpm-${dayKey(Date.now())}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    const dataCard = h("div", { class: "card data-card" },
      h("h2", {}, "Backup & restore"),
      h("p", { class: "ink-2 small" }, "Everything is stored privately in your browser. Export a JSON file to back up or transfer devices."),
      h("div", { class: "btn-row" },
        h("button", { class: "btn", type: "button", onclick: exportData }, "Export backup (JSON)"),
        h("button", { class: "btn", type: "button", onclick: () => fileInput.click() }, "Import backup"),
        confirmReset
          ? h("button", {
              class: "btn danger",
              type: "button",
              onclick: () => {
                confirmReset = false;
                RT.store.clearAll();
                updateHeaderChip();
                renderProgress(main);
              },
            }, "Yes, erase all history")
          : h("button", {
              class: "btn ghost",
              type: "button",
              onclick: () => { confirmReset = true; renderProgress(main); },
            }, "Reset history"),
        fileInput,
      ),
      importMsg,
    );

    main.append(
      h("div", { class: "page-head" },
        h("h1", {}, "Progress"),
        h("p", { class: "ink-2" }, "How close you are to 100 WPM, your daily streak, and the exact keys slowing you down."),
      ),
      kpiStrip,
      calHost,
      chartCard,
      heatmapCard,
      ngramsGrid,
      logCard,
      dataCard,
    );
    setActive(null);
  }

  // --------------------------------------------------------------- Plan (#/plan)

  function renderPlan(main) {
    main.innerHTML = "";
    main.append(
      h("div", { class: "page-head" },
        h("p", { class: "small" }, h("a", { href: "#/today" }, "\u2190 Back to Today")),
        h("h1", {}, "How the 100 WPM Plan Works"),
        h("p", { class: "ink-2" }, "Grounded in large-scale typing studies (Feit et al. CHI 2016; Dhakal et al. CHI 2018 — 136M keystrokes; Salthouse 1986; Logan & Crump 2011)."),
      ),
      h("div", { class: "card prose-card" },
        h("h2", {}, "The 5 habits behind 100 WPM"),
        h("ol", { class: "plan-steps" },
          h("li", {}, h("strong", {}, "Consistent finger mapping: "), "Every letter always gets the same finger so your brain never pauses to decide."),
          h("li", {}, h("strong", {}, "Quiet hands & early movement: "), "Palms stay anchored near home row while the next finger starts moving before the current key finishes."),
          h("li", {}, h("strong", {}, "Key overlap / rollover (40-70%): "), "Fast typists press key N+1 before releasing key N — overlapping fingers instead of tapping one at a time."),
          h("li", {}, h("strong", {}, "Eyes 1-2 words ahead: "), "Reading ahead feeds words smoothly into muscle memory. Looking at your hands breaks automatic flow."),
          h("li", {}, h("strong", {}, "Accuracy & quick fixes: "), "One typo costs 5-10 keystrokes of rhythm. Keep clean runs >= 98% and use Option/Ctrl + Backspace for mid-word fixes."),
        ),
      ),
      h("div", { class: "phase-cards" },
        RT.stats.PHASES.map((p) => h("div", { class: "card" },
          h("div", { class: "eyebrow" }, `${p.short} \u00b7 ${p.range}`),
          h("h3", {}, p.name),
          h("p", { class: "ink-2 small" }, p.focus),
          h("p", { class: "small" }, h("strong", {}, "Next phase when: "), p.graduate),
        )),
      ),
      h("div", { class: "card prose-card" },
        h("h2", {}, "Why 20 minutes a day beats marathon sessions"),
        h("p", { class: "ink-2" }, "Short daily sessions (5-6 days/week) let muscle memory consolidate overnight. If you're fixing finger habits, expect a temporary 1-2 week dip before jumping well past your old speed."),
        h("p", { class: "small muted" }, "Classic book passages are public domain via Project Gutenberg; Wikipedia passages are licensed CC BY-SA 4.0 and lightly edited for typing."),
        h("div", { class: "btn-row" },
          h("a", { class: "btn primary", href: "#/today" }, "Go to Today"),
          h("a", { class: "btn", href: "#/practice" }, "Browse drills & lessons"),
        ),
      ),
    );
    setActive(null);
  }

  // ---------------------------------------------------------------- router

  function route() {
    confirmReset = false;
    const raw = (location.hash || "#/today").replace(/^#\/?/, "");
    const [head, arg] = raw.split("/");
    const main = document.getElementById("app");
    if (!main) return;

    // Map route to one of the 3 top-level nav tabs.
    let navKey = "today";
    if (head === "practice" || head === "lesson" || head === "train" || head === "skills") navKey = "practice";
    else if (head === "progress" || head === "telemetry") navKey = "progress";

    document.querySelectorAll(".nav a").forEach((a) => {
      const match = a.dataset.route === navKey;
      a.classList.toggle("on", match);
      if (match) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });

    updateHeaderChip();

    if (head === "session") RT.coach.renderSession(main);
    else if (head === "practice" || head === "train") arg ? renderPracticeMode(main, arg) : renderPracticeHub(main);
    else if (head === "lesson" || head === "skills") arg ? RT.skills.renderLab(main, arg) : renderPracticeHub(main);
    else if (head === "progress" || head === "telemetry") renderProgress(main);
    else if (head === "plan") renderPlan(main);
    else RT.coach.renderHome(main);

    window.scrollTo(0, 0);
  }

  // ------------------------------------------------------ theme & version

  function initChrome() {
    const themeBtn = document.getElementById("theme-btn");
    if (themeBtn) {
      const isDark = () => {
        const cur = document.documentElement.dataset.theme;
        if (cur === "dark") return true;
        if (cur === "light") return false;
        return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
      };
      themeBtn.addEventListener("click", () => {
        const next = isDark() ? "light" : "dark";
        document.documentElement.dataset.theme = next;
        RT.store.set("themeMode", next);
      });
    }

    const banner = document.getElementById("storage-banner");
    const syncBanner = () => { if (banner) banner.hidden = RT.store.ok; };
    document.addEventListener("rt:storage", syncBanner);
    syncBanner();

    const verEl = document.getElementById("version");
    if (verEl && window.APP_VERSION) {
      verEl.textContent = ` \u00b7 v${window.APP_VERSION}`;
      if (location.protocol.startsWith("http")) {
        fetch("version.json", { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d && d.version && d.version !== window.APP_VERSION) {
              verEl.textContent = ` \u00b7 v${window.APP_VERSION} (v${d.version} available \u2014 reload)`;
            }
          })
          .catch(() => {});
      }
    }
  }

  RT.app = { setEngine, setActive, saveResult, renderResultCard, updateHeaderChip, route };

  window.addEventListener("hashchange", route);
  window.addEventListener("DOMContentLoaded", () => {
    initChrome();
    route();
  });
})();
