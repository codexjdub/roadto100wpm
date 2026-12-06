// Clean SVG charts: per-second speed + slowdown dips, trajectory toward 100 WPM,
// interactive QWERTY weakness heatmap, and monthly activity calendar.
(function () {
  const RT = (window.RT = window.RT || {});
  const NS = "http://www.w3.org/2000/svg";

  function svgEl(tag, attrs = {}, text) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v != null) el.setAttribute(k, String(v));
    }
    if (text !== undefined) el.textContent = String(text);
    return el;
  }

  // ------------------------------------------------ per-second result chart

  function runChart(perSecond, dips = []) {
    const raw = perSecond && perSecond.raw ? perSecond.raw : [];
    const wpm = perSecond && perSecond.wpm ? perSecond.wpm : [];
    const err = perSecond && perSecond.err ? perSecond.err : [];
    const n = raw.length;
    if (n < 2) return null;

    const W = 720;
    const H = 195;
    const P = { t: 18, r: 18, b: 28, l: 38 };
    const iw = W - P.l - P.r;
    const ih = H - P.t - P.b;
    const maxVal = Math.max(60, Math.ceil((Math.max(...raw, ...wpm) + 12) / 20) * 20);

    const xOf = (i) => P.l + (i / (n - 1)) * iw;
    const yOf = (v) => P.t + ih - (Math.max(0, Math.min(maxVal, v)) / maxVal) * ih;

    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart-svg", role: "img", "aria-label": "Speed per second graph" });

    // Horizontal grid lines.
    const step = maxVal <= 100 ? 20 : maxVal <= 160 ? 40 : 50;
    for (let v = 0; v <= maxVal; v += step) {
      const y = yOf(v);
      svg.append(
        svgEl("line", { x1: P.l, y1: y, x2: W - P.r, y2: y, class: "c-grid" }),
        svgEl("text", { x: P.l - 8, y: y + 4, "text-anchor": "end", class: "c-axis" }, v),
      );
    }

    // X-axis labels.
    const xStep = n <= 16 ? 2 : n <= 35 ? 5 : 10;
    for (let i = 0; i < n; i += xStep) {
      svg.append(svgEl("text", { x: xOf(i), y: H - 8, "text-anchor": "middle", class: "c-axis" }, `${i + 1}s`));
    }

    // Raw speed area + line.
    const rawPts = raw.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(" ");
    svg.append(svgEl("polyline", { points: rawPts, class: "c-line-raw" }));

    // Net WPM line.
    const wpmPts = wpm.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(" ");
    svg.append(svgEl("polyline", { points: wpmPts, class: "c-line-wpm" }));

    // Error marks along top.
    err.forEach((e, i) => {
      if (e > 0) {
        svg.append(svgEl("circle", { cx: xOf(i), cy: yOf(raw[i]), r: 3.2, class: "c-dot-err" }));
      }
    });

    // Numbered dip callouts.
    dips.forEach((d, idx) => {
      if (d.s >= n) return;
      const cx = xOf(d.s);
      const cy = yOf(raw[d.s]);
      svg.append(
        svgEl("circle", { cx, cy, r: 8.5, class: "c-dip-bg" }),
        svgEl("text", { x: cx, y: cy + 3.5, "text-anchor": "middle", class: "c-dip-num" }, idx + 1),
      );
    });

    return svg;
  }

  // ---------------------------------------------- progress trajectory chart

  function trajectoryChart(points, metric) {
    if (!points.length) return null;
    const W = 760;
    const H = 225;
    const P = { t: 20, r: 22, b: 30, l: 42 };
    const iw = W - P.l - P.r;
    const ih = H - P.t - P.b;

    const vals = points.map((p) => p.value);
    const isWpm = metric === "wpm";
    const isPct = metric === "acc" || metric === "rollover" || metric === "consistency";
    const minVal = isPct ? (metric === "acc" ? Math.max(70, Math.floor(Math.min(...vals) / 5) * 5 - 5) : 0) : 0;
    const maxVal = isPct
      ? 100
      : Math.max(110, Math.ceil((Math.max(...vals, 100) + 10) / 20) * 20);

    const xOf = (i) => (points.length === 1 ? P.l + iw / 2 : P.l + (i / (points.length - 1)) * iw);
    const yOf = (v) => P.t + ih - ((Math.max(minVal, Math.min(maxVal, v)) - minVal) / Math.max(1, maxVal - minVal)) * ih;

    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart-svg", role: "img", "aria-label": `${metric} over time` });

    // Grid lines.
    const ticks = 4;
    for (let k = 0; k <= ticks; k++) {
      const v = minVal + ((maxVal - minVal) * k) / ticks;
      const y = yOf(v);
      svg.append(
        svgEl("line", { x1: P.l, y1: y, x2: W - P.r, y2: y, class: "c-grid" }),
        svgEl("text", { x: P.l - 8, y: y + 4, "text-anchor": "end", class: "c-axis" }, isPct ? `${Math.round(v)}%` : Math.round(v)),
      );
    }

    // Target reference band/line.
    if (isWpm) {
      const y100 = yOf(100);
      svg.append(
        svgEl("line", { x1: P.l, y1: y100, x2: W - P.r, y2: y100, class: "c-goal" }),
        svgEl("text", { x: W - P.r, y: y100 - 5, "text-anchor": "end", class: "c-goal-lbl" }, "100 WPM goal"),
      );
    } else if (metric === "rollover") {
      const y40 = yOf(40);
      const y70 = yOf(70);
      svg.append(
        svgEl("rect", { x: P.l, y: y70, width: iw, height: Math.max(1, y40 - y70), class: "c-zone" }),
        svgEl("text", { x: W - P.r - 4, y: y70 + 13, "text-anchor": "end", class: "c-goal-lbl" }, "Fast typist zone (40-70%)"),
      );
    } else if (metric === "acc") {
      const y97 = yOf(97);
      svg.append(
        svgEl("line", { x1: P.l, y1: y97, x2: W - P.r, y2: y97, class: "c-goal" }),
        svgEl("text", { x: W - P.r, y: y97 - 5, "text-anchor": "end", class: "c-goal-lbl" }, "97% target"),
      );
    }

    // Data line & points.
    if (points.length >= 2) {
      const pts = points.map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.value).toFixed(1)}`).join(" ");
      svg.append(svgEl("polyline", { points: pts, class: "c-line-wpm" }));
    }
    points.forEach((p, i) => {
      svg.append(svgEl("circle", { cx: xOf(i), cy: yOf(p.value), r: points.length > 25 ? 2.8 : 4, class: "c-dot-main" }));
    });

    // Sparse date labels.
    const labelCount = Math.min(points.length, 6);
    for (let k = 0; k < labelCount; k++) {
      const idx = labelCount === 1 ? 0 : Math.round((k * (points.length - 1)) / (labelCount - 1));
      svg.append(svgEl("text", { x: xOf(idx), y: H - 8, "text-anchor": "middle", class: "c-axis" }, points[idx].label));
    }

    return svg;
  }

  // ------------------------------------------------ QWERTY weakness heatmap

  const ROWS = [
    ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
    ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
    ["z", "x", "c", "v", "b", "n", "m"],
  ];

  function qwertyHeatmap(weakKeyMap) {
    const h = RT.ui.h;
    const vals = Object.values(weakKeyMap || {});
    const scores = vals.map((x) => x.score);
    const minS = scores.length ? Math.min(...scores) : 0;
    const maxS = scores.length ? Math.max(...scores) : 1;
    const detail = h("div", { class: "kb-detail muted" },
      vals.length ? "Hover or tap any key to inspect speed, accuracy, and finger assignment." : "Complete a few runs to populate your per-key heatmap.");

    const rows = ROWS.map((row, rIdx) => h("div", { class: `kb-row row-${rIdx}` },
      row.map((k) => {
        const info = weakKeyMap && weakKeyMap[k];
        let tier = "empty";
        if (info) {
          const norm = maxS > minS ? (info.score - minS) / (maxS - minS) : 0.3;
          tier = norm >= 0.72 ? "hot" : norm >= 0.42 ? "warm" : "cool";
        }
        const home = k === "f" || k === "j" ? " home" : "";
        const inspect = () => {
          const finger = RT.stats.FINGER_LABEL[RT.stats.fingerOfChar(k)] || "";
          if (!info) {
            detail.textContent = `${k.toUpperCase()} (${finger}) \u2014 not enough samples yet.`;
          } else {
            detail.textContent = `${k.toUpperCase()} (${finger}) \u2014 avg ${info.avgMs} ms \u00b7 ${(info.errRate * 100).toFixed(1)}% error rate \u00b7 ${info.count} hits`;
          }
        };
        return h("button", {
          type: "button",
          class: `kb-key ${tier}${home}`,
          onmouseenter: inspect,
          onfocus: inspect,
          onclick: inspect,
        },
          h("span", { class: "kb-ch" }, k.toUpperCase()),
          h("span", { class: "kb-ms" }, info ? `${info.avgMs}` : ""),
        );
      })));

    return h("div", { class: "kb-wrap" }, h("div", { class: "kb-board" }, rows), detail);
  }

  // ------------------------------------------------ monthly activity calendar

  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  function renderCalendar(host, sessions, routineDays) {
    const h = RT.ui.h;
    const now = new Date();
    let viewY = now.getFullYear();
    let viewM = now.getMonth();

    const byDay = new Map();
    for (const s of sessions) {
      if (s.mode === "skill") continue;
      const k = RT.ui.dayKey(s.ts);
      const d = byDay.get(k) || { wpms: [], ms: 0, count: 0 };
      d.wpms.push(s.wpm);
      d.ms += s.durationMs;
      d.count++;
      byDay.set(k, d);
    }
    const rSet = new Set(routineDays || []);

    function draw() {
      const first = new Date(viewY, viewM, 1);
      const daysInMonth = new Date(viewY, viewM + 1, 0).getDate();
      const pad = (first.getDay() + 6) % 7; // Monday = 0
      const todayKey = RT.ui.dayKey(now);

      let monthDays = 0;
      let monthMs = 0;
      let bestDay = null;
      let bestWpm = 0;
      const dayStats = [];
      for (let d = 1; d <= daysInMonth; d++) {
        const key = `${viewY}-${String(viewM + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        const info = byDay.get(key);
        const avg = info ? RT.stats.mean(info.wpms) : 0;
        if (info) {
          monthDays++;
          monthMs += info.ms;
          if (avg > bestWpm) { bestWpm = avg; bestDay = key; }
        }
        dayStats.push({ d, key, avg, info, routine: rSet.has(key) });
      }

      const tierOf = (wpm) => {
        if (!wpm) return -1;
        if (wpm < 50) return 0;
        if (wpm < 65) return 1;
        if (wpm < 78) return 2;
        if (wpm < 90) return 3;
        if (wpm < 100) return 4;
        return 5;
      };

      const isCurrentMonth = viewY === now.getFullYear() && viewM === now.getMonth();
      const prev = () => { viewM--; if (viewM < 0) { viewM = 11; viewY--; } draw(); };
      const next = () => { if (isCurrentMonth) return; viewM++; if (viewM > 11) { viewM = 0; viewY++; } draw(); };

      const grid = h("div", { class: "cal-grid" },
        DOW.map((d) => h("div", { class: "cal-dow" }, d)),
        Array.from({ length: pad }, () => h("div", { class: "cal-pad" })),
        dayStats.map((st) => {
          const tier = tierOf(st.avg);
          const isBest = st.key === bestDay && monthDays >= 2;
          const title = st.info
            ? `${st.key}: ${Math.round(st.avg)} WPM avg (${st.info.count} run${st.info.count === 1 ? "" : "s"})${st.routine ? " · routine complete" : ""}`
            : st.key;
          return h("div", {
            class: `cal-cell${tier >= 0 ? ` t${tier}` : ""}${st.key === todayKey ? " today" : ""}${st.routine ? " routine" : ""}`,
            title,
          },
            h("span", { class: "cal-num" }, String(st.d)),
            st.routine ? h("span", { class: "cal-mark", "aria-hidden": "true" }, "\u2713") : null,
            isBest ? h("span", { class: "cal-star", "aria-hidden": "true" }, "\u2605") : null,
          );
        }),
      );

      const mins = Math.round(monthMs / 60000);
      const summary = monthDays
        ? `${monthDays} practice day${monthDays === 1 ? "" : "s"} \u00b7 ${mins} min typing${bestWpm ? ` \u00b7 best day ${Math.round(bestWpm)} WPM` : ""}`
        : "No practice logged this month yet.";

      host.innerHTML = "";
      host.append(
        h("div", { class: "cal-card" },
          h("div", { class: "cal-head" },
            h("div", {},
              h("h2", { class: "cal-title" }, `${MONTHS[viewM]} ${viewY}`),
              h("div", { class: "cal-sub" }, summary),
            ),
            h("div", { class: "cal-nav" },
              h("button", { class: "btn ghost sm", type: "button", onclick: prev, "aria-label": "Previous month" }, "\u2190"),
              h("button", { class: "btn ghost sm", type: "button", onclick: next, disabled: isCurrentMonth, "aria-label": "Next month" }, "\u2192"),
            ),
          ),
          grid,
          h("div", { class: "cal-legend" },
            h("span", { class: "muted" }, "Slower"),
            [0, 1, 2, 3, 4, 5].map((t) => h("span", { class: `cal-swatch t${t}` })),
            h("span", { class: "muted" }, "100+ WPM"),
            h("span", { class: "cal-legend-sep muted" }, "\u00b7 \u2713 routine \u00b7 \u2605 best day"),
          ),
        ),
      );
    }

    draw();
  }

  RT.charts = { runChart, trajectoryChart, qwertyHeatmap, renderCalendar };
})();
