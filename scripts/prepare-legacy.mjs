/**
 * One-time migration from the crawled Gnuboard archive in /tmp/farmus-data.
 * Writes optimized WebP files and JSON the site renders. Safe to re-run locally.
 */
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const ROOT = path.resolve(import.meta.dirname, "..");
const SRC = "/tmp/farmus-data";
const MEDIA = path.join(ROOT, "public/media");
const BRAND = path.join(ROOT, "public/brand");
const DATA = path.join(ROOT, "src/data");

const posts = JSON.parse(await readFile(path.join(SRC, "posts.json"), "utf8"));
const imageMap = JSON.parse(await readFile(path.join(SRC, "imagemap.json"), "utf8")).map;

function norm(url) {
  if (!url) return "";
  let u = url.replaceAll("&amp;", "&").split("?")[0].trim();
  if (u.startsWith("//")) u = `http:${u}`;
  if (u.startsWith("/")) u = `http://farmus.kr${u}`;
  return u;
}

function lookup(url) {
  const u = norm(url);
  return (
    imageMap[u] ||
    imageMap[u.replace("http://www.", "http://")] ||
    imageMap[u.replace("http://farmus.kr", "http://www.farmus.kr")] ||
    null
  );
}

async function download(url) {
  const u = norm(url);
  if (imageMap[u]) return imageMap[u];
  const res = await fetch(u, { headers: { "User-Agent": "FarmusSiteRebuild/1.0" } });
  if (!res.ok) throw new Error(`${res.status} ${u}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 400 || buf.subarray(0, 20).toString("utf8").includes("<")) {
    throw new Error(`not an image ${u}`);
  }
  const ext = path.extname(new URL(u).pathname).toLowerCase() || ".jpg";
  const dest = path.join(SRC, "orig", createHash("sha1").update(u).digest("hex").slice(0, 16) + ext);
  await writeFile(dest, buf);
  imageMap[u] = dest;
  return dest;
}

const listHtml = await readFile(path.join(SRC, "list2000.html"), "utf8");
const thumbById = new Map();
for (const match of listHtml.matchAll(/wr_id=(\d+)"[^>]*>\s*<img[^>]+src="([^"]+)"/g)) {
  thumbById.set(match[1], match[2]);
}

for (const [id, thumb] of thumbById) {
  const file = thumb.split("/thumb-")[1];
  if (!file) continue;
  const originalName = file.replace(/_\d+x\d+(?=\.)/, "");
  const original = `http://farmus.kr/data/file/2000/${originalName}`;
  try {
    await download(original);
    thumbById.set(id, original);
  } catch {
    try {
      await download(thumb);
    } catch {
      /* keep going */
    }
  }
}

await mkdir(MEDIA, { recursive: true });
await mkdir(BRAND, { recursive: true });
await mkdir(DATA, { recursive: true });

const converted = new Map();

async function toWebp(file, alt) {
  if (!file) return null;
  if (converted.has(file)) {
    const hit = converted.get(file);
    return { ...hit, alt };
  }
  let buf;
  try {
    buf = await readFile(file);
  } catch {
    return null;
  }
  try {
    const pipeline = sharp(buf, { failOn: "none" }).rotate();
    const meta = await pipeline.metadata();
    if (!meta.width || meta.width < 40 || !meta.height || meta.height < 40) return null;
    const outBuf = await pipeline
      .resize({ width: 1600, height: 2200, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 72, effort: 4 })
      .toBuffer();
    const hash = createHash("sha1").update(outBuf).digest("hex").slice(0, 16);
    const filename = `${hash}.webp`;
    const dest = path.join(MEDIA, filename);
    await writeFile(dest, outBuf);
    const sized = await sharp(outBuf).metadata();
    const item = { src: `/media/${filename}`, w: sized.width || 0, h: sized.height || 0, alt };
    converted.set(file, item);
    return { ...item, alt };
  } catch (error) {
    console.warn("skip", file, error.message);
    return null;
  }
}

function cleanText(title, text) {
  const lines = String(text || "")
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const kept = [];
  for (const line of lines) {
    if (line === title) continue;
    const hashes = line.match(/#/g)?.length ?? 0;
    if (line.startsWith("#") || (hashes >= 3 && line.length < 240)) continue;
    kept.push(line);
  }
  return kept.join("\n\n").trim();
}

function excerpt(text, n = 110) {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= n) return flat;
  return `${flat.slice(0, n).trim()}…`;
}

async function imagesFrom(urls, alt) {
  const out = [];
  const seen = new Set();
  for (const url of urls || []) {
    if (/\/thumb-/i.test(url) && (urls || []).some((other) => other !== url && !/\/thumb-/i.test(other))) {
      continue;
    }
    const file = lookup(url);
    const img = await toWebp(file, alt);
    if (!img || seen.has(img.src)) continue;
    seen.add(img.src);
    out.push(img);
  }
  return out;
}

function brandOf(title) {
  const t = title.toLowerCase();
  if (title.includes("해풍") || title.includes("고흥")) return "goheung";
  if (title.includes("곶감") || t.includes("gotgam") || t.includes("tiger")) return "gotgam";
  if (t.includes("fruit") || title.includes("프룻")) return "fruit-kid";
  if (t.includes("oxxo") || title.includes("옥쏘")) return "oxxo";
  if (t.includes("chef") || title.includes("셰프")) return "mr-chef";
  if (title.includes("1614") || title.includes("톨")) return "tol-1614";
  return null;
}

const byBoard = (board) => posts.filter((post) => post.board === board && !post.error);

const brandDefs = [
  {
    slug: "goheung",
    name: "고흥해풍쌀",
    en: "Goheung Haepung Rice",
    sheet: "5000",
    trademark: "제 40-1335880호",
    goods: "고흥 유기농 쌀 (백미, 현미)",
    summary:
      "전남 고흥에서 남해 바닷바람을 맞고 자란 쌀 브랜드입니다. 브랜드 시트에는 농약·화학비료·퇴비를 쓰지 않는 3無, 그리고 해풍 맞고 자란 자연재배 쌀이라고 적혀 있습니다. 백미와 현미를 소포장으로 구성했습니다.",
    points: ["3無 · 농약무, 화학비료무, 퇴비무", "백미 · 현미 소포장", "상표등록 제 40-1335880호", "농식품, 방앗간, 로컬푸드"],
  },
  {
    slug: "gotgam",
    name: "산청곶감",
    en: "Tiger Gotgam",
    sheet: "5005",
    trademark: "제 40-2114901호",
    goods: "곶감 선물세트",
    summary:
      "지리산 호랭이도 반한 산청 곶감. 영문 이름은 Tiger Gotgam입니다. 산청의 곶감을 호랑이 캐릭터와 선물세트로 정리한 브랜드이며, 식품과 카페, 굿즈로 쓰이도록 잡혀 있습니다.",
    points: ["지리산 산청 곶감", "선물세트 7개입 · 21개입", "상표등록 제 40-2114901호", "식품, 카페, 굿즈"],
  },
  {
    slug: "fruit-kid",
    name: "Fruit Kid",
    en: "Fruit Kid",
    sheet: "5001",
    trademark: "제 40-1251191호 · 제 40-1251200호",
    goods: "유기농 동결건조과일칩, 유기농 과채즙",
    summary:
      "아이들을 위한 과일 브랜드입니다. 동결건조 과일칩과 과채즙을 만들었고, 사과와 배 상표를 등록해 두었습니다. 카페와 프랜차이즈 채널도 활용 범위에 들어 있습니다.",
    points: ["동결건조 과일칩", "유기농 과채즙", "사과 · 배 상표등록", "식품, 프랜차이즈, 카페"],
  },
  {
    slug: "oxxo",
    name: "OXXO",
    en: "OXXO",
    sheet: "5002",
    trademark: "제 40-1335878호",
    goods: "발효홍삼농축액, 홍삼콜라겐",
    summary:
      "전북 진안 홍삼 산지에서 출발한 건강식품 브랜드입니다. 발효홍삼농축액과 홍삼콜라겐, 키즈·옐로우 스틱, 선물세트로 구성되어 있습니다.",
    points: ["진안 홍삼", "발효홍삼 · 콜라겐 스틱", "키즈 · 옐로우 · 기프트", "상표등록 제 40-1335878호"],
  },
  {
    slug: "mr-chef",
    name: "MR.CHEF",
    en: "MR.CHEF",
    sheet: "5003",
    trademark: "제 40-1507858호",
    goods: "건표고버섯 선물세트",
    summary:
      "해발 900m 청정지역에서 자란 건표고버섯 브랜드입니다. 미스터 셰프 캐릭터로 선물세트와 버섯 판매를 풀어 두었습니다.",
    points: ["건표고버섯", "해발 900m 청정지역", "선물세트", "상표등록 제 40-1507858호"],
  },
  {
    slug: "tol-1614",
    name: "톨 1614",
    en: "TOL 1614",
    sheet: "5004",
    trademark: "제 40-1510081호",
    goods: "백미, 현미, 잡곡",
    summary:
      "백미, 현미, 잡곡을 위한 브랜드입니다. 방앗간과 로컬푸드에서 쓰이도록 정리되어 있고, 상표가 등록되어 있습니다.",
    points: ["백미 · 현미 · 잡곡", "방앗간 · 로컬푸드", "상표등록 제 40-1510081호"],
  },
];

const products = [];
for (const post of byBoard("2001")) {
  const images = await imagesFrom(post.images, post.title);
  products.push({
    slug: `p${post.id}`,
    title: post.title,
    text: cleanText(post.title, post.text),
    images: images.slice(0, 4),
    brand: brandOf(post.title),
  });
}

const brands = [];
for (const def of brandDefs) {
  const sheet = byBoard(def.sheet)[0];
  const images = sheet ? await imagesFrom(sheet.images, def.name) : [];
  const youtube = sheet?.youtube?.[0] || null;
  brands.push({
    ...def,
    sheet: undefined,
    youtube,
    images,
    products: products.filter((item) => item.brand === def.slug),
  });
}

const cases = [];
for (const post of byBoard("2000")) {
  const urls = [...(post.images || [])];
  const upgraded = thumbById.get(post.id);
  if (upgraded) urls.push(upgraded);
  const images = await imagesFrom(urls, post.title);
  cases.push({
    slug: `c2000-${post.id}`,
    title: post.title,
    text: cleanText(post.title, post.text),
    images,
    brand: brandOf(post.title),
  });
}

const organic = [];
for (const post of byBoard("4002")) {
  const numMatch = post.title.match(/^(\d+)\./);
  const num = numMatch ? numMatch[1].padStart(2, "0") : post.id;
  const text = cleanText(post.title, post.text);
  organic.push({
    num,
    title: post.title.replace(/^\d+\.\s*/, ""),
    text,
    excerpt: excerpt(text),
    images: await imagesFrom(post.images, post.title),
  });
}
organic.sort((a, b) => a.num.localeCompare(b.num));

function videosOf(board) {
  const list = [];
  const seen = new Set();
  for (const post of byBoard(board)) {
    const id = post.youtube?.[0];
    if (!id || seen.has(id)) continue;
    seen.add(id);
    list.push({
      title: post.title.replace(/\s+/g, " ").trim(),
      youtube: id,
      text: cleanText(post.title, post.text),
    });
  }
  return list;
}

const noticePost = byBoard("1004")[0];
const notice = {
  slug: "rename-2025",
  title: noticePost.title,
  text: cleanText(noticePost.title, noticePost.text),
  date: "2025-04-25",
};

const certs = [];
for (const post of byBoard("1002")) {
  certs.push({ title: post.title, images: await imagesFrom(post.images, post.title) });
}

const introPost = byBoard("1000")[0];
const intro = await imagesFrom(introPost.images, "팜어스 회사소개서");

const extras = [];
for (const [board, kind] of [
  ["3000", "콜라보레이션"],
  ["3001", "OEM · ODM"],
  ["2002", "브랜드 개발 과정"],
  ["3003", "청년여수영농조합법인"],
]) {
  const post = byBoard(board)[0];
  if (!post) continue;
  extras.push({
    kind,
    title: post.title,
    text: cleanText(post.title, post.text),
    images: await imagesFrom(post.images, post.title),
  });
}

const looseProducts = products.filter((item) => !item.brand);

const ytXml = await readFile(path.join(SRC, "yt.xml"), "utf8");
const youtube = [];
for (const entry of ytXml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
  const block = entry[1];
  const id = block.match(/<yt:videoId>([^<]+)/)?.[1];
  const title = block.match(/<title>([^<]+)/)?.[1];
  const published = block.match(/<published>([^<]+)/)?.[1]?.slice(0, 10) || "";
  if (!id || !title) continue;
  youtube.push({
    id,
    title: title.replaceAll("&quot;", '"').replaceAll("&amp;", "&").replaceAll("&#39;", "'"),
    published,
  });
}

const faq = [
  {
    q: "팜어스는 어떤 회사인가요?",
    a: "팜어스 주식회사(Farmus Inc.)는 재배 관리, 가공·품질, 패키지·브랜딩, 판매·유통을 한 흐름으로 다루는 농업매니지먼트 회사입니다. 2025년 4월 25일 팜어스 농업회사법인 주식회사에서 지금의 상호로 바뀌었습니다.",
  },
  {
    q: "사무실은 어디에 있나요?",
    a: "본사는 서울시 강남구 역삼로 140 청암빌딩 3층입니다. 지사는 전북 무주군 안성면 덕산로 269입니다.",
  },
  {
    q: "연락은 어떻게 하나요?",
    a: "협업과 안내는 전화 010-5238-7633 로만 받습니다.",
  },
  {
    q: "상품은 어디서 사나요?",
    a: "이 사이트는 회사와 브랜드를 소개합니다. 구매 문의는 전화 010-5238-7633으로 합니다.",
  },
  {
    q: "어떤 브랜드가 있나요?",
    a: "고흥해풍쌀, 지리산 호랭이도 반한 산청곶감(Tiger Gotgam), Fruit Kid, OXXO, MR.CHEF, 톨 1614가 주요 브랜드입니다. 상표등록증은 회사소개에 있습니다.",
  },
  {
    q: "고흥해풍쌀은 어떤 쌀인가요?",
    a: "전남 고흥에서 바닷바람을 맞고 자란 쌀로 소개됩니다. 브랜드 자료에는 농약·화학비료·퇴비를 쓰지 않는 3無 자연재배, 백미와 현미 소포장, 상표 제 40-1335880호가 적혀 있습니다.",
  },
  {
    q: "산청곶감과 Tiger Gotgam은 같은 브랜드인가요?",
    a: "예. 한글 이름은 지리산 호랭이도 반한 산청 곶감이고, 영문 이름은 Tiger Gotgam입니다. 곶감 선물세트로 구성되어 있습니다.",
  },
  {
    q: "농가와는 어떻게 일하나요?",
    a: "산지의 재배와 품질을 함께 보고, 필요한 상품과 브랜드, 판매 채널을 붙입니다. Farm & Farmers 영상과 ORGANIC STORY에 그 과정이 남아 있습니다. 협업은 전화 010-5238-7633 로 문의하면 됩니다.",
  },
  {
    q: "예전 사이트에 있던 디자인·패키지 작업은 어디에 있나요?",
    a: "브랜드 개발 사례로 농업매니지먼트 페이지에 모아 두었습니다. 패키지와 네이밍은 생산에서 유통으로 가는 과정의 한 단계입니다.",
  },
  {
    q: "SNS는 어디를 보면 되나요?",
    a: "유튜브 @farmuskr, 인스타그램 @farmuskr, 페이스북 us.farm.1, 네이버 카페 cafe.naver.com/farmakers 입니다. 모든 페이지 하단에도 같은 링크가 있습니다.",
  },
];

await writeFile(path.join(DATA, "brands.json"), JSON.stringify(brands, null, 2));
await writeFile(path.join(DATA, "cases.json"), JSON.stringify(cases, null, 2));
await writeFile(path.join(DATA, "organic.json"), JSON.stringify(organic, null, 2));
await writeFile(
  path.join(DATA, "videos.json"),
  JSON.stringify({ farmers: videosOf("4003"), tv: videosOf("4000") }, null, 2),
);
await writeFile(
  path.join(DATA, "company.json"),
  JSON.stringify({ notice, certs, intro, extras, looseProducts }, null, 2),
);
await writeFile(path.join(DATA, "youtube.json"), JSON.stringify(youtube, null, 2));
await writeFile(path.join(DATA, "faq.json"), JSON.stringify(faq, null, 2));

const logoBlack = lookup("http://farmus.kr/index/logo.png");
const logoGreen = lookup("http://farmus.kr/index/logo-dark2.png");
const icon = lookup("http://farmus.kr/index/g1.png");
if (logoBlack) {
  await copyFile(logoBlack, path.join(BRAND, "logo-black.png"));
  const { data, info } = await sharp(logoBlack).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255;
    data[i + 1] = 255;
    data[i + 2] = 255;
  }
  await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .png()
    .toFile(path.join(BRAND, "logo-white.png"));
}
if (logoGreen) await copyFile(logoGreen, path.join(BRAND, "logo-green.png"));
if (icon) {
  await copyFile(icon, path.join(ROOT, "public/favicon.png"));
  await sharp(icon).resize(180, 180, { fit: "contain", background: "#009850" }).png().toFile(path.join(ROOT, "public/apple-touch-icon.png"));
}

const mediaCount = converted.size;
console.log(JSON.stringify({
  brands: brands.length,
  cases: cases.length,
  organic: organic.length,
  products: products.length,
  certs: certs.length,
  intro: intro.length,
  youtube: youtube.length,
  media: mediaCount,
}, null, 2));
