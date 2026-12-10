/**
 * Instagram Graph API for the @farmuskr grid.
 * The token comes only from the host environment or a KV value written by the refresh job.
 */

function json(status, body, cache = "no-store") {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": cache,
    },
  });
}

export async function readInstagramToken(env) {
  try {
    const stored = await env.INSTAGRAM_KV?.get?.("access_token");
    if (stored) return stored;
  } catch {
    /* no KV binding */
  }
  return env.INSTAGRAM_ACCESS_TOKEN || "";
}

export async function fetchInstagramMedia(token) {
  const url = new URL("https://graph.instagram.com/me/media");
  url.searchParams.set("fields", "id,caption,media_url,permalink,thumbnail_url,media_type");
  url.searchParams.set("limit", "6");
  url.searchParams.set("access_token", token);
  const res = await fetch(url);
  if (!res.ok) return [];
  const data = await res.json();
  return (data.data || [])
    .slice(0, 6)
    .map((item) => ({
      id: item.id,
      permalink: item.permalink,
      caption: item.caption || "",
      image: item.media_type === "VIDEO" ? item.thumbnail_url || item.media_url : item.media_url,
    }))
    .filter((item) => item.image && item.permalink);
}

export async function handleInstagram(request, env) {
  if (request.method !== "GET" && request.method !== "POST") {
    return json(405, { ok: false, error: "method" });
  }
  const token = await readInstagramToken(env);
  if (!token) return json(200, { ok: false, configured: false, items: [] });
  try {
    const items = await fetchInstagramMedia(token);
    return json(200, { ok: true, configured: true, items }, "public, max-age=3600");
  } catch {
    return json(200, { ok: false, configured: true, items: [] });
  }
}

export async function refreshLongLivedToken(token) {
  const url = new URL("https://graph.instagram.com/refresh_access_token");
  url.searchParams.set("grant_type", "ig_refresh_token");
  url.searchParams.set("access_token", token);
  const res = await fetch(url);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    const message = String(data?.error?.message || "instagram refresh failed").replaceAll(token, "[token]");
    throw new Error(message);
  }
  return { accessToken: data.access_token, expiresIn: data.expires_in };
}
