// 이야기 > 전체: 관리자 글(D1)을 붙이고, 게시판 설정(메뉴 순서·고정 글)을 적용합니다.
// 화면 편집(/edit/story)에서 관리자로 로그인해 있으면 "게시판 설정" 버튼으로 순서를 바꾸고 글을 고정합니다.
import { fitLine, loadLatest } from "../lib/youtube";

const root = document.querySelector("#story-rows");
const SHOW = Number(root?.dataset.show || 5);
let settings = { order: [], pins: {} };
let editing = false;
let draft = null;

function esc(value) {
  return String(value || "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

const rowsEl = () => [...root.querySelectorAll(".story-row")];
const itemsOf = (row) => [...row.querySelectorAll(".s-item")];

// 사진은 실제 크기를 보고 가로(16:9)·세로(9:16)·정사각(1:1) 칸을 고릅니다.
function fitRatio(item, img) {
  const set = () => {
    if (!img.naturalWidth || !img.naturalHeight) return;
    const r = img.naturalWidth / img.naturalHeight;
    item.classList.remove("wide", "tall", "square");
    item.classList.add(r >= 1.2 ? "wide" : r <= 0.83 ? "tall" : "square");
    const strip = item.closest(".story-strip");
    if (strip) fitStrip(strip);
  };
  if (img.complete) set();
  else img.addEventListener("load", set, { once: true });
}

function postItem(post, label) {
  const cover = String(post.cover || "");
  const safe = cover.startsWith("/media/") || cover.startsWith("/api/media/") ? cover : "";
  const date = String(post.createdAt || "").slice(0, 10);
  const media = safe
    ? `<a class="s-media" href="${esc(post.href)}"><img src="${esc(safe)}" alt="" loading="lazy"></a>`
    : `<a class="s-media s-text" href="${esc(post.href)}"><span>${esc(label)}</span><strong>${esc(post.title)}</strong></a>`;
  const el = document.createElement("article");
  el.className = `s-item ${safe ? "square" : "tall text"}`;
  el.dataset.id = `p:${post.id}`;
  el.dataset.date = date;
  el.innerHTML = `${media}<button type="button" class="s-pin" aria-pressed="false">고정</button><a class="s-title" href="${esc(post.href)}">${esc(post.title)}</a>${date ? `<span class="yt-date">${date.replaceAll("-", ".")}</span>` : ""}`;
  const img = el.querySelector("img");
  if (img) fitRatio(el, img);
  return el;
}

// 유튜브 영상: 빌드 때 목록을 /api/youtube 의 최신 목록으로 바꿉니다 (새 쇼츠가 배포 없이 붙도록).
function videoItem(video) {
  const ratio = video.short === false ? "wide" : "tall";
  const thumb = `https://i.ytimg.com/vi/${encodeURIComponent(video.id)}/${ratio === "tall" ? "oar2" : "maxresdefault"}.jpg`;
  const fallback = `https://i.ytimg.com/vi/${encodeURIComponent(video.id)}/hqdefault.jpg`;
  const date = String(video.published || "").slice(0, 10);
  const el = document.createElement("article");
  el.className = `s-item ${ratio}`;
  el.dataset.id = `yt:${video.id}`;
  el.dataset.date = date;
  el.innerHTML = `<button class="yt s-media" type="button" data-yt="${esc(video.id)}" aria-label="${esc(video.title)} 재생"><img src="${esc(thumb)}" data-fallback="${esc(fallback)}" alt="" loading="lazy"><span class="yt-play" aria-hidden="true"></span></button><button type="button" class="s-pin" aria-pressed="false">고정</button><p class="s-title">${esc(video.title)}</p>${date ? `<span class="yt-date">${date.replaceAll("-", ".")}</span>` : ""}`;
  const img = el.querySelector("img");
  img.addEventListener("error", () => {
    if (!img.src.endsWith(fallback)) img.src = fallback;
  });
  return el;
}

let latestVideos = null;
async function loadYouTube(row) {
  if (row.dataset.liveYoutube === undefined) return;
  try {
    latestVideos ??= loadLatest();
    const videos = await latestVideos;
    if (!Array.isArray(videos) || !videos.length) return;
    const match = row.dataset.liveYoutube ? new RegExp(row.dataset.liveYoutube) : null;
    const picked = videos.filter((v) => !match || match.test(v.title));
    if (!picked.length) return;
    const strip = row.querySelector(".story-strip");
    if (strip.querySelector(".yt.playing")) return; // 재생 중이면 건드리지 않습니다.
    strip.querySelectorAll('.s-item[data-id^="yt:"]').forEach((el) => el.remove());
    strip.querySelector(".s-empty")?.remove();
    const all = [...itemsOf(row), ...picked.map(videoItem)];
    all.sort((a, b) => (b.dataset.date || "").localeCompare(a.dataset.date || ""));
    all.forEach((el) => strip.append(el));
    row.dataset.base = all.map((el) => el.dataset.id).join(" ");
  } catch {
    /* 피드를 못 읽으면 미리 만든 목록을 그대로 씁니다. */
  }
}

async function loadLive(row) {
  const board = row.dataset.liveBoard;
  if (!board) return;
  const params = new URLSearchParams({ board });
  if (row.dataset.liveCategory) params.set("category", row.dataset.liveCategory);
  const asc = row.dataset.liveOrder === "asc";
  if (asc) params.set("order", "asc");
  try {
    const res = await fetch(`/api/posts?${params}`);
    if (!res.ok) return;
    const data = await res.json();
    if (!data.ok || !data.posts.length) return;
    const strip = row.querySelector(".story-strip");
    const label = row.querySelector("h2")?.textContent || "";
    const fresh = data.posts.slice(0, 40).map((post) => postItem(post, label));
    if (row.dataset.liveMode === "replace") strip.querySelectorAll(".s-item").forEach((el) => el.remove());
    strip.querySelector(".s-empty")?.remove();
    const all = [...itemsOf(row), ...fresh];
    all.sort((a, b) => (asc ? -1 : 1) * (b.dataset.date || "").localeCompare(a.dataset.date || ""));
    all.forEach((el) => strip.append(el));
    row.dataset.base = all.map((el) => el.dataset.id).join(" ");
  } catch {
    /* 데이터베이스가 연결되지 않았으면 미리 만든 목록을 그대로 씁니다. */
  }
}

// 설정을 화면에 적용: 메뉴 순서, 고정 글을 앞으로, 그다음 최근 순서. 한 줄에 SHOW개만 보입니다.
function apply(conf) {
  const order = conf.order || [];
  const rank = (key) => {
    const i = order.indexOf(key);
    return i === -1 ? 100 : i;
  };
  const rows = rowsEl();
  rows.forEach((row, i) => { if (!row.dataset.home) row.dataset.home = String(i); });
  rows
    .sort((a, b) => rank(a.dataset.row) - rank(b.dataset.row) || Number(a.dataset.home) - Number(b.dataset.home))
    .forEach((row) => root.append(row));
  for (const row of rows) {
    const strip = row.querySelector(".story-strip");
    const pins = (conf.pins || {})[row.dataset.row] || [];
    const items = itemsOf(row);
    if (!row.dataset.base) row.dataset.base = items.map((el) => el.dataset.id).join(" ");
    const base = row.dataset.base.split(" ");
    const pos = (el) => {
      const p = pins.indexOf(el.dataset.id);
      return p === -1 ? 1000 + base.indexOf(el.dataset.id) : p;
    };
    items.sort((a, b) => pos(a) - pos(b));
    // 크기를 지키는 줄은 칸 수(가로 영상 3칸)로, 나머지는 개수로 자릅니다.
    const line = strip.classList.contains("keep-size")
      ? fitLine(items.map((el) => ({ ratio: ratioName(el), pinned: pins.includes(el.dataset.id) })), SHOW)
      : null;
    items.forEach((el, i) => {
      const pinned = pins.includes(el.dataset.id);
      el.classList.toggle("pinned", pinned);
      el.querySelector(".s-pin")?.setAttribute("aria-pressed", String(pinned));
      el.hidden = !editing && (line ? !line.includes(i) : i >= SHOW);
      strip.append(el);
    });
    fitStrip(strip);
  }
}

const RATIO = { wide: 16 / 9, tall: 9 / 16, square: 1 };
const ratioName = (el) => ["wide", "tall", "square"].find((r) => el.classList.contains(r));
function fitStrip(strip) {
  const shown = itemsOf(strip).filter((el) => !el.hidden).slice(0, SHOW);
  const sum = shown.reduce((acc, el) => acc + (RATIO[ratioName(el)] || 1), 0);
  strip.style.setProperty("--n", String(Math.max(shown.length, 1)));
  strip.style.setProperty("--sum", String(sum || 9 / 16));
}

function currentOrder() {
  return rowsEl().map((row) => row.dataset.row);
}

function setEditing(on) {
  editing = on;
  root.classList.toggle("editing", on);
  document.querySelector("#story-settings").hidden = on;
  document.querySelector("#story-save").hidden = !on;
  document.querySelector("#story-cancel").hidden = !on;
  document.querySelector("#story-admin-note").textContent = on
    ? "▲▼로 메뉴 순서를 바꾸고, 각 글의 '고정'을 누르면 그 줄 맨 앞에 고정됩니다. 한 줄에 5개까지 보입니다."
    : "";
  apply(on ? draft : settings);
}

function bindAdmin() {
  const box = document.querySelector("#story-admin");
  box.hidden = false;
  document.querySelector("#story-settings").addEventListener("click", () => {
    draft = { order: currentOrder(), pins: JSON.parse(JSON.stringify(settings.pins || {})) };
    setEditing(true);
  });
  document.querySelector("#story-cancel").addEventListener("click", () => setEditing(false));
  document.querySelector("#story-save").addEventListener("click", async () => {
    draft.order = currentOrder();
    const note = document.querySelector("#story-admin-note");
    const res = await fetch("/api/admin/board-settings", {
      method: "PUT",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key: "story", value: draft }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!data?.ok) {
      note.textContent = "저장하지 못했습니다. 다시 로그인한 뒤 해 보세요.";
      return;
    }
    settings = draft;
    setEditing(false);
    note.textContent = "저장했습니다.";
  });
  root.addEventListener("click", (event) => {
    if (!editing) return;
    const move = event.target.closest(".row-move");
    if (move) {
      const order = currentOrder();
      const key = move.closest(".story-row").dataset.row;
      const i = order.indexOf(key);
      const j = i + Number(move.dataset.move);
      if (j < 0 || j >= order.length) return;
      [order[i], order[j]] = [order[j], order[i]];
      draft.order = order;
      apply(draft);
      return;
    }
    const pin = event.target.closest(".s-pin");
    if (pin) {
      const item = pin.closest(".s-item");
      const key = item.closest(".story-row").dataset.row;
      const list = (draft.pins[key] = draft.pins[key] || []);
      const at = list.indexOf(item.dataset.id);
      if (at === -1) list.push(item.dataset.id);
      else list.splice(at, 1);
      apply(draft);
    }
  });
}

// 유튜브 영상은 눌렀을 때 그 자리에서 재생합니다.
function bindVideos() {
  root.querySelectorAll(".yt img[data-fallback]").forEach((img) => {
    img.addEventListener("error", () => {
      const fallback = img.dataset.fallback;
      if (fallback && !img.src.endsWith(fallback)) img.src = fallback;
    });
  });
  root.addEventListener("click", (event) => {
    const button = event.target.closest(".yt");
    if (!button || editing || button.classList.contains("playing")) return;
    const id = button.dataset.yt;
    if (!id) return;
    button.classList.add("playing");
    const frame = document.createElement("iframe");
    frame.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1`;
    frame.title = button.getAttribute("aria-label") || "YouTube";
    frame.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
    frame.allowFullscreen = true;
    button.append(frame);
  });
}

if (root) {
  bindVideos();
  apply(settings);
  const live = Promise.all(rowsEl().map((row) => loadYouTube(row).then(() => loadLive(row))));
  const conf = fetch("/api/board-settings?key=story")
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => { if (data?.ok && data.value) settings = data.value; })
    .catch(() => {});
  Promise.all([live, conf]).then(() => apply(settings));
  // "게시판 설정"은 화면 편집(/edit/story) 안에서만 보입니다. 일반 /story 화면에서는 로그인해 있어도 숨깁니다.
  if (location.pathname.startsWith("/edit")) {
    fetch("/api/admin/session", { credentials: "same-origin" })
      .then((res) => res.json())
      .then((data) => { if (data?.admin) bindAdmin(); })
      .catch(() => {});
  }
}
