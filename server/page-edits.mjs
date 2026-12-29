// 화면 편집(/edit): 고친 글·사진을 D1(page_edits)에 저장하고, 페이지를 보낼 때 덮어씁니다.
// 원래 페이지(dist)는 그대로 두고, data-e 표시가 붙은 칸만 바꿉니다.
import { json } from "./posts.mjs";
import { FONTS, PUBLIC_CSS, cleanInlineStyle, cleanStyle, cssOf, fluidText, fontLink } from "./edit-style.mjs";

// 열쇠 종류
//   t…/i…/gt…/gi…   빌드 때 붙인 원래 칸 (글/사진)
//   s:<원래 칸 열쇠>   그 칸의 꾸밈(글씨체·색·크기·칸 크기·위치·숨김)
//   n<12자리>         편집 화면에서 새로 넣은 칸(글 또는 사진). 값에 꾸밈도 함께 들어 있습니다.
export const KEY_RE = /^g?[ti][0-9a-f]{10}(-\d{1,4})?$/;
export const NEW_RE = /^n[0-9a-f]{12}$/;
const STYLE_RE = /^s:(g?[ti][0-9a-f]{10}(?:-\d{1,4})?)$/;
const NEW_TAGS = new Set(["p", "h2", "h3", "h4", "li", "img"]);
const MAX_TEXT = 20000;
const MAX_CHANGES = 300;
const PATH_RE = /^\/[A-Za-z0-9._~%\-/]*$/;
const IMG_RE = /^\/(?:api\/media\/[a-f0-9]{32}|[A-Za-z0-9._\-/]+\.(?:png|jpe?g|webp|gif|svg))$/;

// 페이지 주소를 하나로 맞춥니다: /about/ → /about, /about/index.html → /about
export function pagePath(pathname) {
  let p = pathname.replace(/\/index\.html$/, "/").replace(/\.html$/, "");
  if (p.length > 1) p = p.replace(/\/+$/, "");
  return p || "/";
}

