// 화면 편집(/edit): 고친 글·사진을 D1(page_edits)에 저장하고, 페이지를 보낼 때 덮어씁니다.
// 원래 페이지(dist)는 그대로 두고, data-e 표시가 붙은 칸만 바꿉니다.
import { json } from "./posts.mjs";

export const KEY_RE = /^g?[ti][0-9a-f]{10}(-\d{1,4})?$/;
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

// 허용: strong, em, b, i, u, br, a(href·target·rel·class), span(class). 나머지 태그는 지우고 글자만 남김.
export function sanitize(html) {
  return String(html)
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|iframe|object|embed|svg|math|template|textarea|select)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g, (m, tag, attrs) => {
      const t = tag.toLowerCase() === "b" ? "strong" : tag.toLowerCase() === "i" ? "em" : tag.toLowerCase();
      if (!["strong", "em", "u", "a", "span", "br"].includes(t)) return "";
      if (m.startsWith("</")) return t === "br" ? "" : `</${t}>`;
      if (t === "br") return "<br>";
      const keep = { a: ["href", "class", "target", "rel"], span: ["class"] }[t] || [];
      const out = [];
      for (const [, name, , v1, v2] of attrs.matchAll(/([a-zA-Z-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) {
        const n = name.toLowerCase();
        const v = (v1 ?? v2 ?? "").replace(/&quot;/g, '"').replace(/&#0*39;/g, "'").replace(/&amp;/g, "&");
        if (!keep.includes(n)) continue;
        if (n === "href" && !/^(https?:|mailto:|tel:|\/|#)/i.test(v.trim())) continue;
        out.push(` ${n}="${escapeAttr(v)}"`);
      }
      return `<${t}${out.join("")}>`;
    })
    .replace(/\r\n?/g, "\n")
    .replace(/\n/g, "<br>")
    .replace(/<(?![a-z/])/gi, "&lt;")
    .trim();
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

// 페이지(HTML 응답)에 고친 내용을 덮어씁니다. editMode면 편집 도구를 붙입니다.
export function applyEdits(response, edits, { editMode = false, path = "/" } = {}) {
  const type = response.headers.get("content-type") || "";
  if (!type.includes("text/html")) return response;
  if (!editMode && (!edits || edits.size === 0)) return response;
  let rewriter = new HTMLRewriter().on("[data-e]", {
    element(el) {
      const e = edits?.get(el.getAttribute("data-e"));
      if (!e) return;
      if (editMode) el.setAttribute("data-edited", "1");
      if (e.kind === "img") {
        el.setAttribute("src", e.value);
        el.removeAttribute("srcset");
        el.removeAttribute("sizes");
      } else {
        el.setInnerContent(e.value, { html: true });
      }
    },
  });
  if (editMode) {
    const config = JSON.stringify({ path }).replace(/</g, "\\u003c");
    rewriter = rewriter
      .on("head", {
        element(el) {
          el.append('<meta name="robots" content="noindex, nofollow"><link rel="stylesheet" href="/edit-kit/editor.css">', { html: true });
        },
      })
      .on("body", {
        element(el) {
          el.append(`<script>window.FARMUS_EDIT=${config}</script><script src="/edit-kit/editor.js" defer></script>`, { html: true });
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

// POST /api/admin/edits  { path, changes: [{ key, kind: "text"|"img", value | null }] }
// value 가 null 이면 그 칸을 원래대로 되돌립니다.
export async function saveEdits(db, body) {
  const path = pagePath(String(body?.path || ""));
  if (!PATH_RE.test(path) || path.includes("//")) return json({ ok: false, error: "페이지 주소가 잘못됐어요." }, 400);
  const changes = Array.isArray(body?.changes) ? body.changes : [];
  if (!changes.length) return json({ ok: false, error: "바뀐 내용이 없어요." }, 400);
  if (changes.length > MAX_CHANGES) return json({ ok: false, error: "한 번에 너무 많이 바꿨어요." }, 400);
  const now = new Date().toISOString();
  const stmts = [];
  for (const c of changes) {
    const key = String(c?.key || "");
    if (!KEY_RE.test(key)) return json({ ok: false, error: "고칠 수 없는 칸이에요." }, 400);
    const scope = key.startsWith("g") ? "*" : path;
    const kind = key.replace(/^g/, "")[0] === "i" ? "img" : "text";
    if (c.value === null) {
      stmts.push(db.prepare("DELETE FROM page_edits WHERE path = ? AND key = ?").bind(scope, key));
      continue;
    }
    let value = String(c.value ?? "");
    if (kind === "img") {
      if (!IMG_RE.test(value) || value.includes("..")) return json({ ok: false, error: "사진 주소가 잘못됐어요." }, 400);
    } else {
      if (value.length > MAX_TEXT) return json({ ok: false, error: "글이 너무 길어요." }, 400);
      value = sanitize(value);
    }
    stmts.push(
      db.prepare(
        "INSERT INTO page_edits (path, key, kind, value, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (path, key) DO UPDATE SET kind = excluded.kind, value = excluded.value, updated_at = excluded.updated_at",
      ).bind(scope, key, kind, value, now),
    );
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
