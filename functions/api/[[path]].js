import { clearCookie, clientIp, passwordMatches, readSession, sameOriginWrite, sessionCookie, signSession } from "../../server/auth.mjs";
import { excerptOf, isBoard, json, slugify, uniqueSlug } from "../../server/posts.mjs";
import { saveEdits } from "../../server/page-edits.mjs";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 8;

async function session(request, env) {
  const cookie = request.headers.get("cookie") || "";
  const token = cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("farmus_session="))?.slice("farmus_session=".length);
  return readSession(env.SESSION_SECRET, token);
}

function secure(request) {
  return new URL(request.url).protocol === "https:";
}

async function tooMany(db, ip) {
  const since = Date.now() - WINDOW_MS;
  await db.prepare("DELETE FROM login_attempts WHERE at < ?").bind(since).run();
  const row = await db.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ? AND at >= ?").bind(ip, since).first();
  return (row?.n || 0) >= MAX_FAILS;
}

async function bodyOf(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

function rowOut(row, withBody = false) {
  const post = {
    id: row.id,
    board: row.board,
    category: row.category,
    title: row.title,
    slug: row.slug,
    excerpt: row.excerpt,
    cover: row.cover,
    published: Boolean(row.published),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    href: row.board === "notice" ? `/story/n/${encodeURIComponent(row.slug)}` : `/story/p/${encodeURIComponent(row.slug)}`,
  };
  if (withBody) post.body = row.body;
  return post;
}

export async function onRequest(context) {
  const { request, env } = context;
  const raw = context.params.path;
  const parts = (Array.isArray(raw) ? raw : String(raw || "").split("/")).filter(Boolean);
  const db = env.DB;
  if (!db) return json({ ok: false, error: "db" }, 500);

  if (request.method !== "GET" && request.method !== "HEAD" && !sameOriginWrite(request)) {
    return json({ ok: false, error: "origin" }, 403);
  }

  if (parts[0] === "posts" && request.method === "GET") {
    if (parts[1]) {
      const row = await db.prepare("SELECT * FROM posts WHERE id = ? AND published = 1").bind(Number(parts[1])).first();
      if (!row) return json({ ok: false }, 404);
      return json({ ok: true, post: rowOut(row, true) });
    }
    const url = new URL(request.url);
    const board = url.searchParams.get("board") || "";
    const category = url.searchParams.get("category") || "";
    if (!isBoard(board)) return json({ ok: false, error: "board" }, 400);
    const rows = category
      ? await db.prepare("SELECT * FROM posts WHERE board = ? AND category = ? AND published = 1 ORDER BY created_at DESC, id DESC").bind(board, category).all()
      : await db.prepare("SELECT * FROM posts WHERE board = ? AND published = 1 ORDER BY created_at DESC, id DESC").bind(board).all();
    return json({ ok: true, posts: (rows.results || []).map((row) => rowOut(row)) });
  }

  if (parts[0] === "media" && parts[1] && request.method === "GET") {
    const media = await db.prepare("SELECT mime, data FROM media WHERE id = ?").bind(parts[1]).first();
    if (!media) return new Response("not found", { status: 404 });
    const bytes = Uint8Array.from(atob(media.data), (char) => char.charCodeAt(0));
    return new Response(bytes, {
      headers: { "content-type": media.mime, "cache-control": "public, max-age=31536000, immutable" },
    });
  }

  const admin = await session(request, env);
  const secret = env.SESSION_SECRET;

  if (parts[0] === "admin" && parts[1] === "login" && request.method === "POST") {
    if (!secret || (!(env.ADMIN_PASSWORD_HASH || "").startsWith("pbkdf2:") && !env.ADMIN_PASSWORD)) {
      return json({ ok: false, error: "unconfigured" }, 500);
    }
    const ip = clientIp(request);
    if (await tooMany(db, ip)) return json({ ok: false, error: "rate" }, 429);
    const body = await bodyOf(request);
    if (!(await passwordMatches(env, String(body.password || "")))) {
      await db.prepare("INSERT INTO login_attempts (ip, at) VALUES (?, ?)").bind(ip, Date.now()).run();
      return json({ ok: false, error: "auth" }, 401);
    }
    const token = await signSession(secret);
    return json({ ok: true }, 200, { "set-cookie": sessionCookie(token, secure(request)) });
  }

  if (parts[0] === "admin" && parts[1] === "logout" && request.method === "POST") {
    return json({ ok: true }, 200, { "set-cookie": clearCookie(secure(request)) });
  }

  if (parts[0] === "admin" && parts[1] === "session" && request.method === "GET") {
    return json({ ok: true, admin: Boolean(admin) });
  }

  if (!admin) return json({ ok: false, error: "auth" }, 401);

  if (parts[0] === "admin" && parts[1] === "posts" && request.method === "GET" && !parts[2]) {
    const url = new URL(request.url);
    const board = url.searchParams.get("board") || "";
    const rows = board && isBoard(board)
      ? await db.prepare("SELECT * FROM posts WHERE board = ? ORDER BY updated_at DESC, id DESC").bind(board).all()
      : await db.prepare("SELECT * FROM posts ORDER BY updated_at DESC, id DESC").all();
    return json({ ok: true, posts: (rows.results || []).map((row) => rowOut(row)) });
  }

  if (parts[0] === "admin" && parts[1] === "posts" && parts[2] && request.method === "GET") {
    const row = await db.prepare("SELECT * FROM posts WHERE id = ?").bind(Number(parts[2])).first();
    if (!row) return json({ ok: false }, 404);
    return json({ ok: true, post: rowOut(row, true) });
  }

  if (parts[0] === "admin" && parts[1] === "posts" && request.method === "POST" && !parts[2]) {
    const body = await bodyOf(request);
    if (!isBoard(body.board) || !String(body.title || "").trim()) return json({ ok: false, error: "invalid" }, 400);
    const now = new Date().toISOString();
    const slug = await uniqueSlug(db, body.board, slugify(body.slug || body.title));
    const text = String(body.body || "").slice(0, 100000);
    const result = await db.prepare(
      "INSERT INTO posts (board, category, title, slug, excerpt, body, cover, published, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).bind(
      body.board,
      String(body.category || "").slice(0, 40),
      String(body.title).trim().slice(0, 200),
      slug,
      excerptOf(text),
      text,
      String(body.cover || "").slice(0, 200),
      body.published ? 1 : 0,
      now,
      now,
    ).run();
    return json({ ok: true, id: result.meta.last_row_id, slug });
  }

  if (parts[0] === "admin" && parts[1] === "posts" && parts[2] && request.method === "PUT") {
    const id = Number(parts[2]);
    const current = await db.prepare("SELECT * FROM posts WHERE id = ?").bind(id).first();
    if (!current) return json({ ok: false }, 404);
    const body = await bodyOf(request);
    if (!isBoard(body.board) || !String(body.title || "").trim()) return json({ ok: false, error: "invalid" }, 400);
    const slug = await uniqueSlug(db, body.board, slugify(body.slug || body.title), id);
    const text = String(body.body || "").slice(0, 100000);
    await db.prepare(
      "UPDATE posts SET board = ?, category = ?, title = ?, slug = ?, excerpt = ?, body = ?, cover = ?, published = ?, updated_at = ? WHERE id = ?",
    ).bind(
      body.board,
      String(body.category || "").slice(0, 40),
      String(body.title).trim().slice(0, 200),
      slug,
      excerptOf(text),
      text,
      String(body.cover || "").slice(0, 200),
      body.published ? 1 : 0,
      new Date().toISOString(),
      id,
    ).run();
    return json({ ok: true, id, slug });
  }

  if (parts[0] === "admin" && parts[1] === "posts" && parts[2] && request.method === "DELETE") {
    await db.prepare("DELETE FROM posts WHERE id = ?").bind(Number(parts[2])).run();
    return json({ ok: true });
  }

  if (parts[0] === "admin" && parts[1] === "media" && request.method === "POST") {
    const body = await bodyOf(request);
    const match = String(body.dataUrl || "").match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!match || match[2].length > 280000) return json({ ok: false, error: "image" }, 400);
    const id = crypto.randomUUID().replaceAll("-", "");
    await db.prepare("INSERT INTO media (id, mime, data, created_at) VALUES (?, ?, ?, ?)").bind(id, match[1], match[2], new Date().toISOString()).run();
    return json({ ok: true, url: `/api/media/${id}` });
  }

  if (parts[0] === "admin" && parts[1] === "edits" && request.method === "POST") {
    return saveEdits(db, await bodyOf(request));
  }

  return json({ ok: false, error: "notfound" }, 404);
}
