const text = new TextEncoder();

function b64url(bytes) {
  let bin = "";
  for (const byte of bytes) bin += String.fromCharCode(byte);
  return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function b64urlDecode(value) {
  const pad = value.length % 4 === 0 ? "" : "=".repeat(4 - (value.length % 4));
  const bin = atob(value.replaceAll("-", "+").replaceAll("_", "/") + pad);
  return Uint8Array.from(bin, (char) => char.charCodeAt(0));
}

function safeEqual(a, b) {
  const left = text.encode(String(a));
  const right = text.encode(String(b));
  const length = Math.max(left.length, right.length);
  let diff = left.length === right.length ? 0 : 1;
  for (let i = 0; i < length; i++) diff |= (left[i] || 0) ^ (right[i] || 0);
  return diff === 0;
}

async function hmac(secret, value) {
  const key = await crypto.subtle.importKey("raw", text.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, text.encode(value));
  return b64url(new Uint8Array(sig));
}

export async function signSession(secret, maxAgeSeconds = 60 * 60 * 12) {
  const payload = b64url(text.encode(JSON.stringify({ role: "admin", exp: Date.now() + maxAgeSeconds * 1000 })));
  return `${payload}.${await hmac(secret, payload)}`;
}

export async function readSession(secret, token) {
  if (!secret || !token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  const expected = await hmac(secret, payload);
  if (!safeEqual(sig, expected)) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(b64urlDecode(payload)));
    if (data.role !== "admin" || data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

async function pbkdf2(password, saltHex, iterations) {
  const key = await crypto.subtle.importKey("raw", text.encode(password), "PBKDF2", false, ["deriveBits"]);
  const salt = Uint8Array.from(saltHex.match(/../g) || [], (pair) => parseInt(pair, 16));
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    256,
  );
  return [...new Uint8Array(bits)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function passwordMatches(env, password) {
  const hash = env.ADMIN_PASSWORD_HASH || "";
  if (hash.startsWith("pbkdf2:")) {
    const [, iterations, salt, expected] = hash.split(":");
    if (!iterations || !salt || !expected) return false;
    const actual = await pbkdf2(password, salt, Number(iterations));
    return safeEqual(actual, expected);
  }
  if (env.ADMIN_PASSWORD) return safeEqual(password, env.ADMIN_PASSWORD);
  return false;
}

export function sessionCookie(token, secure) {
  const parts = [
    `farmus_session=${token}`,
    "HttpOnly",
    "Path=/",
    "SameSite=Lax",
    "Max-Age=43200",
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function clearCookie(secure) {
  return `farmus_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secure ? "; Secure" : ""}`;
}

export function clientIp(request) {
  return request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
}

export function sameOriginWrite(request) {
  const site = request.headers.get("sec-fetch-site");
  if (!site) return true;
  return site === "same-origin" || site === "none";
}
