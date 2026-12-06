// Word sources, prose selectors, rollover flow drills, weak-pair/trigram drills, and trouble-word mastery.
(function () {
  const RT = (window.RT = window.RT || {});

  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function normalize(text) {
    return text
      .replace(/[\u2018\u2019\u201a\u201b]/g, "'")
      .replace(/[\u201c\u201d\u201e]/g, '"')
      .replace(/\u2014/g, " - ")
      .replace(/[\u2010-\u2013\u2212]/g, "-")
      .replace(/\u2026/g, "...")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\x20-\x7e\s]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function simplify(text) {
    return text.toLowerCase().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim();
  }

  const toWords = (text) => text.split(" ").filter(Boolean);

  // ----------------------------------------------------------- word lists

  function randomWords(list) {
    let prev = "";
    const take = (n) => {
      const out = [];
      while (out.length < n) {
        const w = pick(list);
        if (w !== prev) { out.push(w); prev = w; }
      }
      return out;
    };
    return { initial: () => take(80), more: take };
  }

  // Progressive vocabulary blend: at <85 WPM uses top 200; above 85 WPM blends in WORDS_LARGE.
  function progressiveWords(avgWpm) {
    if (!avgWpm || avgWpm < 85) return randomWords(window.WORDS_200);
    const largeRatio = avgWpm >= 95 ? 0.65 : 0.4;
    let prev = "";
    const take = (n) => {
      const out = [];
      while (out.length < n) {
        const w = Math.random() < largeRatio ? pick(window.WORDS_LARGE) : pick(window.WORDS_200);
        if (w !== prev) { out.push(w); prev = w; }
      }
      return out;
    };
    return { initial: () => take(80), more: take };
  }

  // ----------------------------------------------------------------- texts

  const KINDS = {
    quote: (t) => t.words <= 40,
    paragraph: (t) => t.words > 40 && t.words <= 130,
    long: (t) => t.words > 130,
  };
  const recentTexts = [];

  function themes() {
    const seen = new Set();
    for (const t of window.TEXTS) t.themes.forEach((x) => seen.add(x));
    return [...seen].sort();
  }

  function chooseText(length, theme, minWords = 0) {
    let pool = window.TEXTS.filter((t) => KINDS[length](t) && t.words >= minWords && (theme === "all" || t.themes.includes(theme)));
    if (!pool.length) pool = window.TEXTS.filter((t) => KINDS[length](t));
    const fresh = pool.filter((t) => !recentTexts.includes(t.id));
    const t = pick(fresh.length ? fresh : pool);
    recentTexts.push(t.id);
    if (recentTexts.length > 15) recentTexts.shift();
    return t;
  }

  function textSource(text, simplified) {
    const words = toWords(simplified ? simplify(text) : text);
    return { initial: () => words };
  }

  // ---------------------------------------------------- rollover flow drill

  // Words with high hand alternation (L-R-L-R...) so overlapping keystrokes feel natural.
  function alternationRatio(word) {
    if (word.length < 3) return 0;
    let alt = 0;
    let pairs = 0;
    for (let i = 0; i < word.length - 1; i++) {
      pairs++;
      if (RT.stats.isAlternatingPair(word[i], word[i + 1])) alt++;
    }
    return pairs ? alt / pairs : 0;
  }

  function rolloverWords() {
    const pool = window.WORDS_LARGE.filter((w) => w.length >= 3 && w.length <= 8 && alternationRatio(w) >= 0.72);
    const list = pool.length >= 40 ? pool : window.WORDS_200;
    return randomWords(list);
  }

  // ------------------------------------------------ weak bigrams & trigrams

  const DEFAULT_BIGRAMS = ["ed", "de", "ce", "un", "my", "br", "gr", "ft", "ny", "lo", "ol", "ki", "sw", "rt", "tr"];
  const DEFAULT_TRIGRAMS = ["the", "ing", "and", "ion", "ent", "for", "tha", "ter", "ere", "her", "hat", "his"];

  function weakPairList(sessions, kind = "bigrams") {
    if (kind === "trigrams") {
      const rows = RT.stats.weakTrigrams(sessions);
      if (rows.length < 10) return { items: DEFAULT_TRIGRAMS.slice(0, 8), fromHistory: false, kind };
      return { items: rows.slice(0, 8).map((r) => r.tg), fromHistory: true, rows: rows.slice(0, 8), kind };
    }
    const rows = RT.stats.weakBigrams(sessions);
    if (rows.length < 16) return { items: DEFAULT_BIGRAMS.slice(0, 8), fromHistory: false, kind };
    return { items: rows.slice(0, 8).map((r) => r.bg), fromHistory: true, rows: rows.slice(0, 8), kind };
  }

  function countMatches(text, items) {
    const s = text.toLowerCase();
    let n = 0;
    for (const it of items) {
      let idx = s.indexOf(it);
      while (idx !== -1) {
        n++;
        idx = s.indexOf(it, idx + 1);
      }
    }
    return n;
  }

  function pairWords(items) {
    const scored = window.WORDS_LARGE.map((w) => ({ w, n: countMatches(w, items) })).filter((x) => x.n > 0);
    const weighted = [];
    for (const x of scored) for (let k = 0; k < x.n; k++) weighted.push(x.w);
    let prev = "";
    const take = (n) => {
      const out = [];
      while (out.length < n) {
        const w = Math.random() < 0.78 && weighted.length ? pick(weighted) : pick(window.WORDS_200);
        if (w !== prev) { out.push(w); prev = w; }
      }
      return out;
    };
    return { initial: () => take(80), more: take };
  }

  function pairText(items) {
    const ranked = window.TEXTS
      .filter((t) => t.words <= 130)
      .map((t) => ({ t, score: countMatches(t.text, items) / t.text.length }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 12);
    return pick(ranked).t;
  }

  // --------------------------------------------------- finger-zone warm-up

  // Targets weakest individual keys from history (or home/pinky stretch keys by default).
  function weakKeyWords(sessions) {
    const map = RT.stats.weakKeys(sessions, 4);
    const ranked = Object.values(map).sort((a, b) => b.score - a.score).slice(0, 6).map((x) => x.key);
    const keys = ranked.length >= 3 ? ranked : ["p", "q", "b", "c", "v", "w"];
    const scored = window.WORDS_LARGE.filter((w) => keys.some((k) => w.includes(k)));
    const list = scored.length >= 40 ? scored : window.WORDS_200;
    return { keys, fromHistory: ranked.length >= 3, source: randomWords(list) };
  }

  // -------------------------------------------------------- trouble words

  function troubleDrill(words, baseline) {
    const need = 2;
    const fresh = () => new Map(words.map((w) => [w, 0]));
    let pool = fresh();
    const total = pool.size;
    const gapLimit = baseline ? Math.max(baseline.gapMs * 1.3, 250) : 450;
    const charLimit = baseline ? baseline.perCharMs * 1.25 : 260;
    let prev = "";
    const take = (n) => {
      const out = [];
      const left = [...pool.keys()];
      if (!left.length) return out;
      while (out.length < n) {
        const w = left.length === 1 ? left[0] : pick(left.filter((x) => x !== prev));
        out.push(w);
        prev = w;
      }
      return out;
    };
    return {
      initial: () => take(30),
      more: take,
      onWord(info) {
        const w = RT.stats.drillWord(info.word);
        if (!pool.has(w)) return;
        const smooth = info.correct && (info.gapMs === null || info.gapMs <= gapLimit) && info.perCharMs <= charLimit;
        const n = smooth ? pool.get(w) + 1 : 0;
        if (n >= need) pool.delete(w); else pool.set(w, n);
      },
      done: () => pool.size === 0,
      status: () => `${total - pool.size}/${total} cleared`,
      remaining: () => [...pool.keys()],
      reset() {
        pool = fresh();
        prev = "";
      },
    };
  }

  // ---------------------------------------------------------- skill sources

  const CHUNK_WORDS = () => window.WORDS_LARGE.filter((w) => /(ing|tion|ed|ly|er|ment)$/.test(w) && w.length <= 9);

  function commonWords() {
    return randomWords(window.WORDS_200.slice(0, 100).concat(shuffle(CHUNK_WORDS()).slice(0, 60)));
  }

  function capitalText() {
    const ranked = window.TEXTS
      .filter((t) => t.words >= 25 && t.words <= 90)
      .map((t) => ({ t, caps: (t.text.match(/[A-Z]/g) || []).length / t.words }))
      .sort((a, b) => b.caps - a.caps)
      .slice(0, 15);
    return pick(ranked).t;
  }

  RT.sources = {
    normalize, simplify, toWords, themes, chooseText, textSource,
    randomWords, progressiveWords, rolloverWords,
    weakPairList, pairWords, pairText, weakKeyWords, troubleDrill,
    commonWords, capitalText, KINDS,
  };
})();
