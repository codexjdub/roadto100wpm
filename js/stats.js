// Scoring (Monkeytype-compatible), rollover & n-gram telemetry, and 3-phase bottleneck diagnosis.
(function () {
  const RT = (window.RT = window.RT || {});

  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const mean = (a) => (a.length ? sum(a) / a.length : 0);
  function median(a) {
    if (!a.length) return 0;
    const s = [...a].sort((x, y) => x - y);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function stdev(a) {
    const m = mean(a);
    return Math.sqrt(mean(a.map((x) => (x - m) ** 2)));
  }
  // Monkeytype consistency: maps coefficient of variation of per-second speed to 0-100.
  function kogasa(cov) {
    return 100 * (1 - Math.tanh(cov + cov ** 3 / 3 + cov ** 5 / 5));
  }
  const wpmOf = (chars, ms) => (ms > 0 ? chars / 5 / (ms / 60000) : 0);

  function correctChars(words, typed, wi) {
    let n = 0;
    for (let j = 0; j < wi; j++) if (typed[j] === words[j]) n += words[j].length + 1;
    const cur = typed[wi] || "";
    if (wi < words.length && words[wi].startsWith(cur)) n += cur.length;
    return n;
  }

  // Physical hand + 10-finger QWERTY mapping.
  const LEFT_CODES = new Set([
    "Backquote", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5",
    "KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyA", "KeyS", "KeyD", "KeyF", "KeyG",
    "KeyZ", "KeyX", "KeyC", "KeyV", "KeyB",
  ]);
  const RIGHT_CODES = new Set([
    "Digit7", "Digit8", "Digit9", "Digit0", "Minus", "Equal",
    "KeyY", "KeyU", "KeyI", "KeyO", "KeyP", "BracketLeft", "BracketRight", "Backslash",
    "KeyH", "KeyJ", "KeyK", "KeyL", "Semicolon", "Quote", "KeyN", "KeyM", "Comma", "Period", "Slash",
  ]);
  function handOf(code) {
    if (LEFT_CODES.has(code)) return "L";
    if (RIGHT_CODES.has(code)) return "R";
    return null;
  }

  // Character -> finger zone (used by finger guide, rollover hand classification, and QWERTY heatmap).
  const FINGER_MAP = {
    // Left pinky
    "`": "LP", "~": "LP", "1": "LP", "!": "LP", q: "LP", a: "LP", z: "LP",
    // Left ring
    "2": "LR", "@": "LR", w: "LR", s: "LR", x: "LR",
    // Left middle
    "3": "LM", "#": "LM", e: "LM", d: "LM", c: "LM",
    // Left index
    "4": "LI", "$": "LI", "5": "LI", "%": "LI", r: "LI", f: "LI", v: "LI", t: "LI", g: "LI", b: "LI",
    // Right index
    "6": "RI", "^": "RI", "7": "RI", "&": "RI", y: "RI", h: "RI", n: "RI", u: "RI", j: "RI", m: "RI",
    // Right middle
    "8": "RM", "*": "RM", i: "RM", k: "RM", ",": "RM", "<": "RM",
    // Right ring
    "9": "RR", "(": "RR", o: "RR", l: "RR", ".": "RR", ">": "RR",
    // Right pinky
    "0": "RP", ")": "RP", "-": "RP", "_": "RP", "=": "RP", "+": "RP",
    p: "RP", "[": "RP", "{": "RP", "]": "RP", "}": "RP", "\\": "RP", "|": "RP",
    ";": "RP", ":": "RP", "'": "RP", "\"": "RP", "/": "RP", "?": "RP",
    // Thumbs
    " ": "TH",
  };
  const FINGER_LABEL = {
    LP: "Left pinky", LR: "Left ring", LM: "Left middle", LI: "Left index",
    RI: "Right index", RM: "Right middle", RR: "Right ring", RP: "Right pinky",
    TH: "Thumb (space)",
  };
  function fingerOfChar(ch) {
    if (!ch) return null;
    return FINGER_MAP[ch.toLowerCase()] || null;
  }
  function handOfChar(ch) {
    const f = fingerOfChar(ch);
    if (!f || f === "TH") return null;
    return f[0]; // "L" or "R"
  }
  function isAlternatingPair(a, b) {
    const ha = handOfChar(a);
    const hb = handOfChar(b);
    return Boolean(ha && hb && ha !== hb);
  }
  function isSameFingerPair(a, b) {
    const fa = fingerOfChar(a);
    const fb = fingerOfChar(b);
    return Boolean(fa && fb && fa === fb && a.toLowerCase() !== b.toLowerCase());
  }

  const drillWord = (w) => w.toLowerCase().replace(/[^a-z']/g, "").replace(/^'+|'+$/g, "");

  // Stretches of seconds well below the run's median speed.
  function findDips(rawPS) {
    const med = median(rawPS);
    const out = [];
    if (rawPS.length < 4 || med <= 0) return out;
    let s = 0;
    while (s < rawPS.length) {
      if (rawPS[s] < med * 0.65) {
        let low = s;
        let e = s;
        while (e + 1 < rawPS.length && rawPS[e + 1] < med * 0.65) {
          e++;
          if (rawPS[e] < rawPS[low]) low = e;
        }
        out.push({ s, e, low });
        s = e + 1;
      } else s++;
    }
    return out;
  }

  /**
   * Compute full result & telemetry from a recorded test.
   * events: { t, k, w, i, ok, x, sp, bs, sh, hand, roll }
   */
  function compute(rec) {
    const { words, typed, events, wordTimes, durationMs } = rec;
    const last = Math.min(rec.wi, words.length - 1);

    const chars = { correct: 0, incorrect: 0, extra: 0, missed: 0 };
    let wpmChars = 0;
    let rawChars = 0;
    let wordsTyped = 0;
    for (let j = 0; j <= last; j++) {
      const t = typed[j] || "";
      const w = words[j];
      const done = j < last || rec.endedOnSpace;
      if (!done && !t) continue;
      wordsTyped++;
      for (let i = 0; i < Math.min(t.length, w.length); i++) t[i] === w[i] ? chars.correct++ : chars.incorrect++;
      chars.extra += Math.max(0, t.length - w.length);
      if (done) {
        chars.missed += Math.max(0, w.length - t.length);
        if (t === w) wpmChars += w.length + 1;
        rawChars += t.length + 1;
      } else {
        if (w.startsWith(t)) wpmChars += t.length;
        rawChars += t.length;
      }
    }
    const wpm = wpmOf(wpmChars, durationMs);
    const raw = wpmOf(rawChars, durationMs);

    const presses = events.filter((e) => !e.bs);
    const good = presses.filter((e) => e.ok).length;
    const acc = presses.length ? (good / presses.length) * 100 : 0;

    // Per-second speed, errors, word map, and pauses (>= 700ms).
    const n = Math.max(1, Math.ceil(durationMs / 1000));
    const counts = new Array(n).fill(0);
    const errs = new Array(n).fill(0);
    const wordAt = new Array(n).fill(null);
    const tally = Array.from({ length: n }, () => new Map());
    const paused = new Array(n).fill(false);
    let prevT = 0;
    for (const e of events) {
      if (e.t > durationMs) break;
      const b = Math.min(n - 1, Math.floor(e.t / 1000));
      if (e.t - prevT >= 700) {
        for (let k = Math.floor(prevT / 1000); k <= b; k++) paused[k] = true;
      }
      prevT = e.t;
      if (e.bs) continue;
      counts[b]++;
      if (!e.ok) errs[b]++;
      tally[b].set(e.w, (tally[b].get(e.w) || 0) + 1);
    }
    for (let b = 0; b < n; b++) {
      let best = null;
      let bestN = 0;
      for (const [w, c] of tally[b]) if (c > bestN) { best = w; bestN = c; }
      if (best === null) {
        const next = events.find((e) => e.t >= b * 1000 && !e.bs);
        best = next ? next.w : null;
      }
      wordAt[b] = best;
    }
    const lastLen = durationMs - (n - 1) * 1000;
    const rawPS = counts.map((c, b) => (b === n - 1 ? (c * 12 * 1000) / Math.max(lastLen, 1) : c * 12));
    if (n > 1 && lastLen < 500) {
      rawPS[n - 2] = ((counts[n - 2] + counts[n - 1]) * 12 * 1000) / (1000 + lastLen);
      errs[n - 2] += errs[n - 1];
      rawPS.pop();
      errs.pop();
      wordAt.pop();
      paused[n - 2] = paused[n - 2] || paused[n - 1];
    }
    const secs = rawPS.length;
    const wpmPS = [];
    for (let s = 0; s < secs; s++) {
      const snap = rec.snapshots[s];
      wpmPS.push(s === secs - 1 || snap === undefined ? wpm : wpmOf(snap, (s + 1) * 1000));
    }
    const consistency = secs >= 2 && mean(rawPS) > 0 ? kogasa(stdev(rawPS) / mean(rawPS)) : 0;

    // Dips: up to 4 deepest slowdowns with likely cause.
    const dips = findDips(rawPS).map(({ s, e, low }) => {
      const typo = errs.slice(Math.max(0, s - 1), e + 1).some((x) => x > 0);
      const pause = paused.slice(s, e + 1).some(Boolean);
      const wIdx = wordAt[low];
      return {
        s: low,
        value: Math.round(rawPS[low]),
        word: wIdx === null ? "" : words[wIdx],
        cause: typo ? "typo" : pause ? "pause" : "slow",
      };
    });
    dips.sort((a, b) => a.value - b.value);
    dips.splice(4);
    dips.sort((a, b) => a.s - b.s);

    // Bigrams, trigrams, word-boundary pairs, per-key latencies, and rollover.
    const bigrams = {};
    const trigrams = {};
    const boundaries = {};
    const keyStats = {};
    let rollCount = 0;
    let rollTotal = 0;
    let altRollCount = 0;
    let altRollTotal = 0;

    let prev = null;
    let prev2 = null;
    let prevAny = null; // includes space for boundary + rollover tracking

    for (const e of events) {
      if (e.t > durationMs) break;
      if (e.bs) { prev = null; prev2 = null; prevAny = null; continue; }

      // Rollover: sequential distinct keys within active typing (< 700ms gap).
      if (prevAny && !e.x && !prevAny.x) {
        const dtAll = e.t - prevAny.t;
        const distinct = (e.k || "").toLowerCase() !== (prevAny.k || "").toLowerCase();
        if (distinct && dtAll >= 0 && dtAll < 700 && e.roll !== undefined) {
          rollTotal++;
          if (e.roll) rollCount++;
          if (isAlternatingPair(prevAny.k, e.k)) {
            altRollTotal++;
            if (e.roll) altRollCount++;
          }
        }
      }

      // Space boundary transitions (letter->space and space->letter).
      if (e.sp) {
        if (prevAny && !prevAny.sp && !prevAny.x && prevAny.ok) {
          const ch = (prevAny.k || "").toLowerCase();
          if (/^[a-z]$/.test(ch)) {
            const dt = e.t - prevAny.t;
            if (dt > 0 && dt < 1500) {
              const b = (boundaries[ch + "_"] = boundaries[ch + "_"] || [0, 0, 0]);
              b[0] += dt; b[1]++;
            }
          }
        }
        prev = null;
        prev2 = null;
        prevAny = e;
        continue;
      }

      if (e.x) { prev = null; prev2 = null; prevAny = null; continue; }

      // Per-key stats for QWERTY weakness heatmap.
      const w = words[e.w] || "";
      const exp = (w[e.i] || "").toLowerCase();
      if (/^[a-z]$/.test(exp)) {
        const ks = (keyStats[exp] = keyStats[exp] || [0, 0, 0]);
        if (!e.ok) ks[2]++;
        else if (prevAny && prevAny.ok) {
          const dt = e.t - prevAny.t;
          if (dt > 0 && dt < 1500) { ks[0] += dt; ks[1]++; }
        }
      }

      // Space -> first letter boundary.
      if (e.i === 0 && prevAny && prevAny.sp && /^[a-z]$/.test(exp)) {
        const b = (boundaries["_" + exp] = boundaries["_" + exp] || [0, 0, 0]);
        if (!e.ok) b[2]++;
        else {
          const dt = e.t - prevAny.t;
          if (dt > 0 && dt < 1500) { b[0] += dt; b[1]++; }
        }
      }

      // In-word bigrams.
      if (e.i > 0) {
        const a = (w[e.i - 1] || "").toLowerCase();
        const b = (w[e.i] || "").toLowerCase();
        if (/^[a-z]$/.test(a) && /^[a-z]$/.test(b)) {
          const rec2 = (bigrams[a + b] = bigrams[a + b] || [0, 0, 0]);
          if (!e.ok) rec2[2]++;
          else if (prev && prev.ok && prev.w === e.w && prev.i === e.i - 1) {
            const dt = e.t - prev.t;
            if (dt > 0 && dt < 1500) { rec2[0] += dt; rec2[1]++; }
          }
        }
      }

      // In-word trigrams.
      if (e.i > 1) {
        const a = (w[e.i - 2] || "").toLowerCase();
        const b = (w[e.i - 1] || "").toLowerCase();
        const c = (w[e.i] || "").toLowerCase();
        if (/^[a-z]$/.test(a) && /^[a-z]$/.test(b) && /^[a-z]$/.test(c)) {
          const rec3 = (trigrams[a + b + c] = trigrams[a + b + c] || [0, 0, 0]);
          if (!e.ok) rec3[2]++;
          else if (prev && prev2 && prev.ok && prev2.ok && prev.w === e.w && prev2.w === e.w && prev.i === e.i - 1 && prev2.i === e.i - 2) {
            const dt = e.t - prev2.t;
            if (dt > 0 && dt < 2400) { rec3[0] += dt; rec3[1]++; }
          }
        }
      }

      prev2 = prev;
      prev = e;
      prevAny = e;
    }

    const rollover = {
      count: rollCount,
      total: rollTotal,
      pct: rollTotal ? Math.round((rollCount / rollTotal) * 100) : null,
      altCount: altRollCount,
      altTotal: altRollTotal,
      altPct: altRollTotal ? Math.round((altRollCount / altRollTotal) * 100) : null,
    };

    // Words: pre-word pauses (hesitations) and slow words.
    const backs = new Map();
    let wholeWordUsed = 0;
    for (const e of events) {
      if (e.bs) {
        backs.set(e.w, (backs.get(e.w) || 0) + 1);
        if (e.bs === 2) wholeWordUsed++;
      }
    }
    const gaps = [];
    const perChar = [];
    for (let j = 0; j <= last; j++) {
      const wt = wordTimes[j];
      if (!wt || wt.end == null) continue;
      if (j > 0 && wordTimes[j - 1] && wordTimes[j - 1].end != null) {
        const g = wt.start - wordTimes[j - 1].end;
        if (g >= 0) gaps.push({ j, g });
      }
      if (typed[j] === words[j] && words[j].length >= 2 && !backs.get(j)) {
        perChar.push({ j, ms: (wt.end - wt.start) / words[j].length });
      }
    }
    const medGap = median(gaps.map((x) => x.g));
    const medPerChar = median(perChar.map((x) => x.ms));
    const uniq = (arr) => [...new Set(arr.filter((w) => w.length >= 2))];
    const hesitations = uniq(gaps.filter((x) => x.g > Math.max(medGap * 1.5, 300)).map((x) => drillWord(words[x.j])));
    const slowWords = uniq(perChar.filter((x) => words[x.j].length >= 3 && x.ms > medPerChar * 1.5).map((x) => drillWord(words[x.j])));

    // Typo recovery stats.
    const typos = rec.typos.filter((t) => t.t <= durationMs);
    const fixed = typos.filter((t) => t.ms != null);
    const typoStats = {
      n: typos.length,
      fixed: fixed.length,
      totalMs: Math.round(sum(fixed.map((t) => t.ms))),
      avgMs: fixed.length ? Math.round(mean(fixed.map((t) => t.ms))) : 0,
      wholeWordUsed,
    };

    // Shift discipline.
    const shift = { opp: 0, same: 0 };
    for (const e of events) {
      if (!e.sh || !e.hand) continue;
      e.sh === e.hand ? shift.same++ : shift.opp++;
    }

    return {
      wpm, raw, acc, consistency, durationMs,
      chars,
      perSecond: {
        raw: rawPS.map((x) => Math.round(x)),
        wpm: wpmPS.map((x) => Math.round(x * 10) / 10),
        err: errs,
        word: wordAt.map((w) => (w === null ? "" : words[w])),
      },
      dips,
      rollover,
      bigrams,
      trigrams,
      boundaries,
      keyStats,
      hesitations,
      slowWords,
      medGapMs: Math.round(medGap),
      medPerCharMs: Math.round(medPerChar),
      typos: typoStats,
      shift,
      wordsTyped,
    };
  }

  // ------------------------------------------------------- history aggregation

  function aggregateMap(sessions, field, minCount, recentN) {
    const tot = {};
    for (const s of sessions.slice(-recentN)) {
      const m = s[field];
      if (!m) continue;
      for (const [k, v] of Object.entries(m)) {
        const t = (tot[k] = tot[k] || [0, 0, 0]);
        t[0] += v[0]; t[1] += v[1]; t[2] += v[2];
      }
    }
    const rows = [];
    for (const [key, [ms, count, errs]] of Object.entries(tot)) {
      if (count < minCount) continue;
      const avgMs = ms / count;
      const errRate = errs / (count + errs);
      rows.push({ key, avgMs, count, errs, errRate, score: avgMs * (1 + errRate * 3) });
    }
    rows.sort((a, b) => b.score - a.score);
    return rows;
  }

  function weakBigrams(sessions, minCount = 5) {
    return aggregateMap(sessions, "bigrams", minCount, 60).map((r) => ({
      bg: r.key,
      avgMs: r.avgMs,
      count: r.count,
      errs: r.errs,
      errRate: r.errRate,
      sameFinger: isSameFingerPair(r.key[0], r.key[1]),
      score: r.score,
    }));
  }

  function weakTrigrams(sessions, minCount = 4) {
    return aggregateMap(sessions, "trigrams", minCount, 60).map((r) => ({
      tg: r.key,
      avgMs: r.avgMs,
      count: r.count,
      errs: r.errs,
      errRate: r.errRate,
      score: r.score,
    }));
  }

  function weakKeys(sessions, minCount = 5) {
    const map = {};
    for (const r of aggregateMap(sessions, "keyStats", minCount, 60)) {
      map[r.key] = {
        key: r.key,
        finger: fingerOfChar(r.key),
        avgMs: Math.round(r.avgMs),
        count: r.count,
        errs: r.errs,
        errRate: r.errRate,
        score: r.score,
      };
    }
    return map;
  }

  function troubleWords(sessions, limit = 20) {
    const tally = new Map();
    const recent = sessions.slice(-40);
    recent.forEach((s, idx) => {
      const weight = 0.5 + (idx + 1) / recent.length;
      for (const w of s.hesitations || []) tally.set(w, (tally.get(w) || 0) + weight);
      for (const w of s.slowWords || []) tally.set(w, (tally.get(w) || 0) + weight * 0.7);
    });
    return [...tally.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([word, score]) => ({ word, score }));
  }

  function recentAverage(sessions, n = 10) {
    const r = sessions.filter((s) => s.durationMs >= 10000 && s.mode !== "skill").slice(-n);
    return r.length ? mean(r.map((s) => s.wpm)) : 0;
  }

  function recentAccuracy(sessions, n = 10) {
    const r = sessions.filter((s) => s.durationMs >= 10000 && s.mode !== "skill").slice(-n);
    return r.length ? mean(r.map((s) => s.acc)) : 0;
  }

  function recentRollover(sessions, n = 10) {
    const r = sessions.filter((s) => s.durationMs >= 10000 && s.rollover && s.rollover.pct != null && s.rollover.total >= 15).slice(-n);
    if (!r.length) return null;
    return {
      pct: Math.round(mean(r.map((s) => s.rollover.pct))),
      altPct: r.some((s) => s.rollover.altPct != null)
        ? Math.round(mean(r.filter((s) => s.rollover.altPct != null).map((s) => s.rollover.altPct)))
        : null,
      runs: r.length,
    };
  }

  function timingBaseline(sessions) {
    const r = sessions.filter((s) => s.medGapMs && s.medPerCharMs).slice(-20);
    if (!r.length) return null;
    return { gapMs: median(r.map((s) => s.medGapMs)), perCharMs: median(r.map((s) => s.medPerCharMs)) };
  }

  // ---------------------------------------------- 3-phase placement & diagnosis

  const PHASES = [
    {
      id: 1,
      short: "Phase 1",
      name: "Mechanics & Zero Looking",
      range: "Foundation -> 60 WPM @ 97%+ acc",
      focus: "Lock one finger per key, keep eyes on screen, opposite-hand Shift, and 98% accuracy.",
      graduate: "Average 58+ WPM with 96%+ accuracy (and 75%+ opposite-hand Shift).",
    },
    {
      id: 2,
      short: "Phase 2",
      name: "Rollover, Chunking & Flow",
      range: "60 -> 85 WPM @ 97%+ acc",
      focus: "Overlap keystrokes (40-70% rollover), read 1 word ahead, eliminate pauses, and chunk common words.",
      graduate: "Average 82+ WPM, 96.5%+ accuracy, and 35%+ rollover overlap.",
    },
    {
      id: 3,
      short: "Phase 3",
      name: "Breaking the Plateau to 100 WPM",
      range: "85 -> 100+ WPM @ 97%+ acc",
      focus: "Push/clean intervals with a pace caret, broader vocabulary (1,200 words + real prose), and weak-pair refinement.",
      graduate: "Hit 100 WPM on a 60s test at 97%+ accuracy and 85+ WPM on real prose.",
    },
  ];

  function diagnose(sessions, phaseOverride) {
    const core = sessions.filter((s) => s.mode !== "skill" && s.durationMs >= 10000);
    const avgWpm = recentAverage(core, 10);
    const avgAcc = recentAccuracy(core, 10);
    const roll = recentRollover(core, 10);

    // Pause rate across recent runs.
    const recent10 = core.slice(-10);
    const wordsTotal = sum(recent10.map((s) => s.wordsTyped || 0));
    const pauseCount = sum(recent10.map((s) => (s.hesitations || []).length));
    const pausePct = wordsTotal >= 20 ? Math.round((pauseCount / wordsTotal) * 100) : null;

    // Typo recovery latency.
    const typoRuns = recent10.filter((s) => s.typos && s.typos.fixed > 0);
    const avgTypoMs = typoRuns.length >= 2 ? Math.round(mean(typoRuns.map((s) => s.typos.avgMs))) : null;

    // Shift discipline.
    const shiftRuns = core.slice(-20).filter((s) => s.shift && s.shift.opp + s.shift.same > 0);
    const oppShift = sum(shiftRuns.map((s) => s.shift.opp));
    const totalShift = sum(shiftRuns.map((s) => s.shift.opp + s.shift.same));
    const oppShiftPct = totalShift >= 6 ? Math.round((oppShift / totalShift) * 100) : null;

    // Dips per 30s.
    const dipRuns = recent10.filter((s) => s.perSecond && s.perSecond.raw && s.perSecond.raw.length >= 10);
    const dipsPer30 = dipRuns.length >= 2
      ? mean(dipRuns.map((s) => (findDips(s.perSecond.raw).length * 30) / s.perSecond.raw.length))
      : null;

    // Prose vs word test gap.
    const wordRuns = core.filter((s) => s.mode === "words").slice(-8);
    const proseRuns = core.filter((s) => s.mode === "text").slice(-8);
    const wordWpm = wordRuns.length >= 2 ? mean(wordRuns.map((s) => s.wpm)) : null;
    const proseWpm = proseRuns.length >= 2 ? mean(proseRuns.map((s) => s.wpm)) : null;

    // Automatic phase placement.
    let autoPhase = 1;
    if (core.length > 0) {
      const p1Done = avgWpm >= 58 && avgAcc >= 95.5 && (oppShiftPct === null || oppShiftPct >= 75);
      const p2Done = p1Done && avgWpm >= 82 && avgAcc >= 96.5 && (roll === null || roll.pct >= 32);
      autoPhase = p2Done ? 3 : p1Done ? 2 : 1;
    }
    const phaseId = (phaseOverride === 1 || phaseOverride === 2 || phaseOverride === 3) ? phaseOverride : autoPhase;
    const phase = PHASES[phaseId - 1];

    // Pick single #1 bottleneck to focus on this week.
    let bottleneck = null;
    if (core.length === 0) {
      bottleneck = {
        id: "baseline",
        title: "Measure your starting speed",
        detail: "Take one 60-second test so we can build your personalized plan and find what slows you down.",
        cta: "Take 60s baseline",
        href: "#/today",
      };
    } else if (avgAcc < 95.5) {
      bottleneck = {
        id: "accuracy",
        title: `Accuracy is ${avgAcc.toFixed(1)}% (aim for 97%+)`,
        detail: "Each mistake costs 5-10 keystrokes of rhythm. Slow down 10% and make sure each letter uses the same finger.",
        cta: "Start Finger Ownership lesson",
        href: "#/lesson/S1",
      };
    } else if (pausePct !== null && pausePct >= 18) {
      bottleneck = {
        id: "readahead",
        title: `You pause before ${pausePct}% of words`,
        detail: "Your fingers are waiting for your eyes. Practice reading one word ahead with the current word hidden.",
        cta: "Practice Read-Ahead",
        href: "#/lesson/S2",
      };
    } else if (roll && roll.pct < 35 && avgWpm >= 55) {
      bottleneck = {
        id: "rollover",
        title: `Key overlap is ${roll.pct}% (fast typists hit 40-70%)`,
        detail: "You lift each finger before pressing the next key. Practice letting the next finger land slightly sooner.",
        cta: "Practice Key Overlap",
        href: "#/lesson/S3",
      };
    } else if (avgTypoMs !== null && avgTypoMs > 850) {
      bottleneck = {
        id: "typos",
        title: `Fixing typos takes ${(avgTypoMs / 1000).toFixed(2)}s each (aim <= 0.8s)`,
        detail: "Catch mistakes sooner and use Option/Ctrl + Backspace to delete a whole word in one press.",
        cta: "Practice Quick Fixes",
        href: "#/lesson/S5",
      };
    } else if (oppShiftPct !== null && oppShiftPct < 85) {
      bottleneck = {
        id: "shift",
        title: `Opposite-hand Shift is ${oppShiftPct}% (aim 90%+)`,
        detail: "Pressing Shift with the same hand as the capital letter twists your hand and breaks flow.",
        cta: "Practice Opposite Shift",
        href: "#/lesson/S7",
      };
    } else if (dipsPer30 !== null && dipsPer30 > 1.6) {
      bottleneck = {
        id: "stalls",
        title: `${dipsPer30.toFixed(1)} full slowdowns every 30 seconds`,
        detail: "Stopping dead pulls your average way down. Slow down slightly through hard words instead of stopping.",
        cta: "Practice Zero Stalls",
        href: "#/lesson/S4",
      };
    } else if (wordWpm !== null && proseWpm !== null && wordWpm - proseWpm >= 15) {
      bottleneck = {
        id: "prose",
        title: `Real sentences lag by ${Math.round(wordWpm - proseWpm)} WPM`,
        detail: "Your common-word speed is ahead of full sentences. Spend extra runs typing real paragraphs.",
        cta: "Practice Real Sentences",
        href: "#/practice/text",
      };
    } else {
      const wb = weakBigrams(core, 4).slice(0, 4);
      bottleneck = {
        id: "bigrams",
        title: wb.length ? `Slowest letter pairs: ${wb.map((x) => x.bg).join(", ")}` : "Keep building speed with daily runs",
        detail: wb.length
          ? "Drilling your slowest letter pairs removes the last hesitations between 80 and 100 WPM."
          : "Your mechanics look solid. Keep doing daily fast-and-clean runs to push your ceiling to 100 WPM.",
        cta: wb.length ? "Drill Slowest Pairs" : "Start Today's Routine",
        href: wb.length ? "#/practice/pairs" : "#/session",
      };
    }

    return {
      phase,
      autoPhase,
      isOverridden: phaseOverride === 1 || phaseOverride === 2 || phaseOverride === 3,
      avgWpm,
      avgAcc,
      roll,
      pausePct,
      avgTypoMs,
      oppShiftPct,
      dipsPer30,
      wordWpm,
      proseWpm,
      bottleneck,
      runs: core.length,
    };
  }

  RT.stats = {
    mean, median, stdev, kogasa, wpmOf, correctChars,
    handOf, fingerOfChar, handOfChar, isAlternatingPair, isSameFingerPair, FINGER_LABEL,
    drillWord, findDips, compute,
    weakBigrams, weakTrigrams, weakKeys, troubleWords,
    recentAverage, recentAccuracy, recentRollover, timingBaseline,
    PHASES, diagnose,
  };
})();
