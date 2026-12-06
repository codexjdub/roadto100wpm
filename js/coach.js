// Adaptive 3-phase Coach (Home + Daily ~20-minute Session runner).
(function () {
  const RT = (window.RT = window.RT || {});

  const CLEAN_TARGET = 98;
  const TIRED_BELOW = 90;
  const CHECK_EVERY = 7;

  const today = () => RT.ui.dayKey(Date.now());
  const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);

  function lastCheck(sessions) {
    for (let i = sessions.length - 1; i >= 0; i--) if (sessions[i].check) return sessions[i];
    return null;
  }

  function context() {
    const sessions = RT.store.sessions();
    const settings = RT.store.settings();
    const before = sessions.filter((s) => s.mode !== "skill" && RT.ui.dayKey(s.ts) !== today());
    const avg = RT.stats.recentAverage(before) || RT.stats.recentAverage(sessions) || 55;
    const diag = RT.stats.diagnose(sessions, settings.phaseOverride);
    return { sessions, settings, avg, diag, phaseId: diag.phase.id };
  }

  // Build the daily step list tailored to the user's current phase (1, 2, or 3).
  function stepsForPhase(phaseId) {
    const checkStep = {
      id: "check",
      name: "Weekly 60s benchmark",
      runs: 1,
      about: `One 60-second word check every ${CHECK_EVERY} days to track true progress toward 100 WPM.`,
      available(ctx) {
        const c = lastCheck(ctx.sessions);
        return !c || daysBetween(RT.ui.dayKey(c.ts), today()) >= CHECK_EVERY;
      },
      run(ctx) {
        return {
          title: "Weekly 60s benchmark",
          opts: {
            source: RT.sources.randomWords(window.WORDS_200),
            seconds: 60,
            paceWpm: ctx.settings.paceCaret && ctx.phaseId === 3 ? 100 : null,
            fingerGuide: ctx.settings.fingerGuide === "on",
          },
          meta: { mode: "words", seconds: 60, label: "Weekly benchmark", check: true },
          goal: "Type at your sustainable pace. This is your weekly benchmark toward 100 WPM.",
        };
      },
    };

    const troubleStep = {
      id: "trouble",
      name: "Trouble words",
      runs: 1,
      about: "Words you hesitate on come back until you type each one smoothly twice (2 min max).",
      available: (ctx) => RT.stats.troubleWords(ctx.sessions).length >= 3,
      run(ctx) {
        const list = RT.stats.troubleWords(ctx.sessions).slice(0, 12).map((x) => x.word);
        return {
          title: "Trouble words",
          opts: {
            source: RT.sources.troubleDrill(list, RT.stats.timingBaseline(ctx.sessions)),
            seconds: 0,
            maxSeconds: 120,
            fingerGuide: ctx.settings.fingerGuide === "on",
          },
          meta: { mode: "trouble", label: "Session: trouble words" },
          goal: `Clear each word smoothly twice: ${list.slice(0, 8).join(", ")}${list.length > 8 ? "..." : ""}`,
        };
      },
    };

    if (phaseId === 1) {
      return [
        {
          id: "weakkeys",
          name: "Finger-map warm-up",
          runs: 2,
          about: "Words built around your weakest keys with the on-screen finger guide active.",
          run(ctx) {
            const wk = RT.sources.weakKeyWords(ctx.sessions);
            return {
              title: "Finger-map warm-up",
              opts: { source: wk.source, seconds: 30, fingerGuide: ctx.settings.fingerGuide !== "off" },
              meta: { mode: "pairs", seconds: 30, label: "Session: finger warm-up" },
              goal: `Target keys: ${wk.keys.join(" ").toUpperCase()}. Keep eyes on screen; hit each key with the same finger.`,
            };
          },
        },
        {
          id: "cleanbuild",
          name: "Accuracy groove",
          runs: 6,
          about: "30-second clean runs aiming for 98%+ accuracy without looking down.",
          run(ctx) {
            return {
              kind: "clean",
              title: "Clean run",
              opts: {
                source: RT.sources.randomWords(window.WORDS_200),
                seconds: 30,
                fingerGuide: ctx.settings.fingerGuide !== "off",
              },
              meta: { mode: "words", seconds: 30, label: "Session: accuracy" },
              goal: `Aim for ${CLEAN_TARGET}% accuracy or higher. Let speed follow accuracy.`,
            };
          },
          verdict(r) {
            return r.acc >= CLEAN_TARGET
              ? { ok: true, text: `Clean: ${r.acc.toFixed(1)}% accuracy at ${Math.round(r.wpm)} WPM.` }
              : { ok: false, text: `${r.acc.toFixed(1)}% accuracy. Slow down 10% on the next run so mistakes stop breaking flow.` };
          },
        },
        {
          id: "prose",
          name: "Real prose & Shift",
          runs: 2,
          about: "Short real quotes with capitals and punctuation (practice opposite-hand Shift).",
          run(ctx) {
            const text = RT.sources.chooseText("quote", "all", 15);
            return {
              text,
              title: "Real prose",
              opts: { source: RT.sources.textSource(text.text, false), seconds: 0, fingerGuide: ctx.settings.fingerGuide !== "off" },
              meta: { mode: "text", textId: text.id, label: "Session: prose" },
              goal: "Use the opposite Shift key for every capital letter.",
            };
          },
        },
        checkStep,
      ];
    }

    if (phaseId === 2) {
      return [
        {
          id: "rollover",
          name: "Rollover warm-up",
          runs: 2,
          about: "Alternating-hand words that make overlapping keystrokes feel effortless.",
          run(ctx) {
            return {
              title: "Rollover warm-up",
              opts: { source: RT.sources.rolloverWords(), seconds: 30, fingerGuide: ctx.settings.fingerGuide === "on" },
              meta: { mode: "rollover", seconds: 30, label: "Session: rollover" },
              goal: "Let the next finger land before lifting the previous one. Target 40%+ rollover.",
            };
          },
          verdict(r) {
            if (r.rollover && r.rollover.pct != null) {
              return r.rollover.pct >= 35
                ? { ok: true, text: `Smooth overlap: ${r.rollover.pct}% rollover at ${Math.round(r.wpm)} WPM.` }
                : { ok: false, text: `${r.rollover.pct}% rollover. Try starting the next hand slightly earlier before releasing.` };
            }
            return { ok: true, text: `${Math.round(r.wpm)} WPM at ${r.acc.toFixed(1)}% accuracy.` };
          },
        },
        {
          id: "pushclean",
          name: "Push & clean",
          runs: 8,
          about: "Alternating 30s bursts: push +12 WPM raw (with pace caret), then lock in 98% accuracy.",
          run(ctx, k) {
            if (k % 2 === 0) {
              const pace = Math.round(ctx.avg + 12);
              return {
                kind: "push",
                title: "Push",
                opts: {
                  source: k === 0 || k === 4 ? RT.sources.commonWords() : RT.sources.randomWords(window.WORDS_200),
                  seconds: 30,
                  paceWpm: ctx.settings.paceCaret ? pace : null,
                  fingerGuide: ctx.settings.fingerGuide === "on",
                },
                meta: { mode: "words", seconds: 30, label: "Session: push" },
                goal: `Chase ${pace} WPM raw with the pace caret. Keep eyes 1 word ahead; mistakes are fine here.`,
              };
            }
            return {
              kind: "clean",
              title: "Clean",
              opts: {
                source: RT.sources.randomWords(window.WORDS_200),
                seconds: 30,
                fingerGuide: ctx.settings.fingerGuide === "on",
              },
              meta: { mode: "words", seconds: 30, label: "Session: clean" },
              goal: `Lock in ${CLEAN_TARGET}% accuracy with zero full stops.`,
            };
          },
          verdict(r, ctx, made) {
            if (made.kind === "push") {
              return r.raw >= ctx.avg + 8
                ? { ok: true, text: `Pushed the ceiling: ${Math.round(r.raw)} WPM raw.` }
                : { ok: false, text: `${Math.round(r.raw)} WPM raw. Let yourself be slightly messier on Push runs to discover faster rollover.` };
            }
            return r.acc >= CLEAN_TARGET
              ? { ok: true, text: `Locked in: ${r.acc.toFixed(1)}% accuracy at ${Math.round(r.wpm)} WPM.` }
              : { ok: false, text: `${r.acc.toFixed(1)}% accuracy. Ease off 5-8 WPM on the next clean run.` };
          },
        },
        troubleStep,
        {
          id: "prose",
          name: "Real prose",
          runs: 2,
          about: "One quote and one paragraph with capitals and punctuation.",
          run(ctx, k) {
            const text = RT.sources.chooseText(k === 1 ? "paragraph" : "quote", "all", 18);
            return {
              text,
              title: k === 1 ? "Paragraph" : "Quote",
              opts: { source: RT.sources.textSource(text.text, false), seconds: 0, fingerGuide: ctx.settings.fingerGuide === "on" },
              meta: { mode: "text", textId: text.id, label: "Session: prose" },
              goal: "Read one word ahead through capitals and punctuation.",
            };
          },
        },
        checkStep,
      ];
    }

    // Phase 3: Breaking the 85->100 WPM plateau.
    return [
      {
        id: "pairs",
        name: "Weak pairs warm-up",
        runs: 2,
        about: "Your slowest bigrams and trigrams embedded in real words.",
        run(ctx, k) {
          const kind = k === 1 ? "trigrams" : "bigrams";
          const wp = RT.sources.weakPairList(ctx.sessions, kind);
          return {
            title: kind === "trigrams" ? "Weak trigrams" : "Weak bigrams",
            opts: { source: RT.sources.pairWords(wp.items), seconds: 30, fingerGuide: ctx.settings.fingerGuide === "on" },
            meta: { mode: "pairs", seconds: 30, label: `Session: ${kind}` },
            goal: `Targets: ${wp.items.join("  ")}. Smooth transitions — don't stop on same-finger pairs.`,
          };
        },
      },
      {
        id: "pushclean",
        name: "Push & clean (broad vocab)",
        runs: 10,
        about: "10 alternating 30s runs (+15 WPM push with pace caret, then 98% clean) blending in 1,200-word English past 85 WPM.",
        run(ctx, k) {
          if (k % 2 === 0) {
            const pace = Math.round(ctx.avg + 15);
            return {
              kind: "push",
              title: "Push",
              opts: {
                source: RT.sources.progressiveWords(ctx.avg),
                seconds: 30,
                paceWpm: ctx.settings.paceCaret ? pace : null,
                fingerGuide: ctx.settings.fingerGuide === "on",
              },
              meta: { mode: "words", seconds: 30, label: "Session: push" },
              goal: `Chase ${pace} WPM raw with the pace caret. Overlap keystrokes; mistakes are fine here.`,
            };
          }
          return {
            kind: "clean",
            title: "Clean",
            opts: {
              source: RT.sources.progressiveWords(ctx.avg),
              seconds: 30,
              fingerGuide: ctx.settings.fingerGuide === "on",
            },
            meta: { mode: "words", seconds: 30, label: "Session: clean" },
            goal: `Consolidate at ${CLEAN_TARGET}%+ accuracy with steady rhythm.`,
          };
        },
        verdict(r, ctx, made) {
          if (made.kind === "push") {
            return r.raw >= ctx.avg + 10
              ? { ok: true, text: `Kept pace: ${Math.round(r.raw)} WPM raw.` }
              : { ok: false, text: `${Math.round(r.raw)} WPM raw. Push slightly past comfort on the next burst.` };
          }
          return r.acc >= CLEAN_TARGET
            ? { ok: true, text: `Clean: ${r.acc.toFixed(1)}% accuracy at ${Math.round(r.wpm)} WPM.` }
            : { ok: false, text: `${r.acc.toFixed(1)}% accuracy. Back off slightly on the next clean run.` };
        },
      },
      troubleStep,
      {
        id: "prose",
        name: "Real prose",
        runs: 3,
        about: "Quotes and paragraphs with full punctuation so 100 WPM transfers to real writing.",
        run(ctx, k) {
          const text = RT.sources.chooseText(k === 1 ? "paragraph" : "quote", "all", 20);
          return {
            text,
            title: k === 1 ? "Paragraph" : "Quote",
            opts: { source: RT.sources.textSource(text.text, false), seconds: 0, fingerGuide: ctx.settings.fingerGuide === "on" },
            meta: { mode: "text", textId: text.id, label: "Session: prose" },
            goal: "Hold flow through capitals, commas, and longer words.",
          };
        },
      },
      checkStep,
    ];
  }

  // ----------------------------------------------------------------- state

  function state(phaseId) {
    const s = RT.store.routine();
    if (s && s.day === today() && s.phaseId === phaseId) return s;
    if (s && s.day === today() && s.started) return s; // don't discard mid-day progress if phase shifted
    return {
      day: today(),
      phaseId,
      started: false,
      step: 0,
      run: 0,
      cleanMisses: 0,
      skipped: [],
      stopped: null,
      done: false,
    };
  }

  function skipUnavailable(s, steps, ctx) {
    while (s.step < steps.length && steps[s.step].available && !steps[s.step].available(ctx)) {
      if (!s.skipped.includes(steps[s.step].id)) s.skipped.push(steps[s.step].id);
      s.step++;
    }
    if (s.step >= steps.length) s.done = true;
  }

  function advance(s, steps, ctx) {
    s.run++;
    if (s.run >= steps[s.step].runs) {
      s.step++;
      s.run = 0;
      skipUnavailable(s, steps, ctx);
    }
  }

  function recordRun(s, steps, ctx, kind, acc) {
    if (kind === "clean") s.cleanMisses = acc < TIRED_BELOW ? s.cleanMisses + 1 : 0;
    if (s.cleanMisses >= 2) {
      s.stopped = "tired";
      s.done = true;
    } else {
      advance(s, steps, ctx);
    }
  }

  function counts(s, steps, ctx) {
    let done = 0;
    let total = 0;
    steps.forEach((st, i) => {
      if (s.skipped.includes(st.id)) return;
      if (i < s.step) { done += st.runs; total += st.runs; return; }
      if (i === s.step) { done += s.run; total += st.runs; return; }
      if (!st.available || st.available(ctx)) total += st.runs;
    });
    return { done: s.done ? total : done, total };
  }

  function streak() {
    const days = new Set(RT.store.routineDays());
    const d = new Date();
    if (!days.has(RT.ui.dayKey(d))) d.setDate(d.getDate() - 1);
    let n = 0;
    while (days.has(RT.ui.dayKey(d))) {
      n++;
      d.setDate(d.getDate() - 1);
    }
    return n;
  }

  function status() {
    const ctx = context();
    const s = state(ctx.phaseId);
    const steps = stepsForPhase(s.phaseId || ctx.phaseId);
    const c = counts(s, steps, ctx);
    return {
      started: s.started,
      done: s.done,
      stopped: s.stopped,
      doneRuns: c.done,
      total: c.total,
      streak: streak(),
      phaseId: s.phaseId || ctx.phaseId,
    };
  }

  // ----------------------------------------------------------- Coach Home (#/coach)

  function renderHome(main) {
    const h = RT.ui.h;
    const ctx = context();
    const { sessions, diag } = ctx;
    const core = sessions.filter((s) => s.mode !== "skill");
    const hasBaseline = Boolean(RT.store.baseline()) || core.some((s) => s.mode === "words" && s.seconds === 60) || core.length >= 2;
    const st = status();
    const skillsDone = RT.skills.LABS.filter((l) => RT.store.skill(l.id).done).length;

    main.innerHTML = "";

    // Onboarding calibration flow for brand-new users.
    if (!hasBaseline) {
      const stageHost = h("div");
      const resultHost = h("div");
      const startCalibration = () => {
        stageHost.innerHTML = "";
        resultHost.innerHTML = "";
        const eng = RT.engine.mount(stageHost, {
          source: RT.sources.randomWords(window.WORDS_200),
          seconds: 60,
          fingerGuide: false,
          onTab: startCalibration,
          onFinish(r) {
            const saved = RT.app.saveResult(r, { mode: "words", seconds: 60, label: "Starting speed check", baseline: true, check: true });
            const d = RT.stats.diagnose(RT.store.sessions(), RT.store.settings().phaseOverride);
            resultHost.innerHTML = "";
            resultHost.append(
              h("div", { class: "card calibration-done" },
                h("div", { class: "eyebrow" }, `Your starting point: ${d.phase.short}`),
                h("h2", {}, `${Math.round(r.wpm)} WPM \u00b7 ${r.acc.toFixed(1)}% accuracy${r.rollover && r.rollover.pct != null ? ` \u00b7 ${r.rollover.pct}% key overlap` : ""}`),
                h("p", { class: "ink-2" }, `${d.phase.name} \u2014 ${d.phase.focus}`),
                h("div", { class: "btn-row" },
                  h("button", { class: "btn primary", type: "button", onclick: () => renderHome(main) }, "See my daily plan"),
                  h("a", { class: "btn", href: "#/session" }, "Start today's 20-min routine"),
                ),
              ),
              RT.app.renderResultCard(saved, { compact: true }),
            );
          },
        });
        RT.app.setEngine(eng);
      };

      main.append(
        h("div", { class: "hero-intro" },
          h("span", { class: "eyebrow" }, "Step 1 of your 100 WPM plan"),
          h("h1", {}, "Find your starting speed"),
          h("p", { class: "ink-2" }, "Type for 60 seconds at your normal pace. We'll measure what slows you down and build a simple 20-minute daily routine to get you to 100 WPM."),
        ),
        stageHost,
        resultHost,
        h("div", { class: "alt-links" },
          h("a", { href: "#/practice" }, "Or pick a drill or lesson yourself \u2192"),
          h("a", { href: "#/plan" }, "How the 3-step plan works \u2192"),
        ),
      );
      startCalibration();
      return;
    }

    // Returning user: one unmistakable primary action + #1 thing slowing you down + 3-step roadmap + summary strip.
    const goSession = () => { location.hash = "#/session"; };
    const nextLesson = RT.skills.LABS.find((l) => !RT.store.skill(l.id).done);

    const todayCard = st.done
      ? h("div", { class: "card hero-card done" },
          h("div", { class: "eyebrow good" }, "\u2713 Done for today"),
          h("h2", {}, "Today's 20-minute routine is complete"),
          h("p", { class: "ink-2" }, st.stopped === "tired"
            ? "Stopped early to protect your accuracy. Speed settles while you rest — come back fresh tomorrow."
            : "Nice work. Muscle memory settles between days — come back tomorrow, or try a short lesson."),
          h("div", { class: "btn-row" },
            h("a", { class: "btn", href: "#/session" }, "View today's summary"),
            nextLesson ? h("a", { class: "btn ghost", href: `#/lesson/${nextLesson.id}` }, `Next lesson: ${nextLesson.title} \u2192`) : null,
          ),
        )
      : h("div", { class: "card hero-card" },
          h("div", { class: "eyebrow" }, `Your next step \u00b7 ${diag.phase.short}`),
          h("h2", {}, st.started ? `Continue today's routine (${st.doneRuns} of ${st.total} runs done)` : "Start today's 20-minute routine"),
          h("p", { class: "ink-2" }, diag.phase.focus),
          h("div", { class: "btn-row" },
            h("button", { class: "btn primary", type: "button", onclick: goSession },
              st.started ? "Continue routine " : "Start today's routine ", h("kbd", {}, "enter")),
            h("a", { class: "btn ghost", href: "#/practice" }, "Pick a single drill instead"),
          ),
        );

    const bottleneckCard = h("div", { class: "card focus-card" },
      h("div", { class: "eyebrow" }, "What's slowing you down most"),
      h("h3", {}, diag.bottleneck.title),
      h("p", { class: "ink-2 small" }, diag.bottleneck.detail),
      h("a", { class: "btn sm", href: diag.bottleneck.href }, diag.bottleneck.cta, " \u2192"),
    );

    const phaseStrip = h("div", { class: "phase-strip" },
      RT.stats.PHASES.map((p) => {
        const active = p.id === diag.phase.id;
        const passed = p.id < diag.autoPhase;
        return h("button", {
          type: "button",
          class: `phase-pill${active ? " on" : ""}${passed ? " done" : ""}`,
          onclick: () => {
            RT.store.set("phaseOverride", p.id === diag.autoPhase ? null : p.id);
            renderHome(main);
            RT.app.updateHeaderChip();
          },
        },
          h("span", { class: "phase-pill-k" }, passed ? `\u2713 ${p.short}` : active ? `${p.short} \u00b7 Current` : p.short),
          h("span", { class: "phase-pill-n" }, p.name),
          h("span", { class: "phase-pill-r" }, p.range),
        );
      }),
    );

    const gapTo100 = Math.max(0, Math.round(100 - diag.avgWpm));
    const statStrip = h("div", { class: "stat-strip" },
      h("div", { class: "stat-tile" },
        h("span", { class: "stat-k" }, "Average speed"),
        h("span", { class: "stat-v accent" }, diag.avgWpm ? `${Math.round(diag.avgWpm)} WPM` : "\u2014"),
        h("span", { class: "stat-s" }, diag.avgWpm >= 100 ? "100 WPM reached!" : `${gapTo100} WPM to go`),
      ),
      h("div", { class: "stat-tile" },
        h("span", { class: "stat-k" }, "Accuracy"),
        h("span", { class: "stat-v" }, diag.avgAcc ? `${diag.avgAcc.toFixed(1)}%` : "\u2014"),
        h("span", { class: "stat-s" }, "Aim for 97%+"),
      ),
      h("div", { class: "stat-tile" },
        h("span", { class: "stat-k" }, "Key overlap"),
        h("span", { class: "stat-v" }, diag.roll ? `${diag.roll.pct}%` : "\u2014"),
        h("span", { class: "stat-s" }, "Fast typists: 40-70%"),
      ),
      h("div", { class: "stat-tile" },
        h("span", { class: "stat-k" }, "Streak & lessons"),
        h("span", { class: "stat-v" }, `${st.streak}d`),
        h("span", { class: "stat-s" }, `${skillsDone} of ${RT.skills.LABS.length} lessons passed`),
      ),
    );

    main.append(
      h("div", { class: "page-head" },
        h("h1", {}, "Today"),
        h("p", { class: "ink-2" }, `Goal for ${diag.phase.short}: ${diag.phase.graduate}`),
      ),
      h("div", { class: "coach-grid" }, todayCard, bottleneckCard),
      statStrip,
      h("div", { class: "section-head" },
        h("h2", {}, "Your 3-phase road to 100 WPM"),
        h("a", { class: "small", href: "#/plan" }, "Read how it works \u2192"),
      ),
      phaseStrip,
      h("div", { class: "alt-links" },
        h("a", { href: "#/progress" }, "See full progress, calendar & weak keys \u2192"),
        nextLesson ? h("a", { href: `#/lesson/${nextLesson.id}` }, `Next lesson: ${nextLesson.title} \u2192`) : null,
      ),
    );

    RT.app.setActive(st.done ? null : { onEnter: goSession });
  }

  // ------------------------------------------------------- Daily Session (#/session)

  function renderSession(main) {
    const h = RT.ui.h;
    const ctx = context();
    const s = state(ctx.phaseId);
    const steps = stepsForPhase(s.phaseId || ctx.phaseId);
    const phase = RT.stats.PHASES[(s.phaseId || ctx.phaseId) - 1];

    main.innerHTML = "";
    const n = streak();
    main.append(
      h("div", { class: "page-head" },
        h("p", { class: "small" }, h("a", { href: "#/today" }, "\u2190 Back to Today")),
        h("h1", {}, `${phase.short} Daily Routine`),
        h("p", { class: "ink-2" },
          `${phase.name} \u00b7 about 20 minutes. Stop anytime and pick up where you left off later today.`,
          n ? h("strong", {}, ` ${n}-day streak.`) : null),
      ),
    );

    const chips = h("div", { class: "step-chips", role: "list", "aria-label": "Routine steps" });
    steps.forEach((st, i) => {
      const skipped = s.skipped.includes(st.id) || (i > s.step && st.available && !st.available(ctx));
      const cls = skipped ? "skipped" : s.done || i < s.step ? "done" : s.started && i === s.step ? "on" : "";
      const label = skipped ? `${st.name} (not today)` : st.runs > 1 ? `${st.name} \u00d7${st.runs}` : st.name;
      chips.append(h("span", { class: `chip ${cls}`, role: "listitem" }, (cls === "done" ? "\u2713 " : "") + label));
    });
    main.append(chips);

    const panel = h("div");
    main.append(panel);

    if (s.done) renderSummary(panel, s);
    else if (!s.started) renderIntro(panel, s, steps, ctx, main);
    else renderRun(panel, s, steps, main);
  }

  function renderIntro(panel, s, steps, ctx, main) {
    const h = RT.ui.h;
    const begin = () => {
      s.started = true;
      skipUnavailable(s, steps, ctx);
      RT.store.setRoutine(s);
      renderSession(main);
    };
    panel.append(
      h("div", { class: "card" },
        h("h2", {}, "Here's what you'll do today"),
        h("ol", { class: "plan-steps" }, steps.map((st) => h("li", {},
          h("strong", {}, st.name),
          st.runs > 1 ? ` (${st.runs} runs)` : "",
          `: ${st.about}`,
        ))),
        h("p", { class: "small muted" },
          `Fatigue guard: if two clean runs in a row drop below ${TIRED_BELOW}% accuracy, today's routine stops early so you don't practice sloppy habits.`),
        h("button", { class: "btn primary", type: "button", onclick: begin }, "Start run 1 ", h("kbd", {}, "enter")),
      ),
    );
    RT.app.setActive({ onEnter: begin, onTab: begin });
  }

  function renderRun(panel, s, steps, main) {
    const h = RT.ui.h;
    const ctx = context();
    const step = steps[s.step];
    const made = step.run(ctx, s.run);
    const c = counts(s, steps, ctx);
    panel.innerHTML = "";

    const skip = () => {
      s.step++;
      s.run = 0;
      skipUnavailable(s, steps, ctx);
      RT.store.setRoutine(s);
      renderSession(main);
    };

    const metaRow = h("div", { class: "run-head" },
      h("div", {},
        h("span", { class: "eyebrow" }, `Run ${c.done + 1} of ${c.total} \u00b7 ${step.name}`),
        h("h2", {}, made.title || step.name),
        h("p", { class: "ink-2 small" }, made.goal),
        made.text ? h("p", { class: "muted small" }, `${made.text.work} \u2014 ${made.text.author}`) : null,
      ),
      h("button", { class: "btn ghost sm", type: "button", onclick: skip }, "Skip this step"),
    );

    const stageHost = h("div");
    const afterHost = h("div");
    panel.append(metaRow, stageHost, afterHost);

    const eng = RT.engine.mount(stageHost, Object.assign({}, made.opts, {
      onTab: () => renderRun(panel, s, steps, main),
      onFinish(r) {
        const saved = RT.app.saveResult(r, made.meta);
        recordRun(s, steps, ctx, made.kind, r.acc);
        RT.store.setRoutine(s);
        RT.app.updateHeaderChip();

        const verdict = step.verdict ? step.verdict(r, ctx, made) : null;
        const nextAction = () => renderSession(main);
        afterHost.innerHTML = "";
        if (verdict) afterHost.append(h("div", { class: `verdict ${verdict.ok ? "ok" : "warn"}` }, verdict.text));
        afterHost.append(
          h("div", { class: "btn-row" },
            h("button", { class: "btn primary", type: "button", onclick: nextAction },
              s.done ? "Finish routine " : "Next run ", h("kbd", {}, "enter")),
          ),
          RT.app.renderResultCard(saved, { compact: true }),
        );
        RT.app.setActive({ onEnter: nextAction, onTab: nextAction });
      },
    }));
    RT.app.setEngine(eng);
  }

  function renderSummary(panel, s) {
    const h = RT.ui.h;
    const todays = RT.store.sessions().filter((x) => RT.ui.dayKey(x.ts) === s.day && x.mode !== "skill");
    const avgWpm = todays.length ? Math.round(RT.stats.mean(todays.map((x) => x.wpm))) : 0;
    const avgAcc = todays.length ? RT.stats.mean(todays.map((x) => x.acc)).toFixed(1) : "0.0";
    const roll = RT.stats.recentRollover(todays, todays.length);
    const mins = Math.max(1, Math.round(todays.reduce((a, x) => a + x.durationMs, 0) / 60000));

    const restartToday = () => {
      RT.store.setRoutine({
        day: today(),
        phaseId: s.phaseId,
        started: false,
        step: 0,
        run: 0,
        cleanMisses: 0,
        skipped: [],
        stopped: null,
        done: false,
      });
      renderSession(document.getElementById("app"));
    };

    panel.append(
      h("div", { class: "card hero-card done" },
        h("div", { class: "eyebrow good" }, s.stopped === "tired" ? "Stopped early (fatigue guard)" : "\u2713 Routine complete"),
        h("h2", {}, s.stopped === "tired" ? "Good call stopping while fresh" : "Today's routine is logged"),
        h("p", { class: "ink-2" },
          todays.length
            ? `${todays.length} runs (${mins} min typing) \u00b7 ${avgWpm} WPM avg \u00b7 ${avgAcc}% accuracy${roll ? ` \u00b7 ${roll.pct}% key overlap` : ""}.`
            : "Routine complete."),
        h("div", { class: "btn-row" },
          h("a", { class: "btn primary", href: "#/today" }, "Back to Today"),
          h("a", { class: "btn", href: "#/progress" }, "View Progress"),
          h("button", { class: "btn ghost", type: "button", onclick: restartToday }, "Do another session"),
        ),
      ),
    );
    RT.app.setActive(null);
  }

  RT.coach = {
    stepsForPhase,
    state,
    recordRun,
    skipUnavailable,
    counts,
    streak,
    status,
    renderHome,
    renderSession,
    CLEAN_TARGET,
    TIRED_BELOW,
  };
})();
