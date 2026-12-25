// 팜어스 화면 편집 — /edit/ 주소에서만 불러옵니다.
// 점선 칸을 눌러 글을 고치고, 아래 도구 막대로 글씨체·색·크기·자간·정렬을 바꾸고,
// 칸 테두리의 손잡이로 크기와 위치를 바꾸고, 새 글 칸·사진을 넣거나 지운 뒤 [저장]을 누르면 사이트에 반영됩니다.
(() => {
  "use strict";
  const CFG = window.FARMUS_EDIT || { path: "/" };
  const FONTS = CFG.fonts || {};
  const cssOf = typeof CFG.cssOf === "function" ? CFG.cssOf : () => "";

  const isImg = (el) => el.tagName === "IMG";
  const isNew = (el) => el.hasAttribute("data-fe-new");
  const keyOf = (el) => el.dataset.e;
  const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, n);

  const orig = new Map(); // 원래 칸: 열쇠 → 처음 HTML(또는 사진 주소)
  const contentDirty = new Map(); // 원래 칸 글·사진 수정: 열쇠 → { kind, el, value?: null, dataUrl?, url? }
  const styleOf = new Map(); // 열쇠 → 지금 꾸밈
  const styleSaved = new Map(); // 열쇠 → 저장된 꾸밈(비교용 글)
  const baseStyle = new Map(); // 열쇠 → 페이지에 원래 있던 style
  const newBoxes = new Map(); // 새 칸: 열쇠 → { after, tag, el, dataUrl?, url? }
  const newSaved = new Map(); // 새 칸: 열쇠 → 저장된 값(비교용 글)
  const deletedNew = new Set(); // 저장됐던 새 칸 중 지운 것
  let current = null;
  let savedRange = null;
  let saving = false;
  let leaving = false;
  let dragEnd = 0; // 손잡이를 끌고 놓을 때 생기는 '누르기'로 칸 고르기가 풀리지 않게

  // 꾸밈 비교용: 열쇠 순서와 상관없이 같은 글이 나오게, 사진 표시(img)만 남은 꾸밈은 빈 꾸밈으로
  const sj = (st) => {
    const keys = Object.keys(st || {})
      .filter((k) => st[k] !== undefined && st[k] !== null && st[k] !== "")
      .sort();
    if (keys.length === 1 && keys[0] === "img") return "{}";
    return JSON.stringify(Object.fromEntries(keys.map((k) => [k, st[k]])));
  };

  // ── 아래쪽 도구 막대 ──
  const fontOptions =
    '<option value="">글씨체 (원래대로)</option>' + Object.entries(FONTS).map(([k, f]) => `<option value="${k}" style="font-family:${f.css.replace(/"/g, "'")}">${f.label}</option>`).join("");
  const dock = document.createElement("div");
  dock.id = "fe-dock";
  dock.innerHTML = `
  <div class="fe-tools" aria-label="칸 꾸미기">
    <span class="fe-target">칸을 눌러 고르세요</span>
    <span class="fe-grp fe-txt">
      <select class="fe-font" title="글씨체">${fontOptions}</select>
      <button type="button" class="fe-size-dn" title="글씨 작게">가-</button>
      <input class="fe-size" type="number" min="8" max="200" step="1" title="글씨 크기(px)">
      <button type="button" class="fe-size-up" title="글씨 크게">가+</button>
      <button type="button" class="fe-b" title="굵게 (Ctrl+B)"><b>B</b></button>
      <button type="button" class="fe-i" title="기울임 (Ctrl+I)"><i>I</i></button>
      <button type="button" class="fe-u" title="밑줄 (Ctrl+U) — 글자를 골라서"><u>U</u></button>
      <label class="fe-color" title="글자 색"><span>가</span><input class="fe-fg" type="color"></label>
      <label class="fe-color fe-bgc" title="배경 색 (글자를 고르면 형광펜)"><span>▧</span><input class="fe-bg" type="color" value="#fff3a0"></label>
      <button type="button" class="fe-bg-x" title="배경 색 없애기">▧✕</button>
      <label class="fe-num" title="자간 (%) — 글자 사이 간격">자간<input class="fe-ls" type="number" min="-30" max="100" step="1"></label>
      <label class="fe-num" title="줄 간격 (배)">줄<input class="fe-lh" type="number" min="0.6" max="4" step="0.1"></label>
    </span>
    <span class="fe-grp fe-txt" title="글 정렬"><span class="fe-lbl">정렬</span>
      <button type="button" data-align="left" title="글 왼쪽 정렬">왼쪽</button>
      <button type="button" data-align="center" title="글 가운데 정렬">가운데</button>
      <button type="button" data-align="right" title="글 오른쪽 정렬">오른쪽</button>
      <button type="button" data-align="justify" title="글 양쪽 정렬">양쪽</button>
    </span>
    <span class="fe-grp" title="칸 위치"><span class="fe-lbl">칸</span>
      <button type="button" data-place="left" title="칸을 왼쪽에 붙이기">칸◀</button>
      <button type="button" data-place="center" title="칸을 가운데에 두기">칸■</button>
      <button type="button" data-place="right" title="칸을 오른쪽에 붙이기">칸▶</button>
      <button type="button" data-place="float-left" class="fe-imgonly" title="사진을 왼쪽에 두고 글이 옆으로 흐르게">사진◀글</button>
      <button type="button" data-place="float-right" class="fe-imgonly" title="사진을 오른쪽에 두고 글이 옆으로 흐르게">글▶사진</button>
      <label class="fe-num" title="칸 안쪽 여백(px)">여백<input class="fe-pad" type="number" min="0" max="200" step="2"></label>
      <label class="fe-num fe-imgonly" title="사진 모서리 둥글게(px)">모서리<input class="fe-radius" type="number" min="0" max="400" step="2"></label>
      <button type="button" class="fe-fit" title="칸 크기·위치를 원래대로">↺ 크기·위치</button>
    </span>
    <span class="fe-grp">
      <button type="button" class="fe-add-p" title="고른 칸 아래에 새 글 칸 넣기">＋ 글</button>
      <button type="button" class="fe-add-h" title="고른 칸 아래에 새 제목 칸 넣기">＋ 제목</button>
      <button type="button" class="fe-add-img" title="고른 칸 아래에 사진 넣기">＋ 사진</button>
      <button type="button" class="fe-swap fe-imgonly" title="사진 바꾸기 (사진을 두 번 눌러도 돼요)">🖼 바꾸기</button>
      <button type="button" class="fe-del" title="칸 지우기">🗑 지우기</button>
      <button type="button" class="fe-reset" title="이 칸의 글·사진·꾸밈을 처음대로">이 칸 원래대로</button>
    </span>
  </div>
  <div class="fe-side">
    <strong>✏️ 화면 편집</strong><span class="fe-count">수정 없음</span>
    <button type="button" class="fe-save">저장</button><button type="button" class="fe-undo">모두 취소</button>
    <a href="/admin">📝 게시판</a><a href="/edit/stats" target="_blank" rel="noopener">📊 방문 통계</a><button type="button" class="fe-exit">편집 끝내기</button><button type="button" class="fe-logout">로그아웃</button>
    <button type="button" class="fe-fold" title="도구 막대 접기/펴기">도구 접기</button>
    <p class="fe-msg" aria-live="polite"></p>
  </div>`;
  document.body.append(dock);
  const $ = (s) => dock.querySelector(s);
  const $$ = (s) => [...dock.querySelectorAll(s)];
  const msg = (t, err) => {
    $(".fe-msg").textContent = t;
    $(".fe-msg").classList.toggle("err", !!err);
  };
  const padBody = () => {
    document.body.style.paddingBottom = dock.offsetHeight + 12 + "px";
  };

  // ── 고른 칸 테두리와 손잡이 ──
  const frame = document.createElement("div");
  frame.id = "fe-frame";
  frame.hidden = true;
  frame.innerHTML =
    '<span class="fe-grip" data-h="move" title="끌어서 옮기기">✥</span>' +
    '<span class="fe-h fe-h-e" data-h="e" title="끌어서 너비 조절"></span>' +
    '<span class="fe-h fe-h-s" data-h="s" title="끌어서 높이 조절"></span>' +
    '<span class="fe-h fe-h-se" data-h="se" title="끌어서 크기 조절"></span>' +
    '<span class="fe-size-tip"></span>';
  document.body.append(frame);
  const placeFrame = () => {
    if (!current || !current.isConnected) {
      frame.hidden = true;
    } else {
      const r = current.getBoundingClientRect();
      frame.hidden = false;
      frame.style.left = r.left + scrollX + "px";
      frame.style.top = r.top + scrollY + "px";
      frame.style.width = r.width + "px";
      frame.style.height = r.height + "px";
    }
    requestAnimationFrame(placeFrame);
  };
  requestAnimationFrame(placeFrame);

  // ── 저장할 글 정리: 허용된 꾸밈만 남깁니다. 서버에서도 한 번 더 정리합니다. ──
  const ALLOWED = { STRONG: [], B: [], EM: [], I: [], U: [], A: ["href", "class", "target", "rel"], SPAN: ["class", "style"], BR: [] };
  const clean = (node) => {
    for (const ch of [...node.childNodes]) {
      if (ch.nodeType === 3) continue;
      if (ch.nodeType !== 1) {
        ch.remove();
        continue;
      }
      clean(ch);
      if (ch.tagName === "DIV" || ch.tagName === "P") {
        ch.before(document.createElement("br"));
        ch.replaceWith(...ch.childNodes);
        continue;
      }
      if (ch.tagName === "FONT") {
        // 브라우저가 가끔 만드는 <font color> 를 <span style> 로
        const s = document.createElement("span");
        if (ch.getAttribute("color")) s.style.color = ch.getAttribute("color");
        s.append(...ch.childNodes);
        ch.replaceWith(s);
        if (!s.getAttribute("style")) s.replaceWith(...s.childNodes);
        continue;
      }
      if (!ALLOWED[ch.tagName]) {
        ch.replaceWith(...ch.childNodes);
        continue;
      }
      for (const a of [...ch.attributes]) if (!ALLOWED[ch.tagName].includes(a.name)) ch.removeAttribute(a.name);
      if (ch.tagName === "SPAN" && !ch.attributes.length) ch.replaceWith(...ch.childNodes);
      else if (ch.tagName === "SPAN" && !ch.textContent) ch.remove();
    }
  };
  const valueOf = (el) => {
    const t = document.createElement("div");
    t.innerHTML = el.innerHTML;
    clean(t);
    return t.innerHTML.replace(/&nbsp;| /g, " ").replace(/^(<br>)+|(<br>)+$/g, "").trim();
  };

  // ── 바뀐 것 모으기 ──
  const boxValue = (key) => {
    const b = newBoxes.get(key);
    const v = { after: b.after, tag: b.tag, style: styleOf.get(key) || {} };
    if (b.tag === "img") v.src = b.url || (b.dataUrl ? "pending:" + b.dataUrl.length : b.el.getAttribute("src"));
    else v.html = valueOf(b.el);
    return v;
  };
  const boxJson = (key) => {
    const v = boxValue(key);
    return JSON.stringify({ ...v, style: JSON.parse(sj(v.style)) });
  };
  const styleChanges = () => [...styleOf].filter(([k, st]) => !k.startsWith("n") && sj(st) !== styleSaved.get(k)).map(([k]) => k);
  const newChanges = () => [...newBoxes.keys()].filter((k) => boxJson(k) !== newSaved.get(k));
  const pendingCount = () => contentDirty.size + styleChanges().length + newChanges().length + deletedNew.size;

  const refresh = () => {
    const n = pendingCount();
    $(".fe-count").textContent = n ? `${n}곳 수정됨 (저장 전)` : "수정 없음";
    $(".fe-save").disabled = !n || saving;
    $(".fe-undo").disabled = !n || saving;
    const has = !!current;
    const img = has && isImg(current);
    for (const b of $$(".fe-tools button, .fe-tools input, .fe-tools select")) b.disabled = !has;
    for (const b of $$(".fe-txt button, .fe-txt input, .fe-txt select")) b.disabled = !has || img;
    for (const b of $$(".fe-imgonly")) b.hidden = !img;
    for (const b of $$(".fe-imgonly input")) b.disabled = !img;
    if (!has) {
      $(".fe-target").textContent = "칸을 눌러 고르세요";
      return;
    }
    const key = keyOf(current);
    const st = styleOf.get(key) || {};
    const kind = isImg(current) ? "사진" : /^H\d/.test(current.tagName) ? "제목 칸" : "글 칸";
    const scope = key.startsWith("g") ? " · 모든 페이지 공통" : isNew(current) ? " · 새로 넣음" : "";
    const sel = !img && savedRange && !savedRange.collapsed ? " → 고른 글자에만 적용" : "";
    $(".fe-target").textContent = `${kind}${scope}${sel}`;
    $(".fe-del").textContent = isNew(current) ? "🗑 지우기" : st.hide ? "👁 다시 보이기" : "🙈 숨기기";
    $(".fe-del").title = isNew(current) ? "새로 넣은 칸을 지웁니다" : "원래 있던 칸은 숨깁니다 (다시 보이게 할 수 있어요)";
    $(".fe-reset").hidden = isNew(current) || !(current.hasAttribute("data-edited") || contentDirty.has(key) || sj(st) !== "{}");
    for (const b of $$("[data-align]")) b.classList.toggle("on", st.align === b.dataset.align);
    for (const b of $$("[data-place]")) b.classList.toggle("on", st.place === b.dataset.place);
    $(".fe-b").classList.toggle("on", st.weight >= 600);
    $(".fe-i").classList.toggle("on", !!st.italic);
  };

  // 고른 칸의 지금 값을 도구 막대에 보여 줍니다.
  const rgbHex = (c) => {
    const m = String(c).match(/\d+(\.\d+)?/g);
    if (!m || m.length < 3) return "#000000";
    return "#" + m.slice(0, 3).map((v) => Math.round(+v).toString(16).padStart(2, "0")).join("");
  };
  const fillControls = () => {
    if (!current) return;
    const st = styleOf.get(keyOf(current)) || {};
    const cs = getComputedStyle(current);
    const fs = parseFloat(cs.fontSize) || 16;
    $(".fe-font").value = st.font || "";
    $(".fe-size").value = st.size || Math.round(fs);
    $(".fe-fg").value = st.color || rgbHex(cs.color);
    $(".fe-ls").value = st.ls !== undefined ? Math.round(st.ls * 100) : cs.letterSpacing === "normal" ? 0 : Math.round((parseFloat(cs.letterSpacing) / fs) * 100);
    $(".fe-lh").value = st.lh || (cs.lineHeight === "normal" ? 1.5 : Math.round((parseFloat(cs.lineHeight) / fs) * 10) / 10);
    $(".fe-pad").value = st.pad || 0;
    $(".fe-radius").value = st.radius || 0;
  };

  function select(el) {
    if (current === el) return;
    current = el;
    savedRange = null;
    fillControls();
    refresh();
  }

  // ── 꾸밈 적용 ──
  function applyStyle(el) {
    const key = keyOf(el);
    const st = styleOf.get(key) || {};
    const base = baseStyle.get(key) || "";
    const css = cssOf(st, FONTS, true);
    if (base || css) el.setAttribute("style", (base ? base.replace(/;?\s*$/, ";") : "") + css);
    else el.removeAttribute("style");
    el.classList.toggle("fe-hidden", !!st.hide);
  }
  // 칸 전체에 꾸밈 하나 바꾸기
  function setBox(field, value) {
    if (!current) return;
    const st = styleOf.get(keyOf(current));
    if (value === undefined || value === null || value === "") delete st[field];
    else st[field] = value;
    if (isImg(current)) st.img = true;
    applyStyle(current);
    refresh();
  }
  // 고른 글자만 <span style> 로 감싸 꾸밉니다. 고른 글자가 없으면 false.
  function wrapSelection(props) {
    if (!current || isImg(current)) return false;
    const r = savedRange;
    if (!r || r.collapsed || !current.contains(r.commonAncestorContainer)) return false;
    const span = document.createElement("span");
    for (const [k, v] of Object.entries(props)) span.style.setProperty(k, v);
    const frag = r.extractContents();
    for (const s of frag.querySelectorAll("span[style]")) {
      for (const k of Object.keys(props)) s.style.removeProperty(k);
      if (!s.getAttribute("style")) s.replaceWith(...s.childNodes);
    }
    span.append(frag);
    r.insertNode(span);
    const nr = document.createRange();
    nr.selectNodeContents(span);
    savedRange = nr;
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(nr);
    contentChanged(current);
    return true;
  }
  const restoreSelection = () => {
    if (!savedRange || !current) return false;
    current.focus();
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(savedRange);
    return true;
  };
  document.addEventListener("selectionchange", () => {
    const s = getSelection();
    if (!s.rangeCount || !current || isImg(current)) return;
    const r = s.getRangeAt(0);
    if (!current.contains(r.commonAncestorContainer)) return; // 도구 막대를 누르는 동안에는 고른 글자를 기억해 둡니다.
    savedRange = r.collapsed ? null : r.cloneRange();
    refresh();
  });

  // 도구 막대 단추가 글 칸의 커서를 빼앗지 않게
  dock.addEventListener("mousedown", (e) => {
    if (e.target.closest("button")) e.preventDefault();
  });

  $(".fe-font").addEventListener("change", (e) => {
    const k = e.target.value;
    if (k && wrapSelection({ "font-family": FONTS[k].css })) return;
    setBox("font", k);
  });
  const setSize = (v) => {
    v = Math.max(8, Math.min(200, Math.round(+v || 0)));
    if (!v) return;
    $(".fe-size").value = v;
    if (wrapSelection({ "font-size": v + "px" })) return;
    setBox("size", v);
  };
  $(".fe-size").addEventListener("change", (e) => setSize(e.target.value));
  $(".fe-size-up").addEventListener("click", () => setSize(+$(".fe-size").value + 2));
  $(".fe-size-dn").addEventListener("click", () => setSize(+$(".fe-size").value - 2));
  $(".fe-fg").addEventListener("input", (e) => {
    if (savedRange && !savedRange.collapsed) return; // 고른 글자는 색을 다 고른 뒤(change) 한 번에
    setBox("color", e.target.value);
  });
  $(".fe-fg").addEventListener("change", (e) => {
    if (!wrapSelection({ color: e.target.value })) setBox("color", e.target.value);
  });
  $(".fe-bg").addEventListener("input", (e) => {
    if (savedRange && !savedRange.collapsed) return;
    setBox("bg", e.target.value);
  });
  $(".fe-bg").addEventListener("change", (e) => {
    if (!wrapSelection({ "background-color": e.target.value })) setBox("bg", e.target.value);
  });
  $(".fe-bg-x").addEventListener("click", () => setBox("bg", null));
  $(".fe-ls").addEventListener("change", (e) => {
    const v = Math.max(-30, Math.min(100, Math.round(+e.target.value || 0))) / 100;
    if (wrapSelection({ "letter-spacing": v + "em" })) return;
    setBox("ls", v);
  });
  $(".fe-lh").addEventListener("change", (e) => setBox("lh", +e.target.value || null));
  $(".fe-pad").addEventListener("change", (e) => setBox("pad", +e.target.value || null));
  $(".fe-radius").addEventListener("change", (e) => setBox("radius", +e.target.value || null));
  const inlineCmd = (cmd, field, on) => {
    if (savedRange && !savedRange.collapsed && restoreSelection()) {
      document.execCommand(cmd);
      contentChanged(current);
      return;
    }
    if (!field) {
      msg("밑줄은 글자를 먼저 골라서(끌어서) 눌러 주세요.");
      return;
    }
    const st = styleOf.get(keyOf(current));
    setBox(field, st[field] && (field !== "weight" || st.weight >= 600) ? null : on);
  };
  $(".fe-b").addEventListener("click", () => inlineCmd("bold", "weight", 700));
  $(".fe-i").addEventListener("click", () => inlineCmd("italic", "italic", true));
  $(".fe-u").addEventListener("click", () => inlineCmd("underline"));
  for (const b of $$("[data-align]")) {
    b.addEventListener("click", () => {
      const st = styleOf.get(keyOf(current));
      setBox("align", st.align === b.dataset.align ? null : b.dataset.align);
    });
  }
  for (const b of $$("[data-place]")) {
    b.addEventListener("click", () => {
      const st = styleOf.get(keyOf(current));
      setBox("place", st.place === b.dataset.place ? null : b.dataset.place);
    });
  }
  $(".fe-fit").addEventListener("click", () => {
    const st = styleOf.get(keyOf(current));
    for (const k of ["w", "h", "x", "y", "place"]) delete st[k];
    applyStyle(current);
    refresh();
  });

  // ── 손잡이로 크기·위치 바꾸기 ──
  frame.addEventListener("pointerdown", (e) => {
    const h = e.target.dataset.h;
    if (!h || !current) return;
    e.preventDefault();
    const el = current;
    const st = styleOf.get(keyOf(el));
    if (isImg(el)) st.img = true;
    const r = el.getBoundingClientRect();
    const sx = e.clientX;
    const sy = e.clientY;
    const start = { w: r.width, h: r.height, x: st.x || 0, y: st.y || 0 };
    const tip = frame.querySelector(".fe-size-tip");
    frame.classList.add("fe-dragging");
    const move = (ev) => {
      const dx = ev.clientX - sx;
      const dy = ev.clientY - sy;
      if (h === "move") {
        st.x = Math.round(start.x + dx);
        st.y = Math.round(start.y + dy);
        tip.textContent = `→ ${st.x}  ↓ ${st.y}`;
      }
      if (h === "e" || h === "se") st.w = Math.max(16, Math.round(start.w + dx * (st.place === "center" ? 2 : 1)));
      if (h === "s" || (h === "se" && !isImg(el))) st.h = Math.max(8, Math.round(start.h + dy));
      if (h !== "move") tip.textContent = `${st.w || Math.round(start.w)} × ${st.h || "자동"}`;
      applyStyle(el);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      frame.classList.remove("fe-dragging");
      tip.textContent = "";
      dragEnd = Date.now();
      if (!st.x && !st.y) {
        delete st.x;
        delete st.y;
      }
      applyStyle(el);
      refresh();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
  });

  // ── 글 칸 ──
  function contentChanged(el) {
    const k = keyOf(el);
    if (!isNew(el)) {
      if (el.innerHTML === orig.get(k)) contentDirty.delete(k);
      else contentDirty.set(k, { kind: "text", el });
      el.classList.toggle("fe-dirty", contentDirty.has(k));
    }
    refresh();
  }
  function makeText(el) {
    el.classList.add("fe-text");
    el.setAttribute("contenteditable", "true");
    el.setAttribute("spellcheck", "false");
    el.addEventListener("focus", () => select(el));
    el.addEventListener("input", () => contentChanged(el));
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        document.execCommand("insertLineBreak");
      }
    });
    el.addEventListener("paste", (e) => {
      e.preventDefault();
      const t = (e.clipboardData || window.clipboardData).getData("text/plain");
      document.execCommand("insertText", false, t);
    });
  }
  function setup(el) {
    const key = keyOf(el);
    let st = {};
    try {
      st = el.dataset.feStyle ? JSON.parse(el.dataset.feStyle) : {};
    } catch {}
    styleOf.set(key, st);
    styleSaved.set(key, sj(st));
    baseStyle.set(key, isNew(el) ? "" : el.hasAttribute("data-fe-base") ? el.getAttribute("data-fe-base") : el.getAttribute("style") || "");
    el.classList.toggle("fe-hidden", !!st.hide);
    if (isImg(el)) {
      el.classList.add("fe-img");
      el.draggable = false;
      el.title = "누르면 고르고, 두 번 누르면 사진을 바꿔요";
    } else makeText(el);
    if (isNew(el)) {
      let m = {};
      try {
        m = JSON.parse(el.getAttribute("data-fe-new"));
      } catch {}
      newBoxes.set(key, { after: m.after, tag: m.tag || el.tagName.toLowerCase(), el });
      newSaved.set(key, boxJson(key));
    } else orig.set(key, isImg(el) ? el.getAttribute("src") : el.innerHTML);
  }
  for (const el of document.querySelectorAll("[data-e]")) setup(el);

  // ── 사진 고르기 ──
  const picker = document.createElement("input");
  picker.type = "file";
  picker.accept = "image/jpeg,image/png,image/webp";
  picker.hidden = true;
  document.body.append(picker);
  let pickMode = null; // { swap: img } 또는 { add: 앞 칸 }
  const pick = (mode) => {
    pickMode = mode;
    picker.click();
  };
  picker.addEventListener("change", async () => {
    const file = picker.files[0];
    picker.value = "";
    if (!file || !pickMode) return;
    try {
      msg("사진을 줄이는 중…");
      const dataUrl = await shrink(file);
      if (pickMode.swap) {
        const img = pickMode.swap;
        img.removeAttribute("srcset");
        img.removeAttribute("sizes");
        img.src = dataUrl;
        if (isNew(img)) {
          const b = newBoxes.get(keyOf(img));
          b.dataUrl = dataUrl;
          b.url = null;
        } else {
          img.classList.add("fe-dirty");
          contentDirty.set(keyOf(img), { kind: "img", el: img, dataUrl });
        }
        select(img);
        msg("사진을 바꿨어요. [저장]을 눌러야 사이트에 반영돼요.");
      } else if (pickMode.add) {
        const img = document.createElement("img");
        img.src = dataUrl;
        img.alt = "";
        const parentW = pickMode.add.parentElement?.getBoundingClientRect().width || 600;
        insertAfter(pickMode.add, img, "img", { img: true, w: Math.round(Math.min(480, parentW)), place: "center" });
        newBoxes.get(keyOf(img)).dataUrl = dataUrl;
        msg("사진을 넣었어요. 모서리 손잡이로 크기를, ✥ 로 위치를 바꿀 수 있어요.");
      }
      refresh();
    } catch (e) {
      msg(e.message || "사진을 열지 못했어요.", true);
    }
  });

  // 서버 한도(약 200KB)에 맞게 긴 쪽 1600px부터 줄여 WEBP(안 되면 JPEG)로 만듭니다.
  async function shrink(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("JPG, PNG, WEBP 사진만 올릴 수 있어요.");
    const bmp = await createImageBitmap(file);
    for (const side of [1600, 1280, 1024, 800, 640]) {
      const scale = Math.min(1, side / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * scale);
      c.height = Math.round(bmp.height * scale);
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      for (const q of [0.82, 0.7, 0.6]) {
        let url = c.toDataURL("image/webp", q);
        if (!url.startsWith("data:image/webp")) url = c.toDataURL("image/jpeg", q);
        if (url.length - url.indexOf(",") - 1 <= 270000) return url;
      }
    }
    throw new Error("사진이 너무 커요. 더 작은 사진으로 해 주세요.");
  }

  // ── 칸 넣기·지우기 ──
  const canAnchor = (el) => {
    if (!el) return "먼저 새 칸을 넣을 자리 위쪽 칸을 눌러 고르세요.";
    if (/^(TD|TH|DT|DD)$/.test(el.tagName)) return "표나 목록 안에는 새 칸을 넣을 수 없어요. 다른 칸을 골라 주세요.";
    if (el.parentElement?.tagName === "PICTURE") return "이 사진 아래에는 넣을 수 없어요. 근처 글 칸을 골라 주세요.";
    return "";
  };
  function insertAfter(anchor, el, tag, style) {
    const key = "n" + hex(12);
    const anchorKey = keyOf(anchor);
    for (const b of newBoxes.values()) if (b.after === anchorKey) b.after = key; // 새 칸이 바로 아래에 오도록 뒤 칸들을 이어 붙입니다.
    el.dataset.e = key;
    el.setAttribute("data-fe-new", JSON.stringify({ after: anchorKey, tag }));
    anchor.after(el);
    newBoxes.set(key, { after: anchorKey, tag, el });
    styleOf.set(key, style || {});
    baseStyle.set(key, "");
    if (tag === "img") {
      el.classList.add("fe-img");
      el.draggable = false;
    } else makeText(el);
    applyStyle(el);
    select(el);
    return el;
  }
  const addText = (kind) => {
    const why = canAnchor(current);
    if (why) return msg(why, true);
    const tag = current.tagName === "LI" ? "li" : kind === "h" ? "h3" : "p";
    const el = document.createElement(tag);
    el.textContent = kind === "h" ? "새 제목" : "새 글을 입력하세요";
    insertAfter(current, el, tag);
    el.focus();
    const r = document.createRange();
    r.selectNodeContents(el);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
    msg("새 칸을 넣었어요. 바로 글을 입력하세요.");
    refresh();
  };
  $(".fe-add-p").addEventListener("click", () => addText("p"));
  $(".fe-add-h").addEventListener("click", () => addText("h"));
  $(".fe-add-img").addEventListener("click", () => {
    const why = canAnchor(current);
    if (why) return msg(why, true);
    pick({ add: current });
  });
  $(".fe-swap").addEventListener("click", () => current && isImg(current) && pick({ swap: current }));
  function removeCurrent() {
    const el = current;
    if (!el) return;
    const key = keyOf(el);
    if (isNew(el)) {
      const b = newBoxes.get(key);
      for (const o of newBoxes.values()) if (o.after === key) o.after = b.after;
      newBoxes.delete(key);
      styleOf.delete(key);
      if (newSaved.has(key)) deletedNew.add(key);
      el.remove();
      select(null);
      msg("칸을 지웠어요. [저장]을 눌러야 반영돼요.");
    } else {
      const st = styleOf.get(key);
      setBox("hide", st.hide ? null : true);
      msg(st.hide ? "이 칸을 숨겼어요. 저장하면 방문자에게 안 보여요. (편집 화면에서는 흐리게 보여요)" : "다시 보이게 했어요.");
    }
    refresh();
  }
  $(".fe-del").addEventListener("click", removeCurrent);
  $(".fe-reset").addEventListener("click", () => {
    if (!current || isNew(current)) return;
    const key = keyOf(current);
    styleOf.set(key, {});
    applyStyle(current);
    if (current.hasAttribute("data-edited")) {
      contentDirty.set(key, { kind: isImg(current) ? "img" : "text", el: current, value: null });
      current.classList.add("fe-dirty", "fe-reset-mark");
    } else if (contentDirty.has(key)) {
      if (isImg(current)) current.src = orig.get(key);
      else current.innerHTML = orig.get(key);
      contentDirty.delete(key);
      current.classList.remove("fe-dirty");
    }
    msg("[저장]을 누르면 이 칸이 처음 글·사진·모양으로 돌아가요.");
    refresh();
  });

  // ── 누르기: 칸 고르기, 편집 칸 안의 링크는 열지 않고, 다른 링크는 편집 화면 안에서 이동 ──
  document.addEventListener(
    "click",
    (e) => {
      if (e.target.closest("#fe-dock, #fe-frame") || Date.now() - dragEnd < 300) return;
      const box = e.target.closest("[data-e]");
      if (box && isImg(box)) {
        e.preventDefault();
        e.stopPropagation();
        select(box);
        return;
      }
      if (box) select(box);
      const a = e.target.closest("a[href]");
      if (!a) {
        if (!box) select(null);
        return;
      }
      if (a.closest("[contenteditable=true]") || a.querySelector("[contenteditable=true]")) {
        if (!(e.ctrlKey || e.metaKey)) {
          e.preventDefault(); // 편집 칸 안의 링크는 글 고치기. Ctrl(⌘)+누르기로는 링크를 엽니다.
          return;
        }
      }
      e.preventDefault();
      go(a);
    },
    true,
  );
  document.addEventListener(
    "dblclick",
    (e) => {
      const img = e.target.closest("img[data-e]");
      if (!img) return;
      e.preventDefault();
      pick({ swap: img });
    },
    true,
  );
  document.addEventListener("keydown", (e) => {
    if (e.target.closest?.("#fe-dock") || !current) return;
    if (e.key === "Escape") {
      if (document.activeElement === current) current.blur();
      select(null);
    } else if ((e.key === "Delete" || e.key === "Backspace") && isImg(current)) {
      e.preventDefault();
      removeCurrent();
    }
  });
  function go(a) {
    const u = new URL(a.getAttribute("href"), location.href);
    if (u.origin !== location.origin) {
      window.open(u.href, "_blank", "noopener");
      return;
    }
    if (u.pathname.startsWith("/edit") || u.pathname.startsWith("/admin") || u.pathname.startsWith("/api/")) location.href = u.href;
    else location.href = "/edit" + u.pathname + u.search + u.hash;
  }

  // ── 저장 ──
  async function upload(dataUrl) {
    const r = await fetch("/api/admin/media", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ dataUrl }),
    });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) throw new Error("로그인이 끝났어요. 다른 창에서 /edit 에 다시 로그인한 뒤 [저장]을 눌러 주세요.");
    if (!r.ok || !d.url) throw new Error("사진을 올리지 못했어요.");
    return d.url;
  }

  $(".fe-save").addEventListener("click", async () => {
    if (!pendingCount() || saving) return;
    saving = true;
    refresh();
    msg("저장하는 중…");
    try {
      const list = [];
      for (const [key, c] of contentDirty) {
        if (c.value === null) list.push({ key, value: null });
        else if (c.kind === "img") {
          if (!c.url) c.url = await upload(c.dataUrl);
          list.push({ key, value: c.url });
        } else list.push({ key, value: valueOf(c.el) });
      }
      for (const key of styleChanges()) {
        const st = JSON.parse(sj(styleOf.get(key)));
        list.push({ key: "s:" + key, value: Object.keys(st).length ? st : null });
      }
      for (const key of newChanges()) {
        const b = newBoxes.get(key);
        if (b.tag === "img" && b.dataUrl && !b.url) b.url = await upload(b.dataUrl);
        list.push({ key, value: boxValue(key) });
      }
      for (const key of deletedNew) list.push({ key, value: null });
      const r = await fetch("/api/admin/edits", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ path: CFG.path, changes: list }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.status === 401) throw new Error("로그인이 끝났어요. 다른 창에서 /edit 에 다시 로그인한 뒤 [저장]을 눌러 주세요.");
      if (!r.ok || !d.ok) throw new Error(d.error || "저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.");
      sessionStorage.setItem("fe-saved", "1");
      leaving = true;
      location.reload(); // 저장된 모습 그대로 다시 불러옵니다.
    } catch (e) {
      msg(e.message, true);
      saving = false;
      refresh();
    }
  });

  $(".fe-undo").addEventListener("click", () => {
    if (!pendingCount() || !confirm("저장하지 않은 수정을 모두 취소할까요?")) return;
    leaving = true;
    location.reload();
  });
  $(".fe-exit").addEventListener("click", () => {
    location.href = location.pathname.replace(/^\/edit/, "") || "/";
  });
  $(".fe-logout").addEventListener("click", async () => {
    await fetch("/api/admin/logout", { method: "POST" });
    location.href = location.pathname.replace(/^\/edit/, "") || "/";
  });
  $(".fe-fold").addEventListener("click", () => {
    dock.classList.toggle("fe-folded");
    $(".fe-fold").textContent = dock.classList.contains("fe-folded") ? "도구 펴기" : "도구 접기";
    padBody();
  });

  window.addEventListener("beforeunload", (e) => {
    if (pendingCount() && !saving && !leaving) {
      e.preventDefault();
      e.returnValue = "";
    }
  });

  document.documentElement.classList.add("fe-on");
  if (sessionStorage.getItem("fe-saved")) {
    sessionStorage.removeItem("fe-saved");
    msg("저장됐어요 — 사이트에 바로 반영돼요. ✅");
  } else msg("칸을 누르면 아래 도구로 꾸밀 수 있어요. 테두리 손잡이로 크기, ✥ 로 위치를 바꿔요.");
  refresh();
  padBody();
  window.addEventListener("resize", padBody);
})();
