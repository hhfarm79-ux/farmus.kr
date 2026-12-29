import { renderMarkdown } from "./posts.mjs";
import { VISIT_SCRIPT } from "./visits.mjs";

const NAV = [
  ["/about", "ABOUT"],
  ["/management", "MANAGEMENT"],
  ["/brand", "BRAND"],
  ["/story", "STORY"],
  ["/community", "COMMUNITY"],
];

export async function renderPostPage(context, board) {
  const db = context.env.DB;
  let slug = context.params.slug;
  try { slug = decodeURIComponent(slug); } catch { /* already decoded */ }
  if (!db) return new Response("데이터베이스가 연결되지 않았습니다.", { status: 500 });
  const row = await db.prepare("SELECT * FROM posts WHERE board = ? AND slug = ? AND published = 1").bind(board, slug).first();
  if (!row) return new Response("글을 찾을 수 없습니다.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const back = board === "notice" ? "/community#notice" : "/story/organic";
  const backLabel = board === "notice" ? "공지사항" : "이야기";
  const cover = row.cover ? `<figure class="cover"><img src="${escapeAttr(row.cover)}" alt=""></figure>` : "";
  const html = `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeAttr(row.title)} | 팜어스 주식회사</title>
  <meta name="description" content="${escapeAttr(row.excerpt)}">
  <link rel="icon" href="/favicon.png">
  <link rel="stylesheet" href="/content.css">
</head>
<body>
  <header class="site-header">
    <div class="wrap header-bar">
      <a class="logo" href="/"><img src="/brand/wordmark-green.png" width="126" height="42" alt="farmus"></a>
      <button id="nav-toggle" class="nav-toggle" type="button" aria-expanded="false" aria-controls="nav-panel" aria-label="메뉴 열기"><span class="nav-toggle-icon" aria-hidden="true"><span></span><span></span><span></span></span></button>
      <nav id="nav-panel" class="site-nav" aria-label="주요">
        ${NAV.map(([href, en]) => `<a class="nav-link" href="${href}">${en}</a>`).join("")}
      </nav>
      <a class="header-call" href="tel:+827081501117" aria-label="전화 문의 070. 8150. 1117"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/></svg><span class="header-call-num">070. 8150. 1117</span></a>
    </div>
  </header>
  <main class="site-main">
    <header class="page-hero">
      <div class="wrap">
        <nav class="crumbs"><a href="/">홈</a> <span>/</span> <a href="${back}">${backLabel}</a> <span>/</span> <span>${escapeHtml(row.title)}</span></nav>
        <p class="eyebrow">${escapeHtml(row.category || board)}</p>
        <h1>${escapeHtml(row.title)}</h1>
      </div>
    </header>
    <article class="section" style="padding-top:0">
      <div class="wrap prose">
        ${cover}
        ${renderMarkdown(row.body)}
      </div>
    </article>
  </main>
  <footer class="site-footer">
    <div class="wrap legal">
      <p class="copyright">© All Copyright Reserved by <img src="/brand/logo-white.png" width="66" height="22" alt="farmus" /></p>
    </div>
  </footer>
  <script>
    (() => {
      const toggle = document.getElementById("nav-toggle");
      const panel = document.getElementById("nav-panel");
      const setOpen = (open) => {
        panel.classList.toggle("open", open);
        toggle.setAttribute("aria-expanded", open ? "true" : "false");
        toggle.setAttribute("aria-label", open ? "메뉴 닫기" : "메뉴 열기");
        document.body.classList.toggle("nav-open", open);
      };
      toggle.addEventListener("click", () => setOpen(!panel.classList.contains("open")));
      document.addEventListener("keydown", (e) => { if (e.key === "Escape") setOpen(false); });
      document.addEventListener("click", (e) => {
        if (panel.classList.contains("open") && !panel.contains(e.target) && !toggle.contains(e.target)) setOpen(false);
      });
    })();
  </script>
  <script>${VISIT_SCRIPT}</script>
</body>
</html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

function escapeHtml(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
function escapeAttr(value) {
  return escapeHtml(value).replaceAll('"', "&quot;");
}
