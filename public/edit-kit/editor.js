// 팜어스 화면 편집 — /edit/ 주소에서만 불러옵니다.
// 점선이 보이는 글을 눌러 바로 고치고, 사진을 눌러 바꾼 뒤 [저장]을 누르면 바로 사이트에 반영됩니다.
(() => {
  "use strict";
  const CFG = window.FARMUS_EDIT || { path: "/" };
  const texts = [...document.querySelectorAll("[data-e]:not(img)")];
  const imgs = [...document.querySelectorAll("img[data-e]")];
  const orig = new Map(); // key → 처음 HTML(또는 사진 주소)
  const changed = new Map(); // key → { kind, value | null, el, file? }
  let saving = false;
  let current = null;

  // ── 아래쪽 도구 막대 ──
  const bar = document.createElement("div");
  bar.id = "fe-bar";
  bar.innerHTML =
    '<div class="fe-row"><strong>✏️ 화면 편집</strong><span class="fe-count">수정 없음</span></div>' +
    '<div class="fe-row"><button type="button" class="fe-save">저장</button><button type="button" class="fe-undo">되돌리기</button>' +
    '<button type="button" class="fe-reset" hidden>이 칸 원래대로</button></div>' +
    '<div class="fe-row fe-links"><a href="/admin">📝 게시판 글 관리</a><button type="button" class="fe-exit">편집 끝내기</button><button type="button" class="fe-logout">로그아웃</button></div>' +
    '<p class="fe-msg" aria-live="polite"></p>' +
    '<p class="fe-help">점선 칸을 눌러 글을 고치세요 · 줄바꿈 Enter · 굵게 Ctrl+B · 사진을 누르면 바꿀 수 있어요</p>';
  document.body.append(bar);
  const $ = (s) => bar.querySelector(s);
  const msg = (t, err) => {
    $(".fe-msg").textContent = t;
    $(".fe-msg").classList.toggle("err", !!err);
  };
  const refresh = () => {
    const n = changed.size;
    $(".fe-count").textContent = n ? `${n}개 수정됨 (아직 저장 안 됨)` : "수정 없음";
    $(".fe-save").disabled = !n || saving;
    $(".fe-undo").disabled = !n || saving;
    $(".fe-reset").hidden = !(current && current.hasAttribute("data-edited"));
  };

  // 저장할 글: 허용된 꾸밈(굵게·기울임·밑줄·링크·줄바꿈)만 남깁니다. 서버에서도 한 번 더 정리합니다.
  const ALLOWED = { STRONG: [], B: [], EM: [], I: [], U: [], A: ["href", "class", "target", "rel"], SPAN: ["class"], BR: [] };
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
      if (!ALLOWED[ch.tagName]) {
        ch.replaceWith(...ch.childNodes);
        continue;
      }
      for (const a of [...ch.attributes]) if (!ALLOWED[ch.tagName].includes(a.name)) ch.removeAttribute(a.name);
      if (ch.tagName === "SPAN" && !ch.attributes.length) ch.replaceWith(...ch.childNodes);
    }
  };
  const valueOf = (el) => {
    const t = document.createElement("div");
    t.innerHTML = el.innerHTML;
    clean(t);
    return t.innerHTML.replace(/&nbsp;| /g, " ").replace(/^(<br>)+|(<br>)+$/g, "").trim();
  };

  // ── 글 칸 ──
  for (const el of texts) {
    orig.set(el.dataset.e, el.innerHTML);
    el.classList.add("fe-text");
    el.setAttribute("contenteditable", "true");
    el.setAttribute("spellcheck", "false");
    el.addEventListener("focus", () => {
      current = el;
      refresh();
    });
    el.addEventListener("input", () => {
      const k = el.dataset.e;
      if (el.innerHTML === orig.get(k)) changed.delete(k);
      else changed.set(k, { kind: "text", el });
      el.classList.toggle("fe-dirty", changed.has(k));
      refresh();
    });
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

  // ── 사진 ──
  const picker = document.createElement("input");
  picker.type = "file";
  picker.accept = "image/jpeg,image/png,image/webp";
  picker.hidden = true;
  document.body.append(picker);
  let pickFor = null;
  for (const img of imgs) {
    orig.set(img.dataset.e, img.getAttribute("src"));
    img.classList.add("fe-img");
    img.title = "누르면 사진을 바꿀 수 있어요";
  }
  picker.addEventListener("change", async () => {
    const file = picker.files[0];
    picker.value = "";
    if (!file || !pickFor) return;
    try {
      msg("사진을 줄이는 중…");
      const dataUrl = await shrink(file);
      const img = pickFor;
      img.removeAttribute("srcset");
      img.removeAttribute("sizes");
      img.src = dataUrl;
      img.classList.add("fe-dirty");
      changed.set(img.dataset.e, { kind: "img", el: img, dataUrl });
      current = img;
      msg("사진을 바꿨어요. [저장]을 눌러야 사이트에 반영돼요.");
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

  // ── 누르기: 편집 칸 안의 링크는 열지 않고, 다른 링크는 편집 화면 안에서 이동 ──
  document.addEventListener(
    "click",
    (e) => {
      if (e.target.closest("#fe-bar")) return;
      const img = e.target.closest("img[data-e]");
      if (img) {
        e.preventDefault();
        e.stopPropagation();
        pickFor = img;
        current = img;
        refresh();
        picker.click();
        return;
      }
      const a = e.target.closest("a[href]");
      if (!a) return;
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
    if (r.status === 401) throw new Error("로그인이 끝났어요. 페이지를 새로 고쳐 다시 로그인해 주세요. (고친 내용은 사라질 수 있어요)");
    if (!r.ok || !d.url) throw new Error("사진을 올리지 못했어요.");
    return d.url;
  }

  $(".fe-save").addEventListener("click", async () => {
    if (!changed.size || saving) return;
    saving = true;
    refresh();
    msg("저장하는 중…");
    try {
      const list = [];
      for (const [key, c] of changed) {
        if (c.value === null) list.push({ key, value: null });
        else if (c.kind === "img") {
          if (!c.url) c.url = await upload(c.dataUrl);
          list.push({ key, kind: "img", value: c.url });
        } else list.push({ key, kind: "text", value: valueOf(c.el) });
      }
      const r = await fetch("/api/admin/edits", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ path: CFG.path, changes: list }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.status === 401) throw new Error("로그인이 끝났어요. 다른 창에서 /edit 에 다시 로그인한 뒤 [저장]을 눌러 주세요.");
      if (!r.ok || !d.ok) throw new Error(d.error || "저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.");
      const resets = list.filter((c) => c.value === null).length;
      if (resets) {
        location.reload(); // 원래대로 되돌린 칸은 새로 불러와야 보입니다.
        return;
      }
      for (const [key, c] of changed) {
        c.el.classList.remove("fe-dirty");
        c.el.setAttribute("data-edited", "1");
        if (c.kind === "img") {
          c.el.src = c.url;
          orig.set(key, c.url);
        } else orig.set(key, c.el.innerHTML);
      }
      changed.clear();
      msg("저장됐어요 — 사이트에 바로 반영돼요. ✅");
    } catch (e) {
      msg(e.message, true);
    } finally {
      saving = false;
      refresh();
    }
  });

  $(".fe-undo").addEventListener("click", () => {
    if (!changed.size || !confirm("저장하지 않은 수정을 모두 취소할까요?")) return;
    for (const [key, c] of changed) {
      if (c.el.tagName === "IMG") c.el.src = orig.get(key);
      else c.el.innerHTML = orig.get(key);
      c.el.classList.remove("fe-dirty", "fe-reset-mark");
    }
    changed.clear();
    msg("수정을 취소했어요.");
    refresh();
  });

  $(".fe-reset").addEventListener("click", () => {
    if (!current || !current.hasAttribute("data-edited")) return;
    changed.set(current.dataset.e, { kind: current.tagName === "IMG" ? "img" : "text", el: current, value: null });
    current.classList.add("fe-dirty", "fe-reset-mark");
    msg("[저장]을 누르면 이 칸이 처음 글(사진)로 돌아가요.");
    refresh();
  });

  $(".fe-exit").addEventListener("click", () => {
    location.href = location.pathname.replace(/^\/edit/, "") || "/";
  });
  $(".fe-logout").addEventListener("click", async () => {
    await fetch("/api/admin/logout", { method: "POST" });
    location.href = location.pathname.replace(/^\/edit/, "") || "/";
  });

  window.addEventListener("beforeunload", (e) => {
    if (changed.size && !saving) {
      e.preventDefault();
      e.returnValue = "";
    }
  });

  document.documentElement.classList.add("fe-on");
  refresh();
})();