const escapeAttr = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// 허용: strong, em, b, i, u, br, a(href·target·rel·class), span(class·style — 정해진 꾸밈만). 나머지 태그는 지우고 글자만 남김.
export function sanitize(html) {
  return String(html)
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|iframe|object|embed|svg|math|template|textarea|select)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g, (m, tag, attrs) => {
      const t = tag.toLowerCase() === "b" ? "strong" : tag.toLowerCase() === "i" ? "em" : tag.toLowerCase();
      if (!["strong", "em", "u", "a", "span", "br"].includes(t)) return "";
      if (m.startsWith("</")) return t === "br" ? "" : `</${t}>`;
      if (t === "br") return "<br>";
      const keep = { a: ["href", "class", "target", "rel"], span: ["class", "style"] }[t] || [];
      const out = [];
      for (const [, name, , v1, v2] of attrs.matchAll(/([a-zA-Z-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) {
        const n = name.toLowerCase();
        const v = (v1 ?? v2 ?? "").replace(/&quot;/g, '"').replace(/&#0*39;/g, "'").replace(/&amp;/g, "&");
        if (!keep.includes(n)) continue;
        if (n === "href" && !/^(https?:|mailto:|tel:|\/|#)/i.test(v.trim())) continue;
        if (n === "style") {
          const css = cleanInlineStyle(v);
          if (css) out.push(` style="${escapeAttr(css)}"`);
          continue;
        }
        out.push(` ${n}="${escapeAttr(v)}"`);
      }
      return `<${t}${out.join("")}>`;
    })
    .replace(/\r\n?/g, "\n")
    .replace(/\n/g, "<br>")
    .replace(/<(?![a-z/])/gi, "&lt;")
    .trim();
}

// 연혁 칸(data-month): 화면 편집에서 월의 서식이 사라져도 "10월 내용"을 <span>10월</span>내용 으로 맞춥니다.
// 저장된 글은 그대로 두고, 페이지를 보낼 때만 바꿉니다.
export function monthHtml(html) {
  const sp = "(?:\\s|&nbsp;)*";
  const m = String(html).match(new RegExp(`^${sp}(<span[^>]*>)?${sp}(\\d{1,2}월)${sp}(</span>)?${sp}([\\s\\S]*)$`));
  if (!m || Boolean(m[3]) > Boolean(m[1])) return html;
  let rest = m[4];
  if (m[1] && !m[3]) rest = rest.replace("</span>", ""); // 내용까지 월 칸 안에 들어간 경우
  return `<span>${m[2]}</span>${rest}`;
}

export async function loadEdits(db, path) {
  if (!db) return null;
  try {
    const rows = await db.prepare("SELECT key, kind, value FROM page_edits WHERE path = ? OR path = '*'").bind(path).all();
    const map = new Map();
    for (const r of rows.results || []) map.set(r.key, r);
    return map;
  } catch {
    return null; // 아직 표가 없으면(마이그레이션 전) 원래 페이지를 그대로 보냅니다.
  }
}

const parseJson = (t) => {
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
};

// 새로 넣은 칸 하나의 HTML
function newBoxHtml(key, box, editMode) {
  const style = cssOf(box.style, FONTS, editMode);
  const marks =
    (box.style?.x || box.style?.y ? " data-fe-xy" : "") + (/^float/.test(box.style?.place || "") ? " data-fe-float" : "");
  const meta = editMode
    ? ` data-fe-new="${escapeAttr(JSON.stringify({ after: box.after, tag: box.tag }))}" data-fe-style="${escapeAttr(JSON.stringify(box.style || {}))}"`
    : " data-fe-new";
  if (box.tag === "img") {
    return `<img data-e="${key}"${meta}${marks} src="${escapeAttr(box.src)}" alt="${escapeAttr(box.alt || "")}" loading="lazy" style="${escapeAttr(style)}">`;
  }
  return `<${box.tag} data-e="${key}"${meta}${marks} style="${escapeAttr(style)}">${editMode ? box.html || "" : fluidText(box.html || "")}</${box.tag}>`;
}

// 페이지(HTML 응답)에 고친 내용을 덮어씁니다. editMode면 편집 도구를 붙입니다.
export function applyEdits(response, edits, { editMode = false, path = "/" } = {}) {
  const type = response.headers.get("content-type") || "";
  if (!type.includes("text/html")) return response;
  if (!editMode && (!edits || edits.size === 0)) return response;

  // 칸 꾸밈과 새 칸을 나눠 둡니다.
  const styles = new Map(); // 원래 칸 열쇠 → 꾸밈
  const after = new Map(); // 앞 칸 열쇠 → [새 칸 열쇠…]
  const boxes = new Map(); // 새 칸 열쇠 → 값
  for (const [key, row] of edits || []) {
    const sm = key.match(STYLE_RE);
    if (sm) {
      const st = cleanStyle(parseJson(row.value));
      if (st) styles.set(sm[1], st);
    } else if (NEW_RE.test(key)) {
      const box = parseJson(row.value);
      if (!box || !NEW_TAGS.has(box.tag)) continue;
      box.style = cleanStyle(box.style);
      boxes.set(key, box);
      if (!after.has(box.after)) after.set(box.after, []);
      after.get(box.after).push(key);
    }
  }
  const chain = (key, seen = new Set()) => {
    let html = "";
    for (const k of (after.get(key) || []).sort()) {
      if (seen.has(k)) continue;
      seen.add(k);
      html += newBoxHtml(k, boxes.get(k), editMode) + chain(k, seen);
    }
    return html;
  };

  let rewriter = new HTMLRewriter().on("[data-e]", {
    element(el) {
      const key = el.getAttribute("data-e");
      const e = edits?.get(key);
      const st = styles.get(key);
      if (editMode && (e || st)) el.setAttribute("data-edited", "1");
      if (e) {
        if (e.kind === "img") {
          el.setAttribute("src", e.value);
          el.removeAttribute("srcset");
          el.removeAttribute("sizes");
        } else {
          const html = editMode ? e.value : fluidText(e.value);
          el.setInnerContent(el.hasAttribute("data-month") ? monthHtml(html) : html, { html: true });
        }
      }
      if (st) {
        const base = el.getAttribute("style") || "";
        if (editMode) {
          el.setAttribute("data-fe-base", base);
          el.setAttribute("data-fe-style", JSON.stringify(st));
        }
        el.setAttribute("style", (base ? base.replace(/;?\s*$/, ";") : "") + cssOf(st, FONTS, editMode));
        if (st.x || st.y) el.setAttribute("data-fe-xy", "");
        if (/^float/.test(st.place || "")) el.setAttribute("data-fe-float", "");
      }
      const more = chain(key);
      if (more) el.after(more, { html: true });
    },
  });

  const used = [...(edits?.values() || [])].map((r) => String(r.value));
  const headExtra = (editMode ? fontLink([], true) : fontLink(used)) + (edits?.size ? PUBLIC_CSS : "");
  if (headExtra && !editMode) {
    rewriter = rewriter.on("head", {
      element(el) {
        el.append(headExtra, { html: true });
      },
    });
  }
  if (editMode) {
    const config = JSON.stringify({ path, fonts: Object.fromEntries(Object.entries(FONTS).map(([k, f]) => [k, { label: f.label, css: f.css }])) }).replace(
      /</g,
      "\\u003c",
    );
    rewriter = rewriter
      .on("head", {
        element(el) {
          el.append(
            '<meta name="robots" content="noindex, nofollow"><link rel="stylesheet" href="/edit-kit/editor.css">' + headExtra + PUBLIC_CSS,
            { html: true },
          );
        },
      })
      .on("body", {
        element(el) {
          el.append(
            `<script>window.FARMUS_EDIT=${config};window.FARMUS_EDIT.cssOf=${cssOf.toString()}</script><script src="/edit-kit/editor.js" defer></script>`,
            { html: true },
          );
        },
      });
  }
  const out = rewriter.transform(response);
  const res = new Response(out.body, out);
  res.headers.delete("etag");
  res.headers.delete("content-length");
  if (editMode) {
    res.headers.set("cache-control", "no-store");
    res.headers.set("x-robots-tag", "noindex, nofollow");
  }
  return res;
}

// POST /api/admin/edits  { path, changes: [{ key, value | null }] }
// key 가 s:… 이면 value 는 꾸밈 객체, n… 이면 { after, tag, html | src, style }.
// value 가 null 이면 그 칸을 원래대로 되돌립니다.
export async function saveEdits(db, body) {
  const path = pagePath(String(body?.path || ""));
  if (!PATH_RE.test(path) || path.includes("//")) return json({ ok: false, error: "페이지 주소가 잘못됐어요." }, 400);
  const changes = Array.isArray(body?.changes) ? body.changes : [];
  if (!changes.length) return json({ ok: false, error: "바뀐 내용이 없어요." }, 400);
  if (changes.length > MAX_CHANGES) return json({ ok: false, error: "한 번에 너무 많이 바꿨어요." }, 400);
  const now = new Date().toISOString();
  const stmts = [];
  const upsert = (scope, key, kind, value) =>
    db
      .prepare(
        "INSERT INTO page_edits (path, key, kind, value, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (path, key) DO UPDATE SET kind = excluded.kind, value = excluded.value, updated_at = excluded.updated_at",
      )
      .bind(scope, key, kind, value, now);
  const del = (scope, key) => db.prepare("DELETE FROM page_edits WHERE path = ? AND key = ?").bind(scope, key);
  for (const c of changes) {
    const key = String(c?.key || "");
    // 칸 꾸밈
    const sm = key.match(STYLE_RE);
    if (sm) {
      const scope = sm[1].startsWith("g") ? "*" : path;
      const st = c.value === null ? null : cleanStyle(c.value);
      stmts.push(st ? upsert(scope, key, "style", JSON.stringify(st)) : del(scope, key));
      continue;
    }
    // 새로 넣은 칸
    if (NEW_RE.test(key)) {
      if (c.value === null) {
        stmts.push(del(path, key));
        continue;
      }
      const v = c.value || {};
      const tag = String(v.tag || "");
      const anchor = String(v.after || "");
      if (!NEW_TAGS.has(tag)) return json({ ok: false, error: "넣을 수 없는 칸 종류예요." }, 400);
      if (!KEY_RE.test(anchor) && !NEW_RE.test(anchor)) return json({ ok: false, error: "새 칸의 자리가 잘못됐어요." }, 400);
      const box = { after: anchor, tag, style: cleanStyle(v.style) };
      if (tag === "img") {
        const src = String(v.src || "");
        if (!IMG_RE.test(src) || src.includes("..")) return json({ ok: false, error: "사진 주소가 잘못됐어요." }, 400);
        box.src = src;
        box.alt = String(v.alt || "").slice(0, 200);
      } else {
        const html = String(v.html ?? "");
        if (html.length > MAX_TEXT) return json({ ok: false, error: "글이 너무 길어요." }, 400);
        box.html = sanitize(html);
      }
      stmts.push(upsert(path, key, "new", JSON.stringify(box)));
      continue;
    }
    if (!KEY_RE.test(key)) return json({ ok: false, error: "고칠 수 없는 칸이에요." }, 400);
    const scope = key.startsWith("g") ? "*" : path;
    const kind = key.replace(/^g/, "")[0] === "i" ? "img" : "text";
    if (c.value === null) {
      stmts.push(del(scope, key));
      continue;
    }
    let value = String(c.value ?? "");
    if (kind === "img") {
      if (!IMG_RE.test(value) || value.includes("..")) return json({ ok: false, error: "사진 주소가 잘못됐어요." }, 400);
    } else {
      if (value.length > MAX_TEXT) return json({ ok: false, error: "글이 너무 길어요." }, 400);
      value = sanitize(value);
    }
    stmts.push(upsert(scope, key, kind, value));
  }
  try {
    await db.batch(stmts);
  } catch (e) {
    if (/no such table/i.test(String(e?.message))) {
      return json({ ok: false, error: "데이터베이스 준비(마이그레이션)가 아직 안 됐어요." }, 500);
    }
    throw e;
  }
  return json({ ok: true, saved: stmts.length });
}

export function editLoginPage(next) {
  return new Response(
    `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>화면 편집 로그인 | 팜어스</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f2f6f3;font-family:Pretendard,"Noto Sans KR",system-ui,sans-serif;color:#1b2a20}
form{width:min(360px,90vw);background:#fff;padding:32px 28px;border-radius:16px;box-shadow:0 10px 40px rgba(0,0,0,.08)}
h1{font-size:20px;margin:0 0 6px}p{margin:0 0 18px;color:#5b6b60;font-size:14px;line-height:1.6}
input{width:100%;box-sizing:border-box;font-size:16px;padding:12px;border:1px solid #cdd8cf;border-radius:10px;margin-bottom:12px}
button{width:100%;font-size:16px;font-weight:700;padding:12px;border:0;border-radius:10px;background:#009850;color:#fff;cursor:pointer}
.err{color:#c0392b;font-size:14px;min-height:1em;margin:0 0 10px}</style></head><body>
<form id="f"><h1>✏️ 홈페이지 화면 편집</h1><p>관리자 비밀번호를 넣으면 실제 화면에서 글과 사진을 바로 고칠 수 있어요.</p>
<p class="err" id="err"></p><input type="password" name="password" placeholder="관리자 비밀번호" autocomplete="current-password" required autofocus>
<button type="submit">로그인</button></form>
<script>
const next=${JSON.stringify(next).replace(/</g, "\\u003c")};
document.getElementById("f").addEventListener("submit",async(e)=>{e.preventDefault();const err=document.getElementById("err");err.textContent="";
const r=await fetch("/api/admin/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({password:e.target.password.value})});
if(r.ok){location.href=next;return}
const d=await r.json().catch(()=>({}));
err.textContent=d.error==="rate"?"너무 많이 틀렸어요. 15분 뒤에 다시 해 주세요.":d.error==="unconfigured"?"관리자 비밀번호가 아직 설정되지 않았어요.":"비밀번호가 맞지 않아요.";});
</script></body></html>`,
    { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" } },
  );
}
