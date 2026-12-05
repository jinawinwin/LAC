/* LAC macro dashboard. Reads docs/data/*.json built by scripts/build_dashboard.py. */
(() => {
  "use strict";

  const REPO = "https://github.com/jinawinwin/LAC";
  const RAW = REPO + "/blob/main/";
  const FONT = 'system-ui, -apple-system, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
  const MAX_SEL = 8;
  const REGION_CODES = ["LAC", "SA", "MCA", "CAR"];
  const TIVA_LAC = ["ARG", "BRA", "CHL", "COL", "CRI", "MEX", "PER"];
  const DOLLARISED = ["ECU", "SLV", "PAN"];

  /* ------------------------------------------------------------------ text */
  const I18N = {
    ko: {
      title: "중남미·카리브 거시경제 대시보드",
      subtitle: (y, b) => `33개국의 경제 규모, 산업 구조, 환율, 무역, 투자, 가치사슬 지표 · WDI 최신 연도 ${y} · 빌드 ${b}`,
      theme: "테마", table: "표 보기", hideTable: "표 닫기", selLabel: "비교 대상", subLabel: "순위 범위",
      add: "＋ 추가", remove: "삭제", all: "전체", loading: "자료를 불러오는 중입니다…",
      loadFail: "자료를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.",
      tabs: { overview: "개요", gdp: "GDP·성장", gdppc: "1인당 GDP", fx: "환율", mva: "제조업", trade: "무역",
              invest: "투자·송금", gvc: "GVC (TiVA)", explore: "지표 탐색", data: "데이터·방법" },
      groups: { regions: "지역 집계", lac: "중남미·카리브 국가", comp: "비교 국가" },
      noData: "표시할 자료가 없습니다.", year: "연도", country: "국가", value: "값",
      log: "로그 축", linear: "선형 축", nominal: "명목", ppp: "PPP",
      latestNote: "국가별 최신 연도 값입니다. 다른 연도의 값은 괄호에 연도를 적었습니다.",
      footer: "자료 World Bank World Development Indicators, IMF World Economic Outlook, FRED(H.10), OECD TiVA 2025. 지표는 국가 간 연관성을 보여 주며 인과관계를 뜻하지 않습니다.",
      maxSel: "최대 8개까지 비교할 수 있습니다.",
    },
    en: {
      title: "Latin America and the Caribbean macro dashboard",
      subtitle: (y, b) => `Size, structure, exchange rates, trade, investment and value chains for 33 economies · latest WDI year ${y} · built ${b}`,
      theme: "Theme", table: "Table", hideTable: "Hide table", selLabel: "Compare", subLabel: "Ranking scope",
      add: "+ Add", remove: "Remove", all: "All", loading: "Loading data…",
      loadFail: "The data could not be loaded. Please try again later.",
      tabs: { overview: "Overview", gdp: "GDP & growth", gdppc: "GDP per capita", fx: "Exchange rates", mva: "Manufacturing",
              trade: "Trade", invest: "FDI & remittances", gvc: "GVC (TiVA)", explore: "Indicator explorer", data: "Data & methods" },
      groups: { regions: "Regional aggregates", lac: "LAC economies", comp: "Comparators" },
      noData: "No data to show.", year: "Year", country: "Economy", value: "Value",
      log: "Log scale", linear: "Linear", nominal: "Nominal", ppp: "PPP",
      latestNote: "Latest available year for each economy. Values from other years show the year in brackets.",
      footer: "Sources World Bank World Development Indicators, IMF World Economic Outlook, FRED (H.10), OECD TiVA 2025. The indicators describe associations between economies and do not imply causation.",
      maxSel: "Up to eight series can be compared.",
    },
  };
  const TABS = [
    { id: "overview", sel: false, sub: true },
    { id: "gdp", sel: true, sub: false },
    { id: "gdppc", sel: true, sub: true },
    { id: "fx", sel: true, sub: true },
    { id: "mva", sel: true, sub: true },
    { id: "trade", sel: true, sub: true },
    { id: "invest", sel: true, sub: true },
    { id: "gvc", sel: false, sub: false },
    { id: "explore", sel: true, sub: true },
    { id: "data", sel: false, sub: false },
  ];

  /* ------------------------------------------------------------------ state */
  let LANG = detectLang();
  const state = {
    tab: "overview", sub: "ALL", sel: [], slot: {},
    gdpLog: false, gdpMeasure: "usd", gdpCmpIso: null, pcMode: "ppp", fxWin: "5y", gvcIso: "MEX", gvcAct: "_T", gvcYear: null,
    expKey: "inflation",
  };
  let M, W, WEO, FX, TV, T = {};
  const charts = {};
  const NAME = {};

  function detectLang() {
    const q = new URLSearchParams(location.search).get("lang");
    if (q === "ko" || q === "en") return q;
    const n = (navigator.languages && navigator.languages[0]) || navigator.language || "ko";
    return /^ko/i.test(n) ? "ko" : "en";
  }
  const t = (k) => I18N[LANG][k];
  const L = (o) => (o ? (LANG === "ko" ? o.ko : o.en) : "");
  const nm = (iso) => (NAME[iso] ? NAME[iso][LANG] : iso);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const $ = (s, r) => (r || document).querySelector(s);
  const tok = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const KO = () => LANG === "ko";

  function nf(d) { return new Intl.NumberFormat(KO() ? "ko-KR" : "en-GB", { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function fmt(v, d) {
    if (v == null || !isFinite(v)) return "–";
    const dd = d == null ? 1 : d;
    return nf(dd).format(Math.abs(v) < 0.5 * Math.pow(10, -dd) ? 0 : v);
  }
  function fmtS(v, d) { if (v == null || !isFinite(v)) return "–"; const s = nf(d == null ? 1 : d).format(Math.abs(v)); return (v > 0 ? "+" : v < 0 ? "−" : "") + s; }
  function autoDec(v) { const a = Math.abs(v); return a >= 1000 ? 0 : a >= 100 ? 0 : a >= 10 ? 1 : 2; }
  function axisFmt(v) { const a = Math.abs(v); return nf(a >= 100 || a === 0 ? 0 : a >= 10 ? 0 : a >= 1 ? 1 : 2).format(v); }

  function readTokens() {
    ["page", "surface", "text-1", "text-2", "muted", "axis-label", "grid", "axis", "border", "deemph",
     "div-n3", "div-n2", "div-n1", "div-0", "div-p1", "div-p2", "div-p3", "seq-0", "seq-1", "seq-2", "seq-3"].forEach((k) => { T[k] = tok("--" + k); });
    T.s = []; for (let i = 1; i <= 8; i++) T.s.push(tok("--s" + i));
    T.diverging = [T["div-n3"], T["div-n2"], T["div-n1"], T["div-0"], T["div-p1"], T["div-p2"], T["div-p3"]];
    T.seq = [T["seq-0"], T["seq-1"], T["seq-2"], T["seq-3"]];
  }

  /* ------------------------------------------------------------------ data access */
  const IND = {};
  const ind = (k) => IND[k];
  const unit = (k) => (IND[k] ? (KO() ? IND[k].uko : IND[k].uen) : "");
  const label = (k) => (IND[k] ? L(IND[k]) : k);
  function ser(key, iso) { const s = W.s[key]; return (s && s[iso]) || null; }
  function val(key, iso, year) { const s = ser(key, iso); if (!s) return null; const i = W.years.indexOf(year); return i < 0 ? null : s[i]; }
  function latest(key, iso, upTo) {
    const s = ser(key, iso); if (!s) return { v: null, y: null };
    for (let i = s.length - 1; i >= 0; i--) if (s[i] != null && (!upTo || W.years[i] <= upTo)) return { v: s[i], y: W.years[i] };
    return { v: null, y: null };
  }
  function avgLast(key, iso, n) {
    const s = ser(key, iso); if (!s) return { v: null, y: null };
    let last = -1; for (let i = s.length - 1; i >= 0; i--) if (s[i] != null) { last = i; break; }
    if (last < 0) return { v: null, y: null };
    const xs = []; for (let i = last; i > last - n && i >= 0; i--) if (s[i] != null) xs.push(s[i]);
    return { v: xs.reduce((a, b) => a + b, 0) / xs.length, y: `${W.years[Math.max(0, last - n + 1)]}–${W.years[last]}` };
  }
  function lacIsos() { return M.countries.filter((c) => state.sub === "ALL" || c.sub === state.sub).map((c) => c.iso3); }
  const isRegion = (iso) => REGION_CODES.includes(iso);
  const isComp = (iso) => M.comparators.some((c) => c.iso3 === iso);

  /* ------------------------------------------------------------------ selection and colour slots */
  function setSel(list) { state.sel = []; state.slot = {}; list.forEach(addSel); }
  function addSel(iso) {
    if (state.sel.includes(iso) || state.sel.length >= MAX_SEL) return;
    const used = Object.values(state.slot);
    let k = 0; while (used.includes(k)) k++;
    state.slot[iso] = k; state.sel.push(iso);
  }
  function removeSel(iso) { state.sel = state.sel.filter((x) => x !== iso); delete state.slot[iso]; }
  const colorOf = (iso) => T.s[state.slot[iso] != null ? state.slot[iso] : 0];

  /* ------------------------------------------------------------------ echarts plumbing */
  function getChart(id, el) {
    if (charts[id] && !charts[id].isDisposed()) charts[id].dispose();
    const c = echarts.init(el, null, { renderer: "canvas" });
    charts[id] = c;
    if (window.ResizeObserver) new ResizeObserver(() => c.resize()).observe(el);
    return c;
  }
  function disposeAll() { Object.keys(charts).forEach((k) => { if (charts[k] && !charts[k].isDisposed()) charts[k].dispose(); delete charts[k]; }); }
  function base() {
    return {
      backgroundColor: "transparent", animationDuration: 300,
      textStyle: { fontFamily: FONT, color: T["text-2"] },
      tooltip: {
        backgroundColor: T.surface, borderColor: T.border, borderWidth: 1, padding: [8, 10],
        textStyle: { color: T["text-1"], fontFamily: FONT, fontSize: 12.5 }, extraCssText: "box-shadow:0 4px 14px rgba(0,0,0,.12);border-radius:8px;",
        confine: true,
      },
    };
  }
  function ttRow(color, name, value, sq) {
    return `<div class="tt-row"><span class="tt-key${sq ? " sq" : ""}" style="background:${color}"></span><span class="tt-val">${value}</span><span class="tt-name">${esc(name)}</span></div>`;
  }
  const axisCommon = () => ({
    axisLine: { lineStyle: { color: T.axis } }, axisTick: { show: false },
    axisLabel: { color: T["axis-label"], fontSize: 11.5, hideOverlap: true },
    splitLine: { lineStyle: { color: T.grid } },
  });

  function legendHtml(fig, items, kind) {
    if (!items || items.length < 2) { fig.legend.hidden = true; return; }
    fig.legend.hidden = false;
    fig.legend.innerHTML = items.map((it) => `<li><span class="${kind === "line" ? "ln" : "sw"}" style="background:${it.color}"></span>${esc(it.name)}</li>`).join("");
  }

  /* line chart: x = category labels, series = [{name, color, data}] */
  function lineChart(fig, id, o) {
    const sers = o.series.filter((s) => s.data && s.data.some((v) => v != null));
    if (!sers.length) { fig.chart.innerHTML = `<div class="empty">${t("noData")}</div>`; fig.table([], []); return; }
    legendHtml(fig, sers, "line");
    const dec = o.dec == null ? 1 : o.dec;
    const lastVals = sers.map((s) => { for (let i = s.data.length - 1; i >= 0; i--) if (s.data[i] != null) return s.data[i]; return null; });
    const all = [].concat(...sers.map((s) => s.data.filter((v) => v != null)));
    const span = (Math.max(...all) - Math.min(...all)) || 1;
    const sorted = lastVals.filter((v) => v != null).sort((a, b) => a - b);
    const apart = sorted.every((v, i) => i === 0 || (o.log ? Math.abs(Math.log10(v / sorted[i - 1])) > 0.08 : (v - sorted[i - 1]) / span > 0.07));
    const endLabels = sers.length <= 4 && apart;
    const opt = Object.assign(base(), {
      grid: { left: 8, right: endLabels ? 96 : 20, top: 14, bottom: 8, containLabel: true },
      xAxis: Object.assign(axisCommon(), { type: "category", data: o.x, boundaryGap: false, splitLine: { show: false } }),
      yAxis: Object.assign(axisCommon(), {
        type: o.log ? "log" : "value", scale: !o.zero, name: o.yName || "", nameTextStyle: { color: T["axis-label"], fontSize: 11, align: "left" },
        axisLine: { show: false }, axisLabel: { color: T["axis-label"], fontSize: 11.5, formatter: axisFmt },
        min: o.min, max: o.max,
      }),
      tooltip: Object.assign(base().tooltip, {
        trigger: "axis", axisPointer: { type: "line", lineStyle: { color: T.axis } },
        formatter: (ps) => {
          const rows = ps.filter((p) => p.value != null).sort((a, b) => b.value - a.value)
            .map((p) => ttRow(sers[p.seriesIndex].color, p.seriesName, fmt(p.value, dec) + (o.suffix || "")));
          return `<div class="tt-head">${esc(ps[0] ? ps[0].axisValue : "")}</div>` + rows.join("");
        },
      }),
      series: sers.map((s) => ({
        type: "line", name: s.name, data: s.data, showSymbol: false, symbol: "circle", symbolSize: 8, connectNulls: false,
        lineStyle: { width: s.width || 2, color: s.color, type: s.dash ? "dashed" : "solid" }, itemStyle: { color: s.color, borderColor: T.surface, borderWidth: 2 },
        emphasis: { focus: "series" },
        endLabel: endLabels ? { show: true, formatter: () => s.short || s.name, color: T["text-2"], fontSize: 11.5, distance: 6, width: 88, overflow: "truncate" } : undefined,
        markLine: s.ref != null ? { silent: true, symbol: "none", label: { show: false }, lineStyle: { color: T.axis, type: "solid", width: 1 }, data: [{ yAxis: s.ref }] } : undefined,
      })),
    });
    getChart(id, fig.chart).setOption(opt, { notMerge: true });
    const head = [t("year")].concat(sers.map((s) => s.name));
    const rows = o.x.map((x, i) => [x].concat(sers.map((s) => fmt(s.data[i], dec)))).filter((r) => r.slice(1).some((v) => v !== "–")).reverse();
    fig.table(head, rows);
  }

  /* horizontal ranking bar: items = [{iso, name, v, y, color}] */
  function rankChart(fig, id, o) {
    const items = o.items.filter((it) => it.v != null).sort((a, b) => b.v - a.v);
    if (!items.length) { fig.chart.innerHTML = `<div class="empty">${t("noData")}</div>`; fig.table([], []); return; }
    const h = Math.max(160, items.length * 22 + 36);
    fig.chart.style.height = h + "px";
    const dec = o.dec == null ? 1 : o.dec;
    const rev = items.slice().reverse();
    const yc = {}; items.forEach((i) => { yc[i.y] = (yc[i.y] || 0) + 1; });
    const modal = Object.keys(yc).sort((a, b) => yc[b] - yc[a])[0];
    const showYear = o.showYear !== false;
    const opt = Object.assign(base(), {
      grid: { left: 8, right: 64, top: 6, bottom: 6, containLabel: true },
      xAxis: Object.assign(axisCommon(), { type: "value", min: (v) => (v.min < 0 ? v.min - (v.max - v.min) * 0.12 : 0), axisLabel: { color: T["axis-label"], fontSize: 11, formatter: axisFmt } }),
      yAxis: Object.assign(axisCommon(), { type: "category", data: rev.map((i) => i.name + (showYear && i.y && String(i.y) !== modal ? ` (${i.y})` : "")), axisLabel: { color: T["text-2"], fontSize: 12 }, splitLine: { show: false } }),
      tooltip: Object.assign(base().tooltip, {
        trigger: "item",
        formatter: (p) => { const it = rev[p.dataIndex]; return `<div class="tt-head">${esc(it.name)}${it.y ? " · " + it.y : ""}</div>` + ttRow(it.color || T.s[0], o.unit || "", fmt(it.v, dec), true); },
      }),
      series: [{
        type: "bar", barMaxWidth: 15, barCategoryGap: "30%",
        data: rev.map((it) => ({ value: it.v, itemStyle: { color: it.color || T.s[0], borderRadius: it.v >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4] },
          label: { position: it.v >= 0 ? "right" : "left" } })),
        label: { show: true, color: T["text-2"], fontSize: 11, formatter: (p) => fmt(p.value, dec) },
      }],
    });
    getChart(id, fig.chart).setOption(opt, { notMerge: true });
    fig.table([t("country"), t("year"), o.unit || t("value")], items.map((i) => [i.name, i.y || "", fmt(i.v, dec)]));
  }

  /* stacked bars: cats = names, series = [{name,color,data}] */
  function stackChart(fig, id, o) {
    const sers = o.series;
    if (!o.cats.length) { fig.chart.innerHTML = `<div class="empty">${t("noData")}</div>`; fig.table([], []); return; }
    legendHtml(fig, sers, "sw");
    const horiz = o.horizontal;
    if (horiz) fig.chart.style.height = Math.max(180, o.cats.length * 24 + 40) + "px";
    const dec = o.dec == null ? 1 : o.dec;
    const cats = horiz ? o.cats.slice().reverse() : o.cats;
    const data = (s) => (horiz ? s.data.slice().reverse() : s.data);
    const valAxis = Object.assign(axisCommon(), { type: "value", max: o.max, axisLabel: { color: T["axis-label"], fontSize: 11, formatter: axisFmt } });
    const catAxis = Object.assign(axisCommon(), { type: "category", data: cats, splitLine: { show: false }, axisLabel: { color: T["text-2"], fontSize: horiz ? 12 : 11 } });
    const opt = Object.assign(base(), {
      grid: { left: 8, right: 16, top: 10, bottom: 6, containLabel: true },
      xAxis: horiz ? valAxis : catAxis, yAxis: horiz ? catAxis : Object.assign(valAxis, { axisLine: { show: false } }),
      tooltip: Object.assign(base().tooltip, {
        trigger: "axis", axisPointer: { type: "shadow", shadowStyle: { color: "rgba(127,127,127,0.08)" } },
        formatter: (ps) => `<div class="tt-head">${esc(ps[0].axisValue)}</div>` + ps.slice().reverse().filter((p) => p.value != null)
          .map((p) => ttRow(sers[p.seriesIndex].color, p.seriesName, fmt(p.value, dec) + (o.suffix || ""), true)).join(""),
      }),
      series: sers.map((s) => ({
        type: "bar", name: s.name, stack: "s", data: data(s), barMaxWidth: horiz ? 16 : 22,
        itemStyle: { color: s.color, borderColor: T.surface, borderWidth: 1 }, emphasis: { focus: "series" },
      })),
    });
    getChart(id, fig.chart).setOption(opt, { notMerge: true });
    fig.table([o.catLabel || t("country")].concat(sers.map((s) => s.name)), o.cats.map((c, i) => [c].concat(sers.map((s) => fmt(s.data[i], dec)))));
  }

  /* grouped vertical bars: cats = names, series = [{name,color,data}] */
  function groupChart(fig, id, o) {
    const sers = o.series.filter((s) => s.data.some((v) => v != null));
    if (!sers.length || !o.cats.length) { fig.chart.innerHTML = `<div class="empty">${o.empty || t("noData")}</div>`; fig.table([], []); return; }
    legendHtml(fig, sers, "sw");
    const dec = o.dec == null ? 1 : o.dec;
    const opt = Object.assign(base(), {
      grid: { left: 8, right: 16, top: 14, bottom: 6, containLabel: true },
      xAxis: Object.assign(axisCommon(), { type: "category", data: o.cats, splitLine: { show: false }, axisLabel: { color: T["text-2"], fontSize: 11.5, interval: o.cats.length > 12 ? "auto" : 0, hideOverlap: true } }),
      yAxis: Object.assign(axisCommon(), { type: "value", axisLine: { show: false }, axisLabel: { color: T["axis-label"], fontSize: 11, formatter: axisFmt } }),
      tooltip: Object.assign(base().tooltip, {
        trigger: "axis", axisPointer: { type: "shadow", shadowStyle: { color: "rgba(127,127,127,0.08)" } },
        formatter: (ps) => `<div class="tt-head">${esc(ps[0].axisValue)}</div>` + ps.filter((p) => p.value != null).map((p) => ttRow(sers[p.seriesIndex].color, p.seriesName, fmt(p.value, dec) + (o.suffix || ""), true)).join(""),
      }),
      series: sers.map((s) => ({
        type: "bar", name: s.name, data: s.data.map((v) => ({ value: v, itemStyle: { borderRadius: v >= 0 ? [4, 4, 0, 0] : [0, 0, 4, 4] } })),
        barMaxWidth: 14, barGap: "20%", itemStyle: { color: s.color }, emphasis: { focus: "series" },
      })),
    });
    getChart(id, fig.chart).setOption(opt, { notMerge: true });
    fig.table([o.catLabel || t("country")].concat(sers.map((s) => s.name)), o.cats.map((c, i) => [c].concat(sers.map((s) => fmt(s.data[i], dec)))));
  }

  /* heatmap: xs (columns), ys (rows), cell(xi, yi) -> value */
  function heatChart(fig, id, o) {
    const data = [];
    o.ys.forEach((y, yi) => o.xs.forEach((x, xi) => { const v = o.cell(xi, yi); if (v != null) data.push([xi, yi, v]); }));
    if (!data.length) { fig.chart.innerHTML = `<div class="empty">${t("noData")}</div>`; fig.table([], []); return; }
    fig.chart.style.height = Math.max(200, o.ys.length * 22 + 56) + "px";
    const dec = o.dec == null ? 1 : o.dec;
    const colors = o.diverging ? T.diverging : T.seq;
    const opt = Object.assign(base(), {
      grid: { left: 8, right: 12, top: 6, bottom: 6, containLabel: true },
      xAxis: { type: "category", data: o.xs, position: "top", axisLine: { show: false }, axisTick: { show: false }, splitArea: { show: false },
               axisLabel: { color: T["axis-label"], fontSize: 11, interval: o.xInterval == null ? "auto" : o.xInterval, rotate: o.rotate || 0 } },
      yAxis: { type: "category", data: o.ys, inverse: true, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: T["text-2"], fontSize: 12 } },
      visualMap: { show: false, type: "continuous", min: o.min, max: o.max, inRange: { color: colors }, calculable: false, dimension: 2 },
      tooltip: Object.assign(base().tooltip, {
        trigger: "item", formatter: (p) => `<div class="tt-head">${esc(o.ys[p.value[1]])} · ${esc(o.xs[p.value[0]])}</div>` +
          ttRow(p.color, o.unit || "", (o.signed ? fmtS(o.raw ? o.raw(p.value[0], p.value[1]) : p.value[2], dec) : fmt(o.raw ? o.raw(p.value[0], p.value[1]) : p.value[2], dec)) + (o.suffix || ""), true),
      }),
      series: [{ type: "heatmap", data: data, itemStyle: { borderColor: T.surface, borderWidth: 2, borderRadius: 3 }, emphasis: { itemStyle: { borderColor: T["text-1"], borderWidth: 1 } } }],
    });
    getChart(id, fig.chart).setOption(opt, { notMerge: true });
    const sc = fig.el.querySelector(".scale-legend");
    if (sc) {
      sc.innerHTML = `<span>${fmt(o.min, 0)}${o.suffix || ""}</span><span class="scale-bar" style="background:linear-gradient(90deg,${colors.join(",")})"></span><span>${o.min < 0 ? "+" : ""}${fmt(o.max, 0)}${o.suffix || ""}</span>` + (o.scaleNote ? `<span>${esc(o.scaleNote)}</span>` : "");
    }
    fig.table([o.rowLabel || t("country")].concat(o.xs), o.ys.map((y, yi) => [y].concat(o.xs.map((x, xi) => { const v = o.raw ? o.raw(xi, yi) : o.cell(xi, yi); return v == null ? "–" : (o.signed ? fmtS(v, dec) : fmt(v, dec)); }))));
  }

  /* ------------------------------------------------------------------ figure scaffold */
  function tableHtml(head, rows) {
    if (!head.length) return "";
    return `<table><thead><tr>${head.map((h) => `<th scope="col">${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => (i === 0 ? `<th scope="row">${esc(c)}</th>` : `<td>${esc(c)}</td>`)).join("")}</tr>`).join("")}</tbody></table>`;
  }
  function addFig(parent, o) {
    const f = document.createElement("figure");
    f.className = "card fig"; f.id = "fig-" + o.id;
    f.innerHTML = `<div class="fig-head"><div><h3>${esc(o.title)}</h3>${o.desc ? `<p class="desc">${esc(o.desc)}</p>` : ""}</div>` +
      `<div class="fig-tools">${o.tools || ""}<button class="btn tbl-btn" type="button" aria-expanded="false">${t("table")}</button></div></div>` +
      (o.scale ? `<div class="scale-legend"></div>` : "") + `<ul class="legend" hidden></ul><div class="chart" style="height:${o.height || 320}px"></div>` +
      (o.note ? `<p class="note">${esc(o.note)}</p>` : "") + `<div class="table-wrap" hidden></div>`;
    parent.appendChild(f);
    const btn = $(".tbl-btn", f), tw = $(".table-wrap", f);
    btn.addEventListener("click", () => { const open = tw.hidden; tw.hidden = !open; btn.setAttribute("aria-expanded", String(open)); btn.textContent = open ? t("hideTable") : t("table"); });
    return { el: f, chart: $(".chart", f), legend: $(".legend", f), table: (h, r) => { tw.innerHTML = tableHtml(h, r); } };
  }
  function section(parent, title, note) {
    const h = document.createElement("h2"); h.className = "section-title"; h.textContent = title; parent.appendChild(h);
    if (note) { const p = document.createElement("p"); p.className = "section-note"; p.textContent = note; parent.appendChild(p); }
  }
  function grid2(parent) { const d = document.createElement("div"); d.className = "grid-2"; parent.appendChild(d); return d; }
  function stack(parent) { const d = document.createElement("div"); d.className = "stack"; parent.appendChild(d); return d; }
  function seg(name, options, current) {
    return `<div class="seg" role="radiogroup" data-seg="${name}">` + options.map((o) => `<button type="button" role="radio" data-v="${esc(o[0])}" aria-checked="${o[0] === current}">${esc(o[1])}</button>`).join("") + `</div>`;
  }
  function bindSeg(root, name, fn) {
    root.querySelectorAll(`[data-seg="${name}"] button`).forEach((b) => b.addEventListener("click", () => fn(b.dataset.v)));
  }

  /* ------------------------------------------------------------------ helpers for series */
  const selSeries = (key) => state.sel.map((iso) => ({ name: nm(iso), color: colorOf(iso), data: ser(key, iso) || [], width: isRegion(iso) ? 2.5 : 2 }));
  function rankItems(key, opts) {
    opts = opts || {};
    const isos = lacIsos().concat(opts.withComp ? ["KOR", "CHN", "USA"] : []);
    return isos.map((iso) => {
      const r = opts.avg ? avgLast(key, iso, opts.avg) : latest(key, iso);
      return { iso, name: nm(iso), v: r.v, y: r.y, color: isComp(iso) ? T.deemph : T.s[0] };
    });
  }
  const yrs = () => W.years.map(String);
  const latestYear = (key) => M.latest[key];

  /* ------------------------------------------------------------------ tabs */
  function renderOverview(p) {
    const Y = latestYear("gdp_usd");
    const gdp = val("gdp_usd", "LAC", Y), wgdp = val("gdp_usd", "WLD", Y);
    const pop = val("pop", "LAC", Y), pc = val("gdppc_usd", "LAC", Y), g = val("gdp_growth", "LAC", Y), wg = val("gdp_growth", "WLD", Y);
    const mva = latest("mva_gdp", "LAC"), fdi = latest("fdi_in", "LAC");
    const k = document.createElement("section"); k.className = "kpis"; p.appendChild(k);
    const tile = (cls, lab, v, small, foot) => `<div class="card kpi ${cls}"><p class="label">${esc(lab)}</p><p class="value">${v}<small>${esc(small)}</small></p><p class="foot">${esc(foot)}</p></div>`;
    k.innerHTML =
      tile("hero", KO() ? `33개국 GDP (${Y})` : `GDP of the 33 economies (${Y})`, fmt(gdp / 1000, 2), KO() ? "조 달러" : "US$ tn",
        KO() ? `세계 GDP의 ${fmt(gdp / wgdp * 100, 1)}%` : `${fmt(gdp / wgdp * 100, 1)}% of world GDP`) +
      tile("", KO() ? `인구 (${Y})` : `Population (${Y})`, fmt(pop, 0), KO() ? "백만 명" : "million", KO() ? "WDI 기준" : "WDI") +
      tile("", KO() ? `1인당 GDP (${Y})` : `GDP per capita (${Y})`, fmt(pc, 0), KO() ? "달러" : "US$", KO() ? `세계 평균 ${fmt(val("gdppc_usd", "WLD", Y), 0)}달러` : `World US$ ${fmt(val("gdppc_usd", "WLD", Y), 0)}`) +
      tile("", KO() ? `실질 GDP 성장률 (${Y})` : `Real GDP growth (${Y})`, fmt(g, 1), "%", KO() ? `세계 ${fmt(wg, 1)}%` : `World ${fmt(wg, 1)}%`) +
      tile("", KO() ? `제조업 부가가치 비중 (${mva.y})` : `Manufacturing value added (${mva.y})`, fmt(mva.v, 1), KO() ? "% GDP" : "% of GDP",
        KO() ? `1995년 ${fmt(val("mva_gdp", "LAC", 1995), 1)}%` : `${fmt(val("mva_gdp", "LAC", 1995), 1)}% in 1995`) +
      tile("", KO() ? `FDI 순유입 (${fdi.y})` : `FDI net inflows (${fdi.y})`, fmt(fdi.v, 0), KO() ? "십억 달러" : "US$ bn",
        KO() ? `GDP 대비 ${fmt(val("fdi_in_gdp", "LAC", fdi.y), 1)}%` : `${fmt(val("fdi_in_gdp", "LAC", fdi.y), 1)}% of GDP`);

    // observations
    const bm = (val("gdp_usd", "BRA", Y) + val("gdp_usd", "MEX", Y)) / gdp * 100;
    const sh90 = val("gdp_usd", "LAC", 1990) / val("gdp_usd", "WLD", 1990) * 100;
    const mv95 = val("mva_gdp", "LAC", 1995);
    const fdiPrev = [1, 2, 3, 4, 5].map((d) => val("fdi_in", "LAC", fdi.y - d)).filter((v) => v != null);
    const fdiAvg = fdiPrev.reduce((a, b) => a + b, 0) / fdiPrev.length;
    const notes = KO() ? [
      `브라질과 멕시코 두 나라가 ${Y}년 33개국 GDP의 ${fmt(bm, 0)}%를 차지한다.`,
      `33개국이 세계 GDP에서 차지하는 비중은 1990년 ${fmt(sh90, 1)}%, ${Y}년 ${fmt(gdp / wgdp * 100, 1)}%이다.`,
      `GDP 대비 제조업 부가가치 비중은 1995년 ${fmt(mv95, 1)}%에서 ${mva.y}년 ${fmt(mva.v, 1)}%로 바뀌었다.`,
      `${fdi.y}년 FDI 순유입은 ${fmt(fdi.v, 0)}십억 달러로 직전 5년 평균 ${fmt(fdiAvg, 0)}십억 달러와 비교된다.`,
    ] : [
      `Brazil and Mexico together account for ${fmt(bm, 0)}% of the GDP of the 33 economies in ${Y}.`,
      `The 33 economies made up ${fmt(sh90, 1)}% of world GDP in 1990 and ${fmt(gdp / wgdp * 100, 1)}% in ${Y}.`,
      `Manufacturing value added was ${fmt(mv95, 1)}% of GDP in 1995 and ${fmt(mva.v, 1)}% in ${mva.y}.`,
      `FDI net inflows were US$ ${fmt(fdi.v, 0)} bn in ${fdi.y}, against a previous five-year average of US$ ${fmt(fdiAvg, 0)} bn.`,
    ];
    const n = document.createElement("section"); n.className = "card notes";
    n.innerHTML = `<h3>${KO() ? "주요 관찰" : "Observations"}</h3><ul>${notes.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>`; p.appendChild(n);

    section(p, KO() ? "경제 규모" : "Economic size", KO() ? "순위 그래프는 상단의 순위 범위 선택을 따릅니다." : "Rankings follow the scope selector above.");
    const g2 = grid2(p);
    rankChart(addFig(g2, { id: "ov-rank", title: KO() ? `GDP 순위 (${Y})` : `GDP ranking (${Y})`, desc: unit("gdp_usd") + (KO() ? ", 명목" : ", current prices") }),
      "ov-rank", { items: rankItems("gdp_usd"), unit: unit("gdp_usd"), dec: 0 });
    const s2 = stack(g2);
    const subs = M.subregions;
    const subSum = (code) => W.years.map((_, yi) => { let sum = 0, n = 0; M.countries.filter((c) => c.sub === code).forEach((c) => { const v = (ser("gdp_usd", c.iso3) || [])[yi]; if (v != null) { sum += v; n++; } }); return n ? sum : null; });
    stackChart(addFig(s2, { id: "ov-sub", title: KO() ? "하위지역별 GDP" : "GDP by subregion", desc: unit("gdp_usd") + (KO() ? ", 자료가 있는 국가의 합계" : ", sum of economies with data"), height: 300,
      note: KO() ? "쿠바는 2021년 이후 WDI GDP가 없어 카리브 합계에서 빠집니다." : "Cuba has no WDI GDP after 2020 and drops out of the Caribbean total." }), "ov-sub", {
      cats: yrs(), catLabel: t("year"), dec: 0,
      series: subs.map((s, i) => ({ name: L(s), color: T.s[i], data: subSum(s.code) })),
    });
    lineChart(addFig(s2, { id: "ov-growth", title: KO() ? "실질 GDP 성장률, 33개국과 세계" : "Real GDP growth, LAC and the world", desc: "%", height: 260 }), "ov-growth", {
      x: yrs(), dec: 1, suffix: "%", series: [
        { name: nm("LAC"), short: KO() ? "33개국" : "LAC 33", color: T.s[0], data: ser("gdp_growth", "LAC") || [], ref: 0 },
        { name: nm("WLD"), color: T.s[1], data: ser("gdp_growth", "WLD") || [] },
      ],
    });
  }

  function renderGdp(p) {
    section(p, KO() ? "GDP와 성장" : "GDP and growth", KO() ? "비교 대상은 상단에서 고릅니다. 지역 집계는 회원국 인구의 90% 이상 자료가 있을 때만 표시합니다." : "Choose the series above. Aggregates are shown only when members with data hold at least 90% of the population.");
    const st = stack(p);
    const MEAS = {
      usd: { key: "gdp_usd", ko: "명목", en: "Nominal", tko: "명목 GDP", ten: "Nominal GDP",
        nko: "당해 가격을 그해 시장환율로 달러로 바꾼 값입니다. 물가와 환율의 변화가 모두 반영됩니다.",
        nen: "Current prices converted at each year's market exchange rate. Reflects changes in prices and exchange rates." },
      ppp: { key: "gdp_ppp", ko: "PPP", en: "PPP", tko: "GDP (구매력평가, PPP)", ten: "GDP at purchasing power parity (PPP)",
        nko: "당해 가격을 구매력평가 환산계수로 국제달러로 바꾼 값입니다. 나라 간 물가 수준 차이를 보정하며, WDI의 PPP 자료는 1990년부터입니다.",
        nen: "Current prices converted with PPP factors into international dollars. Adjusts for price-level differences across countries. WDI PPP data start in 1990." },
      "const": { key: "gdp_const", ko: "실질 (2015년 불변)", en: "Real (constant 2015)", tko: "실질 GDP (2015년 불변가격)", ten: "Real GDP (constant 2015 US$)",
        nko: "2015년 가격과 2015년 환율로 고정한 값입니다. 물가와 환율 변화를 걷어내 생산량의 변화만 보여 주며, 기울기가 실질 성장률에 해당합니다.",
        nen: "Fixed at 2015 prices and exchange rates. Removes price and exchange-rate changes so the line tracks output volume, and its slope is real growth." },
    };
    const m = MEAS[state.gdpMeasure] || MEAS.usd;
    const tools = seg("gdpm", Object.keys(MEAS).map((k) => [k, KO() ? MEAS[k].ko : MEAS[k].en]), state.gdpMeasure) +
      seg("gdplog", [["0", t("linear")], ["1", t("log")]], state.gdpLog ? "1" : "0");
    const f1 = addFig(st, { id: "gdp-level", title: KO() ? m.tko : m.ten, desc: unit(m.key), tools, height: 340,
      note: (KO() ? m.nko : m.nen) + " " + (state.gdpLog
        ? (KO() ? "로그 축에서는 같은 높이 차이가 같은 비율 차이를 뜻하므로, 기울기가 같으면 성장률이 같습니다." : "On the log scale equal vertical distances mean equal ratios, so parallel lines mean equal growth rates.")
        : (KO() ? "선형 축에서는 같은 높이 차이가 같은 금액 차이를 뜻합니다." : "On the linear scale equal vertical distances mean equal absolute amounts.")) });
    bindSeg(f1.el, "gdpm", (v) => { state.gdpMeasure = v; render(); });
    bindSeg(f1.el, "gdplog", (v) => { state.gdpLog = v === "1"; render(); });
    lineChart(f1, "gdp-level", { x: yrs(), series: selSeries(m.key), dec: 0, log: state.gdpLog });

    // one economy, three measures
    if (!state.gdpCmpIso || !ser("gdp_usd", state.gdpCmpIso)) state.gdpCmpIso = state.sel.find((i) => i !== "WLD") || "BRA";
    const opts = REGION_CODES.concat(M.countries.map((c) => c.iso3), ["KOR", "CHN", "USA", "WLD"])
      .filter((i) => ser("gdp_usd", i)).map((i) => `<option value="${i}"${i === state.gdpCmpIso ? " selected" : ""}>${esc(nm(i))}</option>`).join("");
    const f2 = addFig(st, { id: "gdp-cmp", title: KO() ? `측정 방식 비교 (${nm(state.gdpCmpIso)})` : `Three measures compared (${nm(state.gdpCmpIso)})`,
      desc: KO() ? "명목(십억 달러), PPP(십억 국제달러), 실질(2015년 기준 십억 달러)" : "Nominal (US$ bn), PPP (intl$ bn), real (constant 2015 US$ bn)",
      tools: `<select id="gdp-cmp-iso" aria-label="economy">${opts}</select>` + seg("gdplog2", [["0", t("linear")], ["1", t("log")]], state.gdpLog ? "1" : "0"), height: 320,
      note: KO() ? "세 선은 단위가 달라 수준을 직접 비교할 수 없습니다. 명목과 PPP의 간격은 나라 간 물가 수준 차이를, 명목과 실질의 간격은 그해와 2015년 사이의 물가·환율 차이를 보여 주며, 명목과 실질은 2015년에 만납니다."
        : "The three lines use different units, so their levels are not directly comparable. The gap between nominal and PPP reflects price levels, and the gap between nominal and real reflects price and exchange-rate differences between that year and 2015, so the two lines meet in 2015." });
    $("#gdp-cmp-iso", f2.el).addEventListener("change", (e) => { state.gdpCmpIso = e.target.value; render(); });
    bindSeg(f2.el, "gdplog2", (v) => { state.gdpLog = v === "1"; render(); });
    lineChart(f2, "gdp-cmp", { x: yrs(), dec: 0, log: state.gdpLog, series: Object.keys(MEAS).map((k, i) => ({
      name: KO() ? MEAS[k].ko : MEAS[k].en, color: T.s[i], data: ser(MEAS[k].key, state.gdpCmpIso) || [] })) });
    lineChart(addFig(st, { id: "gdp-growth", title: KO() ? "실질 GDP 성장률" : "Real GDP growth", desc: "%", height: 300 }), "gdp-growth", { x: yrs(), series: selSeries("gdp_growth").map((s, i) => Object.assign(s, i === 0 ? { ref: 0 } : {})), dec: 1, suffix: "%" });

    const fw = addFig(st, { id: "gdp-weo", title: KO() ? "IMF WEO 실질 성장률 전망" : "IMF WEO real growth projections",
      desc: WEO ? `${WEO.edition || ""}` : "", height: 300,
      note: KO() ? "IMF World Economic Outlook DataMapper 자료입니다. 집계 지역과 쿠바는 WEO 국가 자료에 없습니다." : "IMF World Economic Outlook DataMapper. Regional aggregates and Cuba are not part of the WEO country data." });
    if (!WEO) {
      fw.chart.innerHTML = `<div class="empty">${KO() ? "IMF WEO 자료는 GitHub Actions 첫 실행 뒤에 표시됩니다 (scripts/fetch_weo.py)." : "IMF WEO data appear after the first GitHub Actions run (scripts/fetch_weo.py)."}</div>`;
    } else {
      const y0 = WEO.projection_from || new Date().getFullYear();
      const years = [y0 - 1, y0, y0 + 1];
      const isos = state.sel.filter((i) => !isRegion(i) && i !== "WLD");
      groupChart(fw, "gdp-weo", { cats: isos.map(nm), dec: 1, suffix: "%",
        series: years.map((y, i) => ({ name: String(y) + (y >= y0 ? (KO() ? " 전망" : " proj.") : ""), color: T.s[i], data: isos.map((iso) => { const s = WEO.s.weo_growth && WEO.s.weo_growth[iso]; return s ? s[String(y)] : null; }) })) });
    }
  }

  function renderGdppc(p) {
    const key = state.pcMode === "ppp" ? "gdppc_ppp" : "gdppc_usd";
    section(p, KO() ? "1인당 GDP" : "GDP per capita");
    const g2 = grid2(p);
    const tools = seg("pc", [["ppp", t("ppp")], ["usd", t("nominal")]], state.pcMode);
    const f1 = addFig(g2, { id: "pc-rank", title: KO() ? "1인당 GDP 순위" : "GDP per capita ranking", desc: unit(key) + " · " + t("latestNote"), tools });
    bindSeg(f1.el, "pc", (v) => { state.pcMode = v; render(); });
    rankChart(f1, "pc-rank", { items: rankItems(key, { withComp: true }), unit: unit(key), dec: 0 });
    const s2 = stack(g2);
    const usa = ser("gdppc_ppp", "USA") || [];
    lineChart(addFig(s2, { id: "pc-rel", title: KO() ? "미국 대비 1인당 GDP (PPP)" : "GDP per capita relative to the United States (PPP)", desc: KO() ? "미국 = 100" : "United States = 100", height: 300 }), "pc-rel", {
      x: yrs(), dec: 1, series: state.sel.filter((i) => i !== "USA").map((iso) => ({ name: nm(iso), color: colorOf(iso), data: (ser("gdppc_ppp", iso) || []).map((v, i) => (v != null && usa[i] ? v / usa[i] * 100 : null)) })),
    });
    lineChart(addFig(s2, { id: "pc-usd", title: KO() ? "1인당 GDP (명목)" : "GDP per capita (nominal)", desc: unit("gdppc_usd"), height: 300 }), "pc-usd", { x: yrs(), series: selSeries("gdppc_usd"), dec: 0 });
  }

  function renderFx(p) {
    section(p, KO() ? "연평균 공식 환율" : "Official annual exchange rates", KO() ? "WDI PA.NUS.FCRF, 미 달러 1단위당 자국통화. 값이 클수록 자국통화 약세입니다." : "WDI PA.NUS.FCRF, local currency per US dollar. Higher values mean a weaker currency.");
    const years = W.years.filter((y) => y >= 2006 && y <= latestYear("fx_official"));
    const isos = lacIsos().filter((iso) => ser("fx_official", iso));
    const chg = (iso, y) => { const a = val("fx_official", iso, y - 1), b = val("fx_official", iso, y); return a && b ? (a / b - 1) * 100 : null; };
    const fh = addFig(p, { id: "fx-heat", title: KO() ? "미 달러 대비 통화가치의 연간 변화" : "Annual change in currency value against the US dollar",
      desc: KO() ? "연평균 환율 기준 전년 대비 %. 파란색은 자국통화 강세, 빨간색은 약세입니다. 색은 ±25%에서 잘립니다." : "Year-on-year % change based on annual averages. Blue is appreciation and red depreciation. Colours are capped at ±25%.",
      scale: true, note: KO() ? `달러화 경제(${DOLLARISED.map(nm).join(", ")})와 고정환율 통화는 0에 가깝습니다. 베네수엘라와 아르헨티나는 화폐개혁과 급격한 절하로 값이 큽니다.` : `Dollarised economies (${DOLLARISED.map(nm).join(", ")}) and pegged currencies stay near zero. Venezuela and Argentina show large values because of redenominations and sharp depreciation.` });
    heatChart(fh, "fx-heat", { xs: years.map(String), ys: isos.map(nm), min: -25, max: 25, diverging: true, dec: 1, signed: true, suffix: "%",
      cell: (xi, yi) => { const v = chg(isos[yi], years[xi]); return v == null ? null : Math.max(-25, Math.min(25, v)); },
      raw: (xi, yi) => chg(isos[yi], years[xi]) });

    const g2 = grid2(p);
    const b = 2015;
    const fi0 = W.years.indexOf(2005);
    lineChart(addFig(g2, { id: "fx-index", title: KO() ? `통화가치 지수 (${b} = 100)` : `Currency value index (${b} = 100)`, desc: KO() ? "미 달러 대비, 2005년 이후, 로그 축. 100보다 낮으면 2015년보다 약세입니다." : "Against the US dollar, since 2005, log scale. Below 100 means weaker than in 2015.", height: 320 }), "fx-index", {
      x: yrs().slice(fi0), dec: 1, log: true,
      series: state.sel.filter((iso) => ser("fx_official", iso)).map((iso) => { const r0 = val("fx_official", iso, b); return { name: nm(iso), color: colorOf(iso), data: (ser("fx_official", iso) || []).slice(fi0).map((v) => (v && r0 ? r0 / v * 100 : null)) }; }),
    });
    rankChart(addFig(g2, { id: "fx-rank", title: KO() ? `${b}년 대비 통화가치 변화` : `Change in currency value since ${b}`, desc: KO() ? `미 달러 대비 %, ${latestYear("fx_official")}년 연평균 기준` : `% against the US dollar, ${latestYear("fx_official")} annual average` }), "fx-rank", {
      dec: 0, unit: "%", items: lacIsos().map((iso) => { const r = latest("fx_official", iso), r0 = val("fx_official", iso, b); return { iso, name: nm(iso), y: r.y, v: r.v && r0 ? (r0 / r.v - 1) * 100 : null, color: T.s[0] }; }).filter((i) => i.v != null && i.v > -99.9),
    });

    section(p, KO() ? "브라질 헤알과 멕시코 페소 (일별)" : "Brazilian real and Mexican peso (daily)", KO() ? "FRED H.10, jinawinwin/FRED_Exchange 저장소에서 가져온 값입니다." : "FRED H.10, taken from the jinawinwin/FRED_Exchange repository.");
    if (!FX.daily) { p.insertAdjacentHTML("beforeend", `<div class="empty">${t("noData")}</div>`); return; }
    const D = FX.daily;
    const wins = [["1y", KO() ? "1년" : "1Y", 1], ["3y", KO() ? "3년" : "3Y", 3], ["5y", KO() ? "5년" : "5Y", 5], ["all", KO() ? "2010년 이후" : "Since 2010", null]];
    const w = wins.find((x) => x[0] === state.fxWin);
    let i0 = 0;
    if (w[2]) { const last = new Date(D.dates[D.dates.length - 1]); last.setUTCFullYear(last.getUTCFullYear() - w[2]); const s = last.toISOString().slice(0, 10); i0 = D.dates.findIndex((d) => d >= s); }
    const dts = D.dates.slice(i0);
    const first = (arr) => { for (let i = i0; i < arr.length; i++) if (arr[i] != null) return arr[i]; return null; };
    const idx = (arr) => { const f = first(arr); return arr.slice(i0).map((v) => (v != null && f ? f / v * 100 : null)); };
    const fd = addFig(p, { id: "fx-daily", title: KO() ? "미 달러 대비 통화가치 지수" : "Currency value index against the US dollar", desc: KO() ? `기간 첫날 = 100, 원화 포함` : "First day of the window = 100, with the Korean won for reference",
      tools: seg("fxwin", wins.map((x) => [x[0], x[1]]), state.fxWin), height: 320 });
    bindSeg(fd.el, "fxwin", (v) => { state.fxWin = v; render(); });
    lineChart(fd, "fx-daily", { x: dts, dec: 1, series: [
      { name: KO() ? "브라질 헤알" : "Brazilian real", color: T.s[0], data: idx(D.BRL), ref: 100 },
      { name: KO() ? "멕시코 페소" : "Mexican peso", color: T.s[1], data: idx(D.MXN) },
      { name: KO() ? "한국 원" : "Korean won", color: T.s[2], data: idx(D.KRW) },
    ] });
    const g3 = grid2(p);
    const cross = (a) => D.dates.slice(i0).map((_, j) => { const k = D.KRW[i0 + j], x = a[i0 + j]; return k && x ? k / x : null; });
    lineChart(addFig(g3, { id: "fx-krwbrl", title: KO() ? "원/헤알" : "KRW per BRL", desc: KO() ? "헤알 1단위당 원, 달러 교차환율" : "Won per real, cross rate through the US dollar", height: 240 }), "fx-krwbrl", { x: dts, dec: 1, series: [{ name: KO() ? "원/헤알" : "KRW/BRL", color: T.s[0], data: cross(D.BRL) }] });
    lineChart(addFig(g3, { id: "fx-krwmxn", title: KO() ? "원/페소" : "KRW per MXN", desc: KO() ? "페소 1단위당 원, 달러 교차환율" : "Won per peso, cross rate through the US dollar", height: 240 }), "fx-krwmxn", { x: dts, dec: 2, series: [{ name: KO() ? "원/페소" : "KRW/MXN", color: T.s[1], data: cross(D.MXN) }] });
  }

  function renderMva(p) {
    section(p, KO() ? "제조업 부가가치" : "Manufacturing value added", KO() ? "World Bank WDI. 지역 집계는 회원국 합계로 계산합니다." : "World Bank WDI. Aggregates are computed from member totals.");
    const st = stack(p);
    lineChart(addFig(st, { id: "mva-share", title: KO() ? "GDP 대비 제조업 부가가치 비중" : "Manufacturing value added as a share of GDP", desc: unit("mva_gdp"), height: 320 }), "mva-share", { x: yrs(), series: selSeries("mva_gdp"), dec: 1, suffix: "%" });
    const g2 = grid2(p);
    rankChart(addFig(g2, { id: "mva-rank", title: KO() ? "제조업 부가가치 규모" : "Manufacturing value added", desc: unit("mva_usd") + " · " + t("latestNote") }), "mva-rank", { items: rankItems("mva_usd", { withComp: false }), unit: unit("mva_usd"), dec: 1 });
    rankChart(addFig(g2, { id: "mva-mht", title: KO() ? "중고위기술 제조업 비중" : "Medium and high-tech share of manufacturing", desc: unit("mht_share") + (KO() ? " · 회색은 비교 국가" : " · grey bars are comparators") }), "mva-mht", { items: rankItems("mht_share", { withComp: true }), unit: unit("mht_share"), dec: 1 });
    // sector composition
    const isos = lacIsos().filter((iso) => latest("srv_gdp", iso).v != null);
    const comp = isos.map((iso) => {
      const y = latest("ind_gdp", iso).y;
      const a = val("agr_gdp", iso, y), i = val("ind_gdp", iso, y), m = val("mva_gdp", iso, y), s = val("srv_gdp", iso, y);
      return { iso, y, a, m, oi: i != null && m != null ? i - m : i, s };
    }).filter((c) => [c.a, c.m, c.oi, c.s].some((v) => v != null)).sort((x, y) => (y.m || 0) - (x.m || 0));
    stackChart(addFig(p, { id: "mva-comp", title: KO() ? "산업별 부가가치 구성" : "Value added by sector", desc: KO() ? "GDP 대비 %, 국가별 최신 연도. 순생산물세 때문에 합계가 100이 아닐 수 있습니다. 제조업 비중 순." : "% of GDP, latest year. Totals can differ from 100 because of net taxes on products. Sorted by manufacturing share." }), "mva-comp", {
      horizontal: true, dec: 1, cats: comp.map((c) => `${nm(c.iso)} (${c.y})`),
      series: [
        { name: KO() ? "제조업" : "Manufacturing", color: T.s[0], data: comp.map((c) => c.m) },
        { name: KO() ? "기타 산업(광업·전기·건설)" : "Other industry (mining, utilities, construction)", color: T.s[1], data: comp.map((c) => c.oi) },
        { name: KO() ? "농림어업" : "Agriculture", color: T.s[2], data: comp.map((c) => c.a) },
        { name: KO() ? "서비스업" : "Services", color: T.s[3], data: comp.map((c) => c.s) },
      ],
    });
  }

  function renderTrade(p) {
    section(p, KO() ? "무역 구조" : "Trade structure");
    const g2 = grid2(p);
    rankChart(addFig(g2, { id: "tr-open", title: KO() ? "무역 개방도" : "Trade openness", desc: unit("trade_gdp") + " · " + t("latestNote") }), "tr-open", { items: rankItems("trade_gdp"), unit: unit("trade_gdp"), dec: 0 });
    lineChart(addFig(g2, { id: "tr-mexp", title: KO() ? "상품 수출" : "Merchandise exports", desc: unit("mexp"), height: 360 }), "tr-mexp", { x: yrs(), series: selSeries("mexp"), dec: 0 });
    const keys = [["x_manf", KO() ? "제조품" : "Manufactures"], ["x_food", KO() ? "식료품" : "Food"], ["x_agri", KO() ? "농업 원자재" : "Agricultural raw materials"],
      ["x_fuel", KO() ? "연료" : "Fuels"], ["x_ores", KO() ? "광석·금속" : "Ores and metals"]];
    const rows = lacIsos().map((iso) => {
      const y = latest("x_manf", iso).y; if (!y) return null;
      const v = keys.map((k) => val(k[0], iso, y));
      const sum = v.reduce((a, b) => a + (b || 0), 0);
      return { iso, y, v, other: Math.max(0, 100 - sum) };
    }).filter(Boolean).sort((a, b) => (b.v[0] || 0) - (a.v[0] || 0));
    stackChart(addFig(p, { id: "tr-comp", title: KO() ? "상품 수출 구성" : "Composition of merchandise exports", desc: KO() ? "상품 수출 대비 %, 국가별 최신 연도, 제조품 비중 순. 기타는 100에서 나머지를 뺀 값입니다." : "% of merchandise exports, latest year, sorted by manufactures. Other is the remainder to 100." }), "tr-comp", {
      horizontal: true, dec: 1, max: 100, cats: rows.map((r) => `${nm(r.iso)} (${r.y})`),
      series: keys.map((k, i) => ({ name: k[1], color: T.s[i], data: rows.map((r) => r.v[i]) })).concat([{ name: KO() ? "기타" : "Other", color: T.deemph, data: rows.map((r) => r.other) }]),
    });
    const g3 = grid2(p);
    rankChart(addFig(g3, { id: "tr-hitech", title: KO() ? "첨단기술 수출 비중" : "High-technology exports", desc: unit("hitech_share") + (KO() ? " · 회색은 비교 국가" : " · grey bars are comparators") }), "tr-hitech", { items: rankItems("hitech_share", { withComp: true }), unit: unit("hitech_share"), dec: 1 });
    rankChart(addFig(g3, { id: "tr-tariff", title: KO() ? "가중평균 실행관세율" : "Applied tariff, weighted mean", desc: "% · " + t("latestNote") }), "tr-tariff", { items: rankItems("tariff_wm", { withComp: true }), unit: "%", dec: 1 });
  }

  function renderInvest(p) {
    section(p, KO() ? "외국인직접투자" : "Foreign direct investment", KO() ? "국제수지 기준 순유입은 신규 투자와 재투자에서 투자 회수와 기업 간 대출 상환을 뺀 값입니다. 음수는 회수가 유입보다 큰 해를 뜻합니다." : "Net inflows on a balance-of-payments basis are new investment and reinvested earnings minus disinvestment and loan repayments. Negative values mark years when withdrawals exceeded inflows.");
    const g2 = grid2(p);
    groupChart(addFig(g2, { id: "fdi-lac", title: KO() ? "33개국 FDI 순유입" : "FDI net inflows, 33 economies", desc: unit("fdi_in"), height: 300 }), "fdi-lac", {
      cats: yrs(), catLabel: t("year"), dec: 0, series: [{ name: nm("LAC"), color: T.s[0], data: ser("fdi_in", "LAC") || [] }],
    });
    lineChart(addFig(g2, { id: "fdi-sel", title: KO() ? "FDI 순유입" : "FDI net inflows", desc: unit("fdi_in"), height: 300 }), "fdi-sel", { x: yrs(), series: selSeries("fdi_in").map((s, i) => Object.assign(s, i === 0 ? { ref: 0 } : {})), dec: 1 });
    const g3 = grid2(p);
    rankChart(addFig(g3, { id: "fdi-gdp", title: KO() ? "GDP 대비 FDI 순유입 (최근 5년 평균)" : "FDI net inflows as a share of GDP (last five years)", desc: unit("fdi_in_gdp") }), "fdi-gdp", { items: rankItems("fdi_in_gdp", { avg: 5 }), unit: unit("fdi_in_gdp"), dec: 1 });
    rankChart(addFig(g3, { id: "fdi-out", title: KO() ? "해외직접투자 순유출 (최근 5년 평균)" : "Outward FDI, net outflows (last five years)", desc: unit("fdi_out") }), "fdi-out", { items: rankItems("fdi_out", { avg: 5 }), unit: unit("fdi_out"), dec: 1 });
    section(p, KO() ? "개인송금" : "Personal remittances");
    const g4 = grid2(p);
    rankChart(addFig(g4, { id: "rem-gdp", title: KO() ? "GDP 대비 개인송금 수취" : "Personal remittances received", desc: unit("remit_gdp") + " · " + t("latestNote") }), "rem-gdp", { items: rankItems("remit_gdp"), unit: unit("remit_gdp"), dec: 1 });
    lineChart(addFig(g4, { id: "rem-sel", title: KO() ? "개인송금 수취" : "Personal remittances received", desc: unit("remit_usd"), height: 360 }), "rem-sel", { x: yrs(), series: selSeries("remit_usd"), dec: 1 });
  }

  function renderGvc(p) {
    if (!TV) { p.innerHTML = `<div class="empty">${t("noData")}</div>`; return; }
    const ty = TV.years, last = ty[ty.length - 1];
    const act = state.gvcAct;
    const actName = (c) => L(TV.acts.find((a) => a.code === c));
    section(p, KO() ? "OECD TiVA 2025로 본 가치사슬 참여" : "Value chain participation in OECD TiVA 2025",
      KO() ? `TiVA는 33개국 중 ${TIVA_LAC.map(nm).join(", ")} 7개국을 따로 다루며 나머지는 기타 세계에 들어갑니다. 자료는 ${ty[0]}–${last}년, jinawinwin/OECD_TiVA_GVC 저장소에서 가져옵니다.`
        : `TiVA covers seven of the 33 economies separately (${TIVA_LAC.map(nm).join(", ")}). The others are part of the rest of the world. Data ${ty[0]}–${last}, taken from the jinawinwin/OECD_TiVA_GVC repository.`);
    const bar = document.createElement("div"); bar.className = "selbar"; bar.style.padding = "0 0 12px";
    bar.innerHTML = `<div class="filter"><span class="filter-label">${KO() ? "국가" : "Economy"}</span><select id="gvc-iso">${TIVA_LAC.map((i) => `<option value="${i}"${i === state.gvcIso ? " selected" : ""}>${esc(nm(i))}</option>`).join("")}</select></div>` +
      `<div class="filter"><span class="filter-label">${KO() ? "산업" : "Industry"}</span>${seg("gvcact", [["_T", actName("_T")], ["C", actName("C")]], act)}</div>` +
      `<div class="filter"><span class="filter-label">${KO() ? "구성 연도" : "Year for shares"}</span><select id="gvc-year">${TV.src.years.slice().reverse().map((y) => `<option value="${y}"${y === (state.gvcYear || last) ? " selected" : ""}>${y}</option>`).join("")}</select></div>`;
    p.appendChild(bar);
    $("#gvc-iso", bar).addEventListener("change", (e) => { state.gvcIso = e.target.value; render(); });
    $("#gvc-year", bar).addEventListener("change", (e) => { state.gvcYear = +e.target.value; render(); });
    bindSeg(bar, "gvcact", (v) => { state.gvcAct = v; render(); });

    const g2 = grid2(p);
    const P = TV.part;
    const pick = (m, iso) => ((P[m] && P[m][act] && P[m][act][iso]) || []);
    lineChart(addFig(g2, { id: "gvc-trend", title: KO() ? `${nm(state.gvcIso)}의 후방·전방 참여` : `Backward and forward participation, ${nm(state.gvcIso)}`, desc: KO() ? `${actName(act)}, 총수출 대비 %` : `${actName(act)}, % of gross exports`, height: 300 }), "gvc-trend", {
      x: ty.map(String), dec: 1, suffix: "%", series: [
        { name: KO() ? "후방 참여 (수출 내 해외 부가가치)" : "Backward (foreign value added in exports)", short: KO() ? "후방" : "Backward", color: T.s[0], data: pick("back", state.gvcIso) },
        { name: KO() ? "전방 참여 (제3국 수출 내 자국 부가가치)" : "Forward (domestic value added in third-country exports)", short: KO() ? "전방" : "Forward", color: T.s[1], data: pick("fwd", state.gvcIso) },
      ],
    });
    const peers = TIVA_LAC.concat(["KOR", "CHN", "USA"]);
    const li = ty.length - 1;
    const rows = peers.map((iso) => ({ iso, b: pick("back", iso)[li], f: pick("fwd", iso)[li] })).filter((r) => r.b != null).sort((a, b) => (b.b + b.f) - (a.b + a.f));
    stackChart(addFig(g2, { id: "gvc-part", title: KO() ? `GVC 참여율 (${last})` : `GVC participation (${last})`, desc: KO() ? `${actName(act)}, 후방 + 전방, 총수출 대비 %` : `${actName(act)}, backward plus forward, % of gross exports`, height: 300 }), "gvc-part", {
      horizontal: true, dec: 1, cats: rows.map((r) => nm(r.iso)), series: [
        { name: KO() ? "후방" : "Backward", color: T.s[0], data: rows.map((r) => r.b) },
        { name: KO() ? "전방" : "Forward", color: T.s[1], data: rows.map((r) => r.f) },
      ],
    });

    const yr = String(state.gvcYear || last);
    const groups = TV.groups;
    const shareRows = (tab) => TIVA_LAC.map((iso) => { const d = tab.s[act] && tab.s[act][iso] && tab.s[act][iso][yr]; return d ? { iso, d } : null; }).filter(Boolean);
    const src = shareRows(TV.src), dst = shareRows(TV.dst);
    const g3 = grid2(p);
    stackChart(addFig(g3, { id: "gvc-src", title: KO() ? `수출에 들어간 해외 부가가치의 원천 (${yr})` : `Sources of foreign value added in exports (${yr})`, desc: KO() ? `${actName(act)}, 해외 부가가치 합계 = 100` : `${actName(act)}, total foreign value added = 100`, height: 260,
      note: KO() ? "TiVA 밖의 중남미 국가는 기타에 들어갑니다." : "LAC economies outside TiVA fall under Other." }), "gvc-src", {
      horizontal: true, dec: 1, max: 100, cats: src.map((r) => nm(r.iso)), series: groups.map((g, i) => ({ name: L(g), color: g.code === "OTH" ? T.deemph : T.s[i], data: src.map((r) => r.d[g.code]) })),
    });
    stackChart(addFig(g3, { id: "gvc-dst", title: KO() ? `해외 최종수요에 흡수된 자국 부가가치의 목적지 (${yr})` : `Destinations of domestic value added in foreign final demand (${yr})`, desc: KO() ? `${actName(act)}, 합계 = 100` : `${actName(act)}, total = 100`, height: 260 }), "gvc-dst", {
      horizontal: true, dec: 1, max: 100, cats: dst.map((r) => nm(r.iso)), series: groups.map((g, i) => ({ name: L(g), color: g.code === "OTH" ? T.deemph : T.s[i], data: dst.map((r) => r.d[g.code]) })),
    });

    const iy = TV.ind.years, iyi = iy.length - 1;
    const acts = TV.acts.filter((a) => /^C\d/.test(a.code) || a.code === "A" || a.code === "B");
    const IB = TV.ind.s.back;
    heatChart(addFig(p, { id: "gvc-heat", title: KO() ? `산업별 후방 참여 (${iy[iyi]})` : `Backward participation by industry (${iy[iyi]})`, desc: KO() ? "산업 총수출 대비 해외 부가가치 %. 색이 진할수록 수입 중간재 의존이 큽니다." : "Foreign value added as % of the industry's gross exports. Darker cells mark a larger reliance on imported inputs.", scale: true }), "gvc-heat", {
      xs: TIVA_LAC.map(nm), ys: acts.map((a) => L(a)), min: 0, max: 60, dec: 1, suffix: "%", rowLabel: KO() ? "산업" : "Industry",
      cell: (xi, yi) => { const s = IB[TIVA_LAC[xi]] && IB[TIVA_LAC[xi]][acts[yi].code]; const v = s ? s[iyi] : null; return v == null ? null : Math.min(60, v); },
      raw: (xi, yi) => { const s = IB[TIVA_LAC[xi]] && IB[TIVA_LAC[xi]][acts[yi].code]; return s ? s[iyi] : null; },
    });
  }

  function renderExplore(p) {
    section(p, KO() ? "지표 탐색" : "Indicator explorer", KO() ? "수집한 56개 WDI 지표를 모두 볼 수 있습니다. 순위는 상단 순위 범위를, 추이는 비교 대상을 따릅니다." : "All 56 collected WDI indicators. The ranking follows the scope selector and the trend follows the chosen series.");
    const streams = [["macro", KO() ? "거시" : "Macro"], ["structure", KO() ? "산업 구조" : "Structure"], ["trade", KO() ? "무역" : "Trade"], ["investment", KO() ? "투자·대외" : "Investment & external"], ["fx", KO() ? "환율" : "Exchange rates"], ["society", KO() ? "사회·인프라" : "Society & infrastructure"]];
    const opts = streams.map((s) => `<optgroup label="${esc(s[1])}">` + M.indicators.filter((i) => i.stream === s[0]).map((i) => `<option value="${i.key}"${i.key === state.expKey ? " selected" : ""}>${esc(L(i))}</option>`).join("") + `</optgroup>`).join("");
    const bar = document.createElement("div"); bar.className = "selbar"; bar.style.padding = "0 0 12px";
    bar.innerHTML = `<div class="filter"><span class="filter-label">${KO() ? "지표" : "Indicator"}</span><select id="exp-key">${opts}</select></div>`;
    p.appendChild(bar);
    $("#exp-key", bar).addEventListener("change", (e) => { state.expKey = e.target.value; render(); });
    const k = state.expKey, I = ind(k);
    const g2 = grid2(p);
    rankChart(addFig(g2, { id: "exp-rank", title: L(I), desc: `${unit(k)} · ${t("latestNote")}`, note: `WDI ${I.code}` + (KO() ? " · 회색은 비교 국가" : " · grey bars are comparators") }), "exp-rank", { items: rankItems(k, { withComp: true }), unit: unit(k), dec: I.dec });
    lineChart(addFig(g2, { id: "exp-trend", title: KO() ? "추이" : "Trend", desc: unit(k), height: 420, note: I.agg === "none" ? (KO() ? "이 지표는 지역 집계를 계산하지 않습니다." : "No regional aggregate is computed for this indicator.") : "" }), "exp-trend", { x: yrs(), series: selSeries(k), dec: I.dec });
  }

  function renderData(p) {
    const S = M.sources || {};
    section(p, KO() ? "자료 출처와 갱신 상태" : "Sources and update status");
    const stream = (k, lab) => { const s = S[k]; return s ? [lab, s.source || "", (s.fetched_at || "").replace("T", " ").slice(0, 16) + " UTC", s.edition ? String(s.edition) : ""] : [lab, KO() ? "아직 수집되지 않음" : "not collected yet", "", ""]; };
    const rows = [
      stream("wdi", KO() ? "거시·산업·무역·투자·환율·사회 (WDI)" : "Macro, structure, trade, investment, FX, society (WDI)"),
      stream("imf_weo", KO() ? "IMF WEO 전망" : "IMF WEO projections"),
      stream("fx_fred", KO() ? "일별 환율 (FRED)" : "Daily exchange rates (FRED)"),
      stream("fx_bis", KO() ? "월별 환율 (BIS)" : "Monthly exchange rates (BIS)"),
      stream("tiva", KO() ? "GVC (OECD TiVA)" : "GVC (OECD TiVA)"),
    ];
    const c1 = document.createElement("div"); c1.className = "card"; p.appendChild(c1);
    c1.innerHTML = `<div class="table-wrap" style="max-height:none;margin:0"><table class="doc-table">` + tableHtml([KO() ? "흐름" : "Stream", KO() ? "출처" : "Source", KO() ? "수집 시각" : "Collected", KO() ? "판" : "Edition"], rows).slice(7);
    const files = [
      ["data/macro/wdi_macro.csv", KO() ? "GDP, 1인당 GDP, 성장률, 물가, 인구, 실업, 경상수지, 부채, 외환보유액" : "GDP, GDP per capita, growth, prices, population, unemployment, current account, debt, reserves"],
      ["data/macro/imf_weo.csv", KO() ? "IMF WEO 실적과 전망" : "IMF WEO estimates and projections"],
      ["data/structure/wdi_structure.csv", KO() ? "제조업 부가가치, 산업 구성, 중고위기술 비중, 자원 지대" : "Manufacturing value added, sector shares, medium and high-tech share, resource rents"],
      ["data/trade/wdi_trade.csv", KO() ? "무역 개방도, 수출입, 수출 구성, 첨단기술 수출, 관세" : "Openness, exports and imports, export composition, high-tech exports, tariffs"],
      ["data/investment/wdi_investment.csv", KO() ? "FDI 유입·유출, 송금, 대외채무" : "FDI inflows and outflows, remittances, external debt"],
      ["data/fx/", KO() ? "WDI 공식 환율, FRED 일별·월별·연별 (BRL·MXN·KRW), BIS 월별" : "WDI official rates, FRED daily, monthly and annual (BRL, MXN, KRW), BIS monthly"],
      ["data/gvc/", KO() ? "TiVA 참여율, 산업별 지표, 해외 부가가치 원천, 부가가치 목적지" : "TiVA participation, industry indicators, sources of foreign value added, destinations"],
      ["data/society/wdi_society.csv", KO() ? "지니계수, 빈곤, 인터넷, 재생에너지, 연구개발, 물류성과" : "Gini, poverty, internet, renewables, R&D, logistics"],
      ["data/panel/lac_panel_wide.csv", KO() ? "국가 × 연도 × 56개 지표 패널 (R·Stata용)" : "Economy × year panel of 56 indicators (for R or Stata)"],
      ["data/panel/lac_aggregates.csv", KO() ? "33개국과 하위지역 집계, 표본 포괄률" : "Aggregates for the 33 economies and subregions with coverage"],
    ];
    section(p, KO() ? "저장소의 자료 파일" : "Data files in the repository");
    const two = document.createElement("div"); two.className = "two-col"; p.appendChild(two);
    two.innerHTML = `<div class="card method"><h3>${KO() ? "파일" : "Files"}</h3><ul>${files.map((f) => `<li><a href="${RAW + f[0]}"><code>${esc(f[0])}</code></a> ${esc(f[1])}</li>`).join("")}</ul></div>` +
      `<div class="card method"><h3>${KO() ? "계산 방법과 해석" : "Methods and interpretation"}</h3><ul>` +
      (KO() ? [
        "지역 집계는 합계 지표는 회원국 합계로, 비율 지표는 분자 합계를 분모 합계로 나누어 계산합니다. 회원국 인구의 90% 이상이 포함된 해만 표시합니다.",
        "성장률 집계는 두 해 모두 자료가 있는 회원국의 불변가격 GDP 합계로 계산합니다.",
        "쿠바는 2021년 이후 WDI GDP가 없고 IMF WEO에도 포함되지 않습니다.",
        "환율 지수는 달러당 자국통화 환율의 역수를 기준연도 100으로 맞춘 값입니다.",
        "TiVA 전방 참여는 Koopman et al. (2010)의 IV를 총수출로 나눈 값입니다.",
        "모든 지표는 국가 간 연관성을 보여 주며 인과관계를 뜻하지 않습니다.",
      ] : [
        "Aggregates sum members for level indicators and divide summed numerators by summed denominators for ratios. They are shown only when members with data hold at least 90% of the population.",
        "Aggregate growth uses the constant-price GDP of members with data in both years.",
        "Cuba has no WDI GDP after 2020 and is not covered by the IMF WEO.",
        "Currency value indices invert the local-currency-per-dollar rate and set the base year to 100.",
        "TiVA forward participation is the IV term of Koopman et al. (2010) divided by gross exports.",
        "All indicators describe associations between economies and do not imply causation.",
      ]).map((s) => `<li>${esc(s)}</li>`).join("") + `</ul></div>`;

    section(p, KO() ? "추가로 참고할 지표" : "Further indicators worth adding");
    const rec = KO() ? [
      ["ECLAC CEPALSTAT", "국가별 FDI 구성(지분, 재투자 수익, 기업 간 대출)과 투자 발표액, 지역 GDP 전망"],
      ["UNCTAD FDI 통계", "FDI 유입·유출 잔액, 그린필드 발표와 국경 간 M&A 건수·금액"],
      ["IMF CDIS·OECD FDI 통계", "투자국별 직접투자 잔액. 투자철수 연구에서 원천국을 나누는 데 쓰입니다."],
      ["UN Comtrade·CEPII BACI (HS6)", "중간재·자본재 수입과 대중국·대미 교역 구조, 품목별 RCA"],
      ["UNCTAD TRAINS·Kee-Nicita AVE·Global Trade Alert", "비관세조치와 무역정책 개입의 빈도와 관세상당치"],
      ["World Bank WGI·Enterprise Surveys", "정부 효과성, 규제 품질, 부패 통제와 기업 단위 애로 요인"],
      ["IMF Commodity Prices·BIS REER", "구리, 리튬, 대두, 원유 가격과 실질실효환율"],
      ["ILOSTAT 비공식 고용률·CEPALSTAT 불평등", "비공식 고용과 소득분배"],
      ["한국수출입은행 해외직접투자 통계·KITA 무역통계", "한국 기업의 중남미 투자와 교역"],
    ] : [
      ["ECLAC CEPALSTAT", "FDI components by country (equity, reinvested earnings, intercompany loans), announced investment and regional GDP outlooks"],
      ["UNCTAD FDI statistics", "FDI stocks, announced greenfield projects and cross-border M&A"],
      ["IMF CDIS and OECD FDI statistics", "Direct investment positions by investing economy, useful to separate source countries in divestment work"],
      ["UN Comtrade and CEPII BACI (HS6)", "Imports of intermediate and capital goods, trade with China and the US, product RCA"],
      ["UNCTAD TRAINS, Kee-Nicita AVEs, Global Trade Alert", "Frequency and ad valorem equivalents of non-tariff measures and trade policy interventions"],
      ["World Bank WGI and Enterprise Surveys", "Government effectiveness, regulatory quality, control of corruption and firm-level obstacles"],
      ["IMF commodity prices and BIS REER", "Copper, lithium, soybean and oil prices and real effective exchange rates"],
      ["ILOSTAT informality and CEPALSTAT inequality", "Informal employment and income distribution"],
      ["Korea Eximbank outward FDI and KITA trade statistics", "Korean investment in and trade with LAC"],
    ];
    const c3 = document.createElement("div"); c3.className = "card"; p.appendChild(c3);
    c3.innerHTML = `<div class="table-wrap" style="max-height:none;margin:0"><table class="doc-table">` + tableHtml([KO() ? "자료" : "Source", KO() ? "용도" : "Use"], rec).slice(7);

    section(p, KO() ? "지표 정의" : "Indicator definitions");
    const c4 = document.createElement("div"); c4.className = "card"; p.appendChild(c4);
    const aggName = { sum: KO() ? "합계" : "sum", ratio: KO() ? "비율" : "ratio", growth: KO() ? "성장률" : "growth", none: "–" };
    c4.innerHTML = `<div class="table-wrap" style="margin:0"><table class="doc-table">` + tableHtml(["key", "WDI", KO() ? "지표" : "Indicator", KO() ? "단위" : "Unit", KO() ? "흐름" : "Stream", KO() ? "집계" : "Aggregation"],
      M.indicators.map((i) => [i.key, i.code, L(i), KO() ? i.uko : i.uen, i.stream, aggName[i.agg]])).slice(7);
  }

  const RENDER = { overview: renderOverview, gdp: renderGdp, gdppc: renderGdppc, fx: renderFx, mva: renderMva, trade: renderTrade, invest: renderInvest, gvc: renderGvc, explore: renderExplore, data: renderData };

  /* ------------------------------------------------------------------ chrome */
  function renderChrome() {
    document.documentElement.lang = LANG;
    document.title = t("title");
    $("#title").textContent = t("title");
    $("#subtitle").textContent = t("subtitle")(M.latest.gdp_usd, M.built_at.slice(0, 10));
    $("#theme-btn").textContent = t("theme");
    $("#footer").textContent = t("footer");
    document.querySelectorAll("#lang-seg button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.lang === LANG)));
    $("#tabs").innerHTML = TABS.map((x) => `<button type="button" role="tab" id="tab-${x.id}" aria-selected="${x.id === state.tab}" aria-controls="panel" data-tab="${x.id}">${esc(t("tabs")[x.id])}</button>`).join("");
    document.querySelectorAll("#tabs button").forEach((b) => b.addEventListener("click", () => {
      state.tab = b.dataset.tab; try { history.pushState(null, "", "#" + state.tab); } catch (e) { /* frame may block URL updates */ } renderChrome(); render();
    }));
  }
  function renderSelbar() {
    const tab = TABS.find((x) => x.id === state.tab);
    const bar = $("#selbar");
    bar.hidden = !(tab.sel || tab.sub);
    $("#sel-label").parentElement.hidden = !tab.sel;
    $("#sub-filter").hidden = !tab.sub;
    $("#sel-label").textContent = t("selLabel");
    $("#sub-label").textContent = t("subLabel");
    $("#chips").innerHTML = state.sel.map((iso) => `<span class="chip"><span class="key" style="background:${colorOf(iso)}"></span>${esc(nm(iso))}<button type="button" data-rm="${iso}" aria-label="${esc(t("remove") + " " + nm(iso))}">×</button></span>`).join("");
    document.querySelectorAll("#chips [data-rm]").forEach((b) => b.addEventListener("click", () => { removeSel(b.dataset.rm); renderSelbar(); render(); }));
    const opt = (iso) => (state.sel.includes(iso) ? "" : `<option value="${iso}">${esc(nm(iso))}</option>`);
    const add = $("#add-sel");
    add.innerHTML = `<option value="">${esc(t("add"))}</option>` +
      `<optgroup label="${esc(t("groups").regions)}">${REGION_CODES.map(opt).join("")}</optgroup>` +
      M.subregions.map((s) => `<optgroup label="${esc(L(s))}">${M.countries.filter((c) => c.sub === s.code).map((c) => opt(c.iso3)).join("")}</optgroup>`).join("") +
      `<optgroup label="${esc(t("groups").comp)}">${M.comparators.map((c) => opt(c.iso3)).join("")}</optgroup>`;
    add.disabled = state.sel.length >= MAX_SEL;
    add.title = add.disabled ? t("maxSel") : "";
    add.onchange = () => { if (add.value) { addSel(add.value); renderSelbar(); render(); } };
    $("#sub-seg").innerHTML = [["ALL", t("all")]].concat(M.subregions.map((s) => [s.code, L(s)])).map((o) => `<button type="button" role="radio" data-v="${o[0]}" aria-checked="${o[0] === state.sub}">${esc(o[1])}</button>`).join("");
    document.querySelectorAll("#sub-seg button").forEach((b) => b.addEventListener("click", () => { state.sub = b.dataset.v; renderSelbar(); render(); }));
  }
  function render() {
    readTokens();
    disposeAll();
    renderSelbar();
    const app = $("#app");
    app.innerHTML = `<section class="panel" id="panel" role="tabpanel" aria-labelledby="tab-${state.tab}"></section>`;
    try { RENDER[state.tab]($("#panel")); } catch (e) { console.error(e); $("#panel").insertAdjacentHTML("beforeend", `<div class="empty">${esc(String(e))}</div>`); }
  }

  /* ------------------------------------------------------------------ boot */
  async function getJson(name, optional) {
    try { const r = await fetch("data/" + name, { cache: "no-cache" }); if (!r.ok) throw new Error(r.status); return await r.json(); }
    catch (e) { if (optional) return null; throw e; }
  }
  async function boot() {
    $("#loading").textContent = t("loading");
    try {
      [M, W, FX, TV] = await Promise.all([getJson("meta.json"), getJson("wdi.json"), getJson("fx.json", true), getJson("tiva.json", true)]);
      WEO = M.has && M.has.weo ? await getJson("weo.json", true) : null;
      FX = FX || {};
    } catch (e) { console.error(e); $("#app").innerHTML = `<p class="loading">${esc(t("loadFail"))}</p>`; return; }
    M.countries.forEach((c) => { NAME[c.iso3] = { ko: c.ko, en: c.en }; });
    M.comparators.forEach((c) => { NAME[c.iso3] = { ko: c.ko, en: c.en }; });
    M.regions.forEach((r) => { NAME[r.code] = { ko: r.ko, en: r.en }; });
    M.indicators.forEach((i) => { IND[i.key] = i; });
    readTokens();
    setSel(["LAC", "BRA", "MEX", "ARG", "CHL", "COL"]);
    const h = location.hash.replace("#", "");
    if (RENDER[h]) state.tab = h;
    renderChrome(); render();
    document.querySelectorAll("#lang-seg button").forEach((b) => b.addEventListener("click", () => {
      LANG = b.dataset.lang;
      try { const u = new URL(location.href); u.searchParams.set("lang", LANG); history.replaceState(null, "", u); } catch (e) { /* frame may block URL updates */ }
      renderChrome(); render();
    }));
    $("#theme-btn").addEventListener("click", () => {
      const next = isDark() ? "light" : "dark"; document.documentElement.dataset.theme = next;
      try { localStorage.setItem("lac-theme", next); } catch (e) { /* storage unavailable */ }
      render();
    });
    window.addEventListener("hashchange", () => {
      const id = location.hash.replace("#", "");
      if (RENDER[id] && id !== state.tab) { state.tab = id; renderChrome(); render(); window.scrollTo(0, 0); }
    });
    if (window.matchMedia) window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (!document.documentElement.dataset.theme) render(); });
  }
  function isDark() { const th = document.documentElement.dataset.theme; if (th) return th === "dark"; return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches; }
  boot();
})();
