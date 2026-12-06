// Eight research-backed interactive Skill Labs implementing every habit needed for 100 WPM.
(function () {
  const RT = (window.RT = window.RT || {});
  const pct = (x) => `${Math.round(x)}%`;
  const secs = (ms) => `${(ms / 1000).toFixed(2)}s`;

  const recent = (sessions, n = 10) => sessions.filter((s) => s.mode !== "skill").slice(-n);

  const LABS = [
    {
      id: "S1",
      phase: 1,
      title: "Consistent finger mapping",
      sub: "Every key belongs to one finger — zero indecision.",
      why: "Motion-capture research (Feit et al., CHI 2016) found that consistent finger-to-key mapping is a primary predictor of high typing speed. Hesitating for even 80 ms to decide which finger hits a letter silently caps your ceiling.",
      how: [
        "Rest index fingers on the F and J bumps. Keep eyes on the screen — never glance down.",
        "Use the subtle on-screen finger strip below the typing box if you lose a key, instead of looking at your keyboard.",
        "Hit every letter with its assigned finger, even if you have to slow down.",
      ],
      stat(sessions) {
        const r = recent(sessions);
        if (r.length < 2) return null;
        return `Your recent accuracy is ${RT.stats.mean(r.map((s) => s.acc)).toFixed(1)}%. Passing target here is 97%+.`;
      },
      steps: [{
        name: "Finger ownership",
        make: (c) => ({ source: RT.sources.weakKeyWords(c.sessions).source, seconds: 30, fingerGuide: true }),
        goal: () => "97% accuracy or higher over 30 seconds (any speed).",
        check: (r) => r.acc >= 97,
      }],
    },
    {
      id: "S2",
      phase: 2,
      title: "Eyes up & read ahead",
      sub: "Eliminate pauses between words.",
      why: "Skilled typists keep an eye-hand span of 1-2 words (Salthouse, 1986). When you read a word only after arriving at it, your fingers stall before every word while your brain decodes it.",
      how: [
        "Keep your eyes fixed on the word AFTER the one you are typing.",
        "In this exercise, each word masks out as soon as you type its first letter — forcing you to read ahead.",
        "Maintain a calm, continuous rhythm rather than bursting and stopping.",
      ],
      stat(sessions) {
        const r = recent(sessions).filter((s) => s.wordsTyped);
        if (r.length < 2) return null;
        const words = r.reduce((a, s) => a + s.wordsTyped, 0);
        const paused = r.reduce((a, s) => a + (s.hesitations || []).length, 0);
        return words ? `Recently you paused noticeably before ${pct((paused / words) * 100)} of words.` : null;
      },
      steps: [{
        name: "Masked active word",
        make: () => ({ source: RT.sources.randomWords(window.WORDS_200), seconds: 30, hideActive: true }),
        goal: (c) => `95%+ accuracy at ${Math.round(c.avg * 0.9)} WPM or faster (90% of your average).`,
        check: (r, c) => r.acc >= 95 && r.wpm >= c.avg * 0.9,
      }],
    },
    {
      id: "S3",
      phase: 2,
      title: "Rollover overlap",
      sub: "Run fingers in parallel instead of one at a time.",
      why: "In the 136-million-keystroke study (Dhakal et al., CHI 2018), the clearest signature of fast typists was rollover: pressing the next key before releasing the previous one (40-70% of keystrokes among the fastest typists).",
      how: [
        "This drill uses alternating-hand words (like 'their', 'work', 'hand', 'with') where overlap feels natural.",
        "Don't wait for finger 1 to lift before finger 2 lands — let your hands roll like playing piano chords.",
        "Keep your palms quiet over home row so fingers pivot with minimal travel.",
      ],
      stat(sessions) {
        const roll = RT.stats.recentRollover(sessions);
        return roll ? `Your recent rollover rate is ${roll.pct}% (fast-typist zone: 40-70%).` : "Complete a run to see your measured rollover percentage.";
      },
      steps: [{
        name: "Alternating-hand rollover",
        make: () => ({ source: RT.sources.rolloverWords(), seconds: 30 }),
        goal: () => "35%+ rollover overlap with 96%+ accuracy over 30 seconds.",
        check: (r) => r.acc >= 96 && r.rollover && r.rollover.pct != null && r.rollover.pct >= 35,
        explain: (r) => (r.rollover && r.rollover.pct != null && r.rollover.pct < 35
          ? `Measured ${r.rollover.pct}% rollover. Try letting the opposite hand land slightly before releasing the previous key.`
          : null),
      }],
    },
    {
      id: "S4",
      phase: 2,
      title: "Zero stalls",
      sub: "Ease through hard words instead of stopping dead.",
      why: "Your WPM is an average — one 1.2-second freeze costs far more than ten fast seconds gain back. Top typists aren't robotic, but they almost never come to a full stop.",
      how: [
        "Start 10% below your top speed so you always have headroom for awkward words.",
        "When a tricky word enters view, glide through it slightly slower instead of stopping.",
        "Watch the numbered slowdown dips in the graph afterward.",
      ],
      stat(sessions) {
        const r = recent(sessions).filter((s) => s.perSecond && s.perSecond.raw.length >= 10);
        if (r.length < 2) return null;
        const per30 = RT.stats.mean(r.map((s) => (RT.stats.findDips(s.perSecond.raw).length * 30) / s.perSecond.raw.length));
        return `Over your last ${r.length} runs you averaged ${per30.toFixed(1)} stalls per 30 seconds (target: <= 1).`;
      },
      steps: [{
        name: "Steady flow",
        make: () => ({ source: RT.sources.randomWords(window.WORDS_200), seconds: 30 }),
        goal: (c) => `At most 1 slowdown dip, at ${Math.round(c.avg * 0.85)} WPM or faster.`,
        check: (r, c) => r.dips.length <= 1 && r.wpm >= c.avg * 0.85,
      }],
    },
    {
      id: "S5",
      phase: 1,
      title: "Cheap typo recovery",
      sub: "Fix mistakes in under 0.8s with Option/Ctrl + Backspace.",
      why: "A typo rarely costs just one keystroke — most typists type 2-3 more letters, tap Backspace repeatedly, and lose their rhythm. Catching errors immediately and deleting whole words when needed saves 10+ WPM.",
      how: [
        "Notice mistakes via peripheral vision on the letter you just pressed — don't stop to inspect.",
        "If it's 1 letter back: one quick Backspace and keep rolling.",
        "If it's 3+ letters back: hit Option+Backspace (Mac) or Ctrl+Backspace (Windows) to wipe the whole word in one stroke.",
      ],
      stat(sessions) {
        const r = recent(sessions).filter((s) => s.typos && s.typos.fixed);
        if (r.length < 2) return null;
        return `Recently your typos took ${secs(RT.stats.mean(r.map((s) => s.typos.avgMs)))} on average to fix (target <= 0.80s).`;
      },
      steps: [{
        name: "Fast recovery",
        make: () => ({ source: RT.sources.randomWords(window.WORDS_200), seconds: 30 }),
        goal: () => "96%+ accuracy with average typo fix <= 0.80s (or zero typos).",
        check: (r) => r.acc >= 96 && (r.typos.fixed === 0 || r.typos.avgMs <= 800),
      }],
    },
    {
      id: "S6",
      phase: 2,
      title: "Word & suffix chunking",
      sub: "Fire common words as single motor patterns.",
      why: "Cognitive typing studies (Logan & Crump, 2011) show expert typists execute frequent words and suffixes (-ing, -tion, -ed, -ly) as unified motor chunks rather than letter-by-letter commands.",
      how: [
        "This drill mixes the top 100 English words with high-frequency suffixes (-ing, -tion, -ed, -ly, -er, -ment).",
        "Think of each word as one gesture, like signing your name.",
        "Push to 10 WPM above your recent average while staying clean.",
      ],
      stat(sessions) {
        const avg = RT.stats.recentAverage(sessions);
        return avg ? `Recent average: ${Math.round(avg)} WPM -> chunk target: ${Math.round(avg + 10)} WPM.` : null;
      },
      steps: [{
        name: "Chunk bursts",
        make: () => ({ source: RT.sources.commonWords(), seconds: 30 }),
        goal: (c) => `${Math.round(c.avg + 10)} WPM or faster at 96%+ accuracy.`,
        check: (r, c) => r.wpm >= c.avg + 10 && r.acc >= 96,
      }],
    },
    {
      id: "S7",
      phase: 1,
      title: "Opposite-hand Shift",
      sub: "Capitals and punctuation without twisting a hand.",
      why: "Pressing Shift with the same hand as the capital letter forces awkward contortions and destroys rollover. Opposite-hand Shift lets you overlap the Shift press cleanly into the next letter.",
      how: [
        "Left-hand capitals (A, S, T, W, etc.) -> hold Right Shift with your right pinky.",
        "Right-hand capitals (H, J, K, L, M, etc.) -> hold Left Shift with your left pinky.",
        "Treat trailing commas and periods as the final keystroke of the word.",
      ],
      stat(sessions) {
        const r = recent(sessions, 20).filter((s) => s.shift && s.shift.opp + s.shift.same > 0);
        const opp = r.reduce((a, s) => a + s.shift.opp, 0);
        const tot = r.reduce((a, s) => a + s.shift.opp + s.shift.same, 0);
        return tot >= 5 ? `Recently ${opp} of ${tot} capitals (${pct((opp / tot) * 100)}) used the opposite Shift.` : null;
      },
      steps: [{
        name: "Opposite Shift prose",
        make: () => {
          const t = RT.sources.capitalText();
          return { source: RT.sources.textSource(t.text, false), seconds: 0, text: t };
        },
        goal: () => "90%+ opposite-hand Shift with 95%+ accuracy.",
        check: (r) => {
          const tot = r.shift.opp + r.shift.same;
          return r.acc >= 95 && tot > 0 && r.shift.opp / tot >= 0.9;
        },
        explain: (r) => (r.shift.opp + r.shift.same === 0
          ? "No Shift presses detected — use the Shift keys instead of Caps Lock."
          : null),
      }],
    },
    {
      id: "S8",
      phase: 3,
      title: "Quiet hands, posture & alt-fingering",
      sub: "Remove hidden tension and unlock the last 10 WPM.",
      why: "Tight forearms cap top speed and accelerate fatigue. Above 90 WPM, a handful of awkward same-finger bigrams (like 'un', 'gr', 'ed', 'ce', 'my') also become bottlenecks that optional alt-fingering can smooth out.",
      how: [],
      checklist: [
        "Forearms roughly level with the keyboard; wrists hovering lightly rather than planted hard on the desk.",
        "Light actuation: tap just hard enough to register each key — bottoming out hard wastes energy.",
        "Drop your shoulders and unclench your jaw halfway through every session.",
        "Keep sessions short (15-25 min daily) — motor pathways consolidate during sleep, not hour-long grinds.",
        "Optional (90->100+ WPM edge): pick 2-3 stubborn same-finger pairs (e.g., middle+index for 'u-n', or index+middle for 'g-r') and practice them deliberately.",
      ],
      steps: [],
    },
  ];

  const NOT_COUNTED = {
    idle: "Run not counted because typing paused for more than 4 seconds.",
    short: "Run was too short to score.",
  };

  function context() {
    const sessions = RT.store.sessions();
    const avg = RT.stats.recentAverage(sessions) || 55;
    return { sessions, avg };
  }

  function renderList(main) {
    const h = RT.ui.h;
    const passedCount = LABS.filter((l) => RT.store.skill(l.id).done).length;
    main.innerHTML = "";
    main.append(
      h("div", { class: "page-head" },
        h("h1", {}, "Skill Labs"),
        h("p", { class: "ink-2" }, `Eight short labs covering every mechanical and cognitive habit behind 100 WPM (${passedCount}/${LABS.length} passed).`),
      ),
      h("div", { class: "skill-grid" },
        LABS.map((lab, idx) => {
          const done = Boolean(RT.store.skill(lab.id).done);
          return h("a", { class: `skill-card${done ? " done" : ""}`, href: `#/skills/${lab.id}` },
            h("div", { class: "skill-card-top" },
              h("span", { class: "skill-num" }, done ? "\u2713" : String(idx + 1)),
              h("span", { class: "skill-phase" }, `Phase ${lab.phase}`),
            ),
            h("strong", { class: "skill-title" }, lab.title),
            h("p", { class: "skill-sub" }, lab.sub),
            h("span", { class: `skill-status${done ? " done" : ""}` }, done ? "Passed" : "Open lab \u2192"),
          );
        }),
      ),
    );
    RT.app.setActive(null);
  }

  function renderLab(main, id) {
    const h = RT.ui.h;
    const lab = LABS.find((l) => l.id === id);
    if (!lab) { location.hash = "#/practice"; return; }
    const idx = LABS.indexOf(lab);
    const ctx = context();
    main.innerHTML = "";

    const personal = lab.stat ? lab.stat(ctx.sessions) : null;
    const body = h("div", { class: "card lab-brief" },
      h("p", { class: "small" }, h("a", { href: "#/practice" }, "\u2190 Back to Practice & Lessons")),
      h("div", { class: "eyebrow" }, `Lesson ${idx + 1} of ${LABS.length} \u00b7 Phase ${lab.phase}`),
      h("h1", {}, lab.title),
      h("p", {}, lab.why),
      personal ? h("div", { class: "callout" }, personal) : null,
      lab.how.length ? h("div", { class: "lab-how" },
        h("h3", {}, "How to do it"),
        h("ul", {}, lab.how.map((x) => h("li", {}, x))),
      ) : null,
    );
    main.append(body);

    if (lab.checklist) {
      const saved = RT.store.skill(lab.id);
      const checked = new Set(saved.checked || []);
      const statusEl = h("p", { class: "ink-2 small" });
      const updateStatus = () => {
        const all = checked.size === lab.checklist.length;
        RT.store.setSkill(lab.id, { checked: [...checked], done: all });
        statusEl.textContent = all
          ? "\u2713 Checklist complete — lesson passed."
          : `${checked.size} of ${lab.checklist.length} checked.`;
      };
      const list = h("div", { class: "card checklist-card" },
        h("h2", {}, "Practice checklist"),
        h("div", { class: "checklist" }, lab.checklist.map((item, i) => {
          const cb = h("input", {
            type: "checkbox",
            checked: checked.has(i),
            onchange: () => {
              if (cb.checked) checked.add(i); else checked.delete(i);
              updateStatus();
            },
          });
          return h("label", { class: "check-row" }, cb, h("span", {}, item));
        })),
        statusEl,
      );
      updateStatus();
      main.append(list);
      RT.app.setActive(null);
      return;
    }

    const step = lab.steps[0];
    const goalEl = h("p", { class: "ink-2" }, h("strong", {}, "To pass: "), step.goal(ctx));
    const stageHost = h("div");
    const afterHost = h("div");
    main.append(h("div", { class: "lab-exercise" }, h("h2", {}, step.name), goalEl, stageHost, afterHost));

    function startStep() {
      afterHost.innerHTML = "";
      const made = step.make(ctx);
      const eng = RT.engine.mount(stageHost, Object.assign({}, made, {
        onTab: startStep,
        onFinish(r) {
          const invalid = r.idleMs >= 4000 ? "idle" : r.wordsTyped < 5 ? "short" : null;
          const passed = !invalid && step.check(r, ctx);
          if (passed) RT.store.setSkill(lab.id, { done: true, passedAt: Date.now() });
          const saved = RT.app.saveResult(r, { mode: "skill", skillId: lab.id, label: `Lesson: ${lab.title}` });
          const nextLab = LABS[idx + 1];
          const reason = invalid ? NOT_COUNTED[invalid] : (step.explain ? step.explain(r) : null);

          afterHost.innerHTML = "";
          afterHost.append(
            h("div", { class: `verdict ${passed ? "ok" : "warn"}` },
              passed
                ? `\u2713 Passed! ${Math.round(r.wpm)} WPM \u00b7 ${r.acc.toFixed(1)}% accuracy${r.rollover && r.rollover.pct != null ? ` \u00b7 ${r.rollover.pct}% key overlap` : ""}.`
                : reason || `Not passed yet (${Math.round(r.wpm)} WPM, ${r.acc.toFixed(1)}% accuracy). To pass: ${step.goal(ctx)}`),
            h("div", { class: "btn-row" },
              h("button", { class: "btn" + (passed ? "" : " primary"), type: "button", onclick: startStep }, "Try again ", h("kbd", {}, "tab")),
              passed && nextLab ? h("a", { class: "btn primary", href: `#/lesson/${nextLab.id}` }, `Next lesson: ${nextLab.title} \u2192`) : null,
              passed && !nextLab ? h("a", { class: "btn primary", href: "#/today" }, "Back to Today") : null,
            ),
            RT.app.renderResultCard(saved, { compact: true }),
          );
          RT.app.setActive({ onTab: startStep, onEnter: passed && nextLab ? () => { location.hash = `#/lesson/${nextLab.id}`; } : startStep });
        },
      }));
      RT.app.setEngine(eng);
    }

    startStep();
  }

  RT.skills = { LABS, renderList, renderLab };
})();
