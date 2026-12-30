// 팜어스 방문 통계 — /edit/stats 에서만 불러옵니다. 숫자는 /api/admin/stats 에서 받습니다.
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const fmt = (n) => Number(n || 0).toLocaleString("ko-KR");
  const DEVICES = { mobile: "휴대폰", pc: "PC", tablet: "태블릿" };
  const regions = new Intl.DisplayNames(["ko"], { type: "region" });
  const countryName = (code) => {
    if (code === "XX") return "알 수 없음";
    if (code === "T1") return "토르(익명 접속)";
    try {
      return regions.of(code) || code;
    } catch {
      return code;
    }
  };
  const METRIC = { visitors: ["방문자", "명"], views: ["조회수", "회"] };
  const SOURCES = [
    [/(^|\.)search\.naver\.com$/, "네이버 검색"],
    [/(^|\.)blog\.naver\.com$/, "네이버 블로그"],
    [/(^|\.)cafe\.naver\.com$/, "네이버 카페"],
    [/(^|\.)naver\.(com|me)$/, "네이버"],
    [/(^|\.)google\.[a-z.]+$|^com\.google\.android\.googlequicksearchbox$/, "구글"],
    [/(^|\.)daum\.net$/, "다음"],
    [/(^|\.)kakao\.com$|^com\.kakao\.talk$/, "카카오"],
    [/(^|\.)(youtube\.com|youtu\.be)$/, "유튜브"],
    [/(^|\.)instagram\.com$/, "인스타그램"],
    [/(^|\.)(facebook\.com|fb\.com)$/, "페이스북"],
    [/(^|\.)bing\.com$/, "빙"],
  ];
  const sourceName = (ref) => {
    if (ref === "internal") return "사이트 안에서 이동";
    return ref ? (SOURCES.find(([re]) => re.test(ref)) || [0, ref])[1] : "직접 입력·알 수 없음";
  };
  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const svg = (tag, attrs) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  };

  let data = null;
  let metric = "visitors";
  let request = 0;

  // 날짜 계산은 글자(YYYY-MM-DD)로만 합니다. 보는 기기의 시간대와 상관없습니다.
  const nextDay = (day) => new Date(Date.parse(day + "T00:00:00Z") + 86400000).toISOString().slice(0, 10);
  const label = (day) => (day.length === 7 ? `${+day.slice(0, 4)}년 ${+day.slice(5)}월` : `${+day.slice(5, 7)}월 ${+day.slice(8)}일`);
  const short = (day) => (day.length === 7 ? `${+day.slice(5)}월` : `${+day.slice(5, 7)}/${+day.slice(8)}`);

  // 방문이 없던 날은 0으로 채웁니다. 기록을 모으기 전 날짜는 넣지 않습니다. 1년은 달마다 묶습니다.
  function points() {
    const byDay = new Map(data.series.map((r) => [r.day, r]));
    const list = [];
    for (let day = data.since > data.from ? data.since : data.from; day <= data.today; day = nextDay(day)) {
      const r = byDay.get(day) || { visitors: 0, views: 0 };
      const key = data.days === 365 ? day.slice(0, 7) : day;
      let p = list[list.length - 1];
      if (p?.day !== key) list.push((p = { day: key, visitors: 0, views: 0 }));
      p.visitors += r.visitors;
      p.views += r.views;
    }
    return list;
  }

  function drawChart() {
    const pts = points();
    const [name, unit] = METRIC[metric];
    $("#chart-title").textContent = `${data.days === 365 ? "달별" : "날짜별"} ${name}`;
    for (const b of document.querySelectorAll("[data-metric]")) b.setAttribute("aria-pressed", String(b.dataset.metric === metric));
    const box = $("#chart");
    const W = Math.max(280, box.clientWidth);
    const H = 240;
    const top = 12;
    const base = H - 26;
    const max = Math.max(1, ...pts.map((p) => p[metric]));
    const mag = 10 ** Math.floor(Math.log10(max / 4 || 1));
    const step = Math.max(1, [1, 2, 5, 10].map((m) => m * mag).find((s) => s * 4 >= max) || 1);
    const ticks = Math.ceil(max / step);
    const left = fmt(ticks * step).length * 7 + 12;
    const y = (v) => base - (v / (ticks * step)) * (base - top);
    const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "group", "aria-label": `${name} 그래프` });
    for (let i = 0; i <= ticks; i++) {
      root.append(svg("line", { class: "grid", x1: left, x2: W, y1: y(i * step), y2: y(i * step) }));
      const t = svg("text", { x: left - 8, y: y(i * step) + 4, "text-anchor": "end" });
      t.textContent = fmt(i * step);
      root.append(t);
    }
    const tip = el("div", undefined, "tip");
    tip.hidden = true;
    const slot = (W - left) / pts.length;
    const bw = Math.max(1, Math.min(24, slot - 2));
    const every = Math.ceil(56 / slot);
    pts.forEach((p, i) => {
      const cx = left + slot * (i + 0.5);
      const g = svg("g", {});
      const h = base - y(p[metric]);
      const r = Math.min(4, bw / 2, h);
      if (h > 0) {
        const x = cx - bw / 2;
        g.append(svg("path", { class: "bar", d: `M${x} ${base}V${base - h + r}Q${x} ${base - h} ${x + r} ${base - h}H${x + bw - r}Q${x + bw} ${base - h} ${x + bw} ${base - h + r}V${base}Z` }));
      }
      const hit = svg("rect", { class: "hit", x: cx - slot / 2, y: 0, width: slot, height: base, tabindex: 0, role: "img", "aria-label": `${label(p.day)} ${name} ${fmt(p[metric])}${unit}` });
      const show = () => {
        tip.replaceChildren(el("strong", fmt(p[metric]) + unit), ` ${label(p.day)}`);
        tip.hidden = false;
        const half = tip.offsetWidth / 2;
        tip.style.left = Math.min(W - half, Math.max(half, cx)) + "px";
      };
      const hide = () => (tip.hidden = true);
      hit.addEventListener("pointerenter", show);
      hit.addEventListener("focus", show);
      hit.addEventListener("pointerleave", hide);
      hit.addEventListener("blur", hide);
      g.append(hit);
      root.append(g);
      // 마지막 날(오늘)부터 거꾸로 띄엄띄엄 날짜를 적습니다.
      if ((pts.length - 1 - i) % every === 0) {
        const t = svg("text", { x: Math.min(cx, W - 19), y: H - 6, "text-anchor": "middle" });
        t.textContent = short(p.day);
        root.append(t);
      }
    });
    box.replaceChildren(root, tip);
    table("#series", ["날짜", "방문자", "조회수"], [...pts].reverse().map((p) => [label(p.day), fmt(p.visitors), fmt(p.views)]));
  }

  function table(sel, heads, rows) {
    const head = el("tr");
    for (const h of heads) {
      const th = el("th", h);
      th.scope = "col";
      head.append(th);
    }
    const thead = el("thead");
    thead.append(head);
    const tbody = el("tbody");
    for (const cells of rows) {
      const tr = el("tr");
      for (const c of cells) {
        const td = el("td");
        td.append(c);
        tr.append(td);
      }
      tbody.append(tr);
    }
    $(sel).replaceChildren(thead, tbody);
  }

  function bars(sel, rows, unit) {
    if (!rows.length) return $(sel).replaceChildren(el("p", "이 기간에는 기록이 없어요.", "empty"));
    const max = Math.max(...rows.map((r) => r.value));
    $(sel).replaceChildren(
      ...rows.map((r) => {
        const row = el("div", undefined, "row");
        const line = el("div");
        const name = el("span", undefined, "name");
        name.append(r.name);
        line.append(name, el("span", fmt(r.value) + unit, "num"));
        const bar = el("i");
        bar.style.width = (r.value / max) * 100 + "%";
        row.append(line, bar);
        return row;
      }),
    );
  }

  const pageLink = (p) => {
    const a = el("a", p.path === "/" ? "홈" : p.title || p.path);
    a.href = encodeURI(p.path);
    a.title = p.path;
    a.target = "_blank";
    a.rel = "noopener";
    return a;
  };

  function draw() {
    const on = (day) => data.series.find((r) => r.day === day) || { visitors: 0, views: 0 };
    const sum = (k) => data.series.reduce((n, r) => n + r[k], 0);
    const yesterday = new Date(Date.parse(data.today + "T00:00:00Z") - 86400000).toISOString().slice(0, 10);
    const period = data.days === 365 ? "최근 1년" : `최근 ${data.days}일`;
    const compare = (k) => {
      const before = data.previous?.[k];
      if (!before) return "";
      const pct = Math.round(((sum(k) - before) / before) * 100);
      return `이전 기간보다 ${pct > 0 ? "+" : ""}${pct}%`;
    };
    const tile = (name, value, small) => {
      const t = el("div", undefined, "tile");
      t.append(el("span", name), el("strong", value));
      if (small) t.append(el("small", small));
      return t;
    };
    const t = on(data.today);
    const y = on(yesterday);
    $("#tiles").replaceChildren(
      tile("오늘 방문자", fmt(t.visitors) + "명", `조회수 ${fmt(t.views)}회`),
      tile("어제 방문자", data.since <= yesterday ? fmt(y.visitors) + "명" : "–", data.since <= yesterday ? `조회수 ${fmt(y.views)}회` : "기록 전"),
      tile(`${period} 방문자`, fmt(sum("visitors")) + "명", compare("visitors")),
      tile(`${period} 조회수`, fmt(sum("views")) + "회", compare("views")),
    );
    drawChart();
    bars("#pages", data.pages.map((p) => ({ name: pageLink(p), value: p.views })), "회");
    const refs = new Map();
    for (const r of data.refs) refs.set(sourceName(r.ref), (refs.get(sourceName(r.ref)) || 0) + r.views);
    bars("#refs", [...refs].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 12), "회");
    bars("#devices", data.devices.map((d) => ({ name: DEVICES[d.device] || d.device, value: d.visitors })), "명");
    bars("#countries", data.countries.map((c) => ({ name: countryName(c.country), value: c.visitors })), "명");
    // 국가는 방문 기록보다 늦게 모으기 시작했습니다. 그 전 방문은 국가를 알 수 없습니다.
    $("#country-note").textContent =
      data.countrySince && data.countrySince > data.since && data.countrySince > data.from ? `${label(data.countrySince)}부터 모은 기록이에요.` : "";
    const time = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
    table("#recent", ["시각", "페이지", "들어온 경로", "기기"], data.recent.map((r) => [time.format(r.at), pageLink(r), sourceName(r.ref), DEVICES[r.device] || r.device]));
  }

  async function load(days) {
    const mine = ++request;
    const note = $("#note");
    for (const b of document.querySelectorAll("[data-days]")) b.setAttribute("aria-pressed", String(+b.dataset.days === days));
    $("#stats").setAttribute("aria-busy", "true");
    note.classList.remove("err");
    try {
      const res = await fetch(`/api/admin/stats?days=${days}`);
      if (res.status === 401) return location.reload(); // 로그인이 끝났으면 로그인 화면이 나옵니다.
      const d = await res.json();
      if (!res.ok || !d.ok) throw new Error();
      if (mine !== request) return;
      data = d;
      $("#body").hidden = !d.since;
      note.textContent = !d.since
        ? "아직 방문 기록이 없어요. 방문자가 페이지를 열면 여기에 바로 나타나요."
        : d.since > d.from
          ? `${label(d.since)}부터 모은 기록이에요. 그 전 방문은 남아 있지 않아요.`
          : "";
      if (d.since) draw();
    } catch {
      if (mine !== request) return;
      note.textContent = "통계를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.";
      note.classList.add("err");
    }
    $("#stats").setAttribute("aria-busy", "false");
  }

  for (const b of document.querySelectorAll("[data-days]")) b.addEventListener("click", () => load(+b.dataset.days));
  for (const b of document.querySelectorAll("[data-metric]")) {
    b.addEventListener("click", () => {
      metric = b.dataset.metric;
      drawChart();
    });
  }
  let width = innerWidth;
  addEventListener("resize", () => {
    if (innerWidth === width || !data?.since) return;
    width = innerWidth;
    drawChart();
  });
  load(30);
})();
