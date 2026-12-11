function esc(value) {
  return String(value || "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function card(post) {
  const cover = String(post.cover || "");
  const safeCover = cover.startsWith("/media/") || cover.startsWith("/api/media/") ? cover : "";
  const image = safeCover ? `<div class="card-media"><img src="${esc(safeCover)}" alt=""></div>` : "";
  return `<a class="card" href="${esc(post.href)}">${image}<div class="card-body"><span class="card-en">${esc(post.category)}</span><h2>${esc(post.title)}</h2><p class="muted">${esc(post.excerpt)}</p></div></a>`;
}

document.querySelectorAll("[data-live-board]").forEach(async (el) => {
  const board = el.dataset.liveBoard;
  const category = el.dataset.liveCategory || "";
  const params = new URLSearchParams({ board });
  if (category) params.set("category", category);
  if (el.dataset.liveOrder) params.set("order", el.dataset.liveOrder);
  try {
    const res = await fetch(`/api/posts?${params}`);
    if (!res.ok) return;
    const data = await res.json();
    if (!data.ok) return;
    if (!data.posts.length && el.dataset.liveHideEmpty === "1") {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    const target = el.querySelector("[data-live-cards]") || el;
    target.innerHTML = data.posts.map(card).join("") || `<p class="muted">등록된 글이 없습니다.</p>`;
  } catch {
    /* keep the static list when the database is not connected */
  }
});
