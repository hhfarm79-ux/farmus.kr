const BOARDS = new Set(["story", "notice", "brand"]);

export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extra,
    },
  });
}

export function slugify(title) {
  const slug = String(title || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^\p{L}\p{N}-]/gu, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  return slug || `post-${Date.now()}`;
}

export function excerptOf(body) {
  const flat = String(body || "").replace(/!\[[^\]]*]\([^)]+\)/g, "").replace(/\s+/g, " ").trim();
  return flat.length > 140 ? `${flat.slice(0, 140)}…` : flat;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function safeUrl(url) {
  if (url.startsWith("/media/") || url.startsWith("/api/media/")) return url;
  if (/^https:\/\/(www\.)?(youtube\.com|youtu\.be|i\.ytimg\.com)\//.test(url)) return url;
  return "";
}

export function renderMarkdown(markdown) {
  const escaped = escapeHtml(markdown || "");
  const withInline = escaped
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, url) => {
      const href = safeUrl(url);
      return href ? `<img src="${href}" alt="${alt}" loading="lazy">` : "";
    })
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  return withInline
    .split(/\n{2,}/)
    .map((block) => `<p>${block.replaceAll("\n", "<br>")}</p>`)
    .join("");
}

export function isBoard(board) {
  return BOARDS.has(board);
}

export async function uniqueSlug(db, board, base, ignoreId = 0) {
  let slug = base;
  for (let n = 2; n < 50; n++) {
    const row = await db.prepare("SELECT id FROM posts WHERE board = ? AND slug = ?").bind(board, slug).first();
    if (!row || row.id === ignoreId) return slug;
    slug = `${base}-${n}`.slice(0, 80);
  }
  return `${base}-${Date.now()}`;
}
