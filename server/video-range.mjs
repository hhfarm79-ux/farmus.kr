// 아이폰·맥 Safari는 영상을 구간(Range)으로 나눠 받지 못하면 재생하지 않습니다.
// Cloudflare 정적 파일은 Range를 무시하고 전체를 보내므로, /video/ 파일은 여기서 요청한 구간만 잘라 보냅니다.
export function parseRange(value, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec((value || "").trim());
  if (!m || (!m[1] && !m[2])) return null; // 여러 구간이나 모르는 형식은 전체를 보냅니다.
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (m[1] && m[2] && Number(m[2]) < start) return null;
  return start >= size ? "unsatisfiable" : { start, end };
}

export async function withRange(request, res) {
  if (res.status !== 200) return res;
  const headers = new Headers(res.headers);
  headers.set("accept-ranges", "bytes");
  const value = request.headers.get("range");
  if (!value || request.method !== "GET") return new Response(res.body, { status: 200, headers });
  const body = await res.arrayBuffer();
  const range = parseRange(value, body.byteLength);
  if (!range) return new Response(body, { status: 200, headers });
  headers.delete("content-length");
  if (range === "unsatisfiable") {
    headers.set("content-range", `bytes */${body.byteLength}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set("content-range", `bytes ${range.start}-${range.end}/${body.byteLength}`);
  return new Response(body.slice(range.start, range.end + 1), { status: 206, headers });
}
