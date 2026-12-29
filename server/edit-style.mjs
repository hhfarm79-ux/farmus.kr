// 화면 편집(/edit)의 '칸 꾸밈'(글씨체·색·크기·자간·정렬·칸 크기·위치·숨김)과 새로 넣은 칸.
// 꾸밈은 정해진 값만 받아 CSS로 바꿉니다. 아무 CSS나 저장하지 않습니다.

// 글씨체 목록. family 는 CSS 이름, google 은 구글 폰트에서 불러올 때 쓰는 이름(없으면 이미 사이트에 있음).
export const FONTS = {
  base: { label: "기본 (프리텐다드)", css: '"Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif' },
  notosans: { label: "본고딕", css: '"Noto Sans KR", sans-serif', google: "Noto+Sans+KR:wght@400;700;900" },
  notoserif: { label: "본명조", css: '"Noto Serif KR", serif', google: "Noto+Serif+KR:wght@400;700;900" },
  nanumgothic: { label: "나눔고딕", css: '"Nanum Gothic", sans-serif', google: "Nanum+Gothic:wght@400;700;800" },
  nanummyeongjo: { label: "나눔명조", css: '"Nanum Myeongjo", serif', google: "Nanum+Myeongjo:wght@400;700;800" },
  gowundodum: { label: "고운돋움", css: '"Gowun Dodum", sans-serif', google: "Gowun+Dodum" },
  gowunbatang: { label: "고운바탕", css: '"Gowun Batang", serif', google: "Gowun+Batang:wght@400;700" },
  blackhansans: { label: "검은고딕 (굵은 제목)", css: '"Black Han Sans", sans-serif', google: "Black+Han+Sans" },
  dohyeon: { label: "도현", css: '"Do Hyeon", sans-serif', google: "Do+Hyeon" },
  jua: { label: "주아", css: '"Jua", sans-serif', google: "Jua" },
  nanumpen: { label: "나눔손글씨 펜", css: '"Nanum Pen Script", cursive', google: "Nanum+Pen+Script" },
  outfit: { label: "Outfit (영문)", css: 'Outfit, "Pretendard", sans-serif' },
};

const HEX = /^#[0-9a-f]{6}$/i;
const num = (v, min, max, step = 1) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return undefined;
  return Math.round(Math.min(max, Math.max(min, n)) / step) * step;
};

// 칸 꾸밈 값 정리. 모르는 값은 버립니다. 남는 게 없으면 null.
export function cleanStyle(s) {
  if (!s || typeof s !== "object") return null;
  const o = {};
  if (typeof s.font === "string" && FONTS[s.font] && s.font !== "base") o.font = s.font;
  if (s.font === "base") o.font = "base";
  for (const k of ["color", "bg"]) if (typeof s[k] === "string" && HEX.test(s[k])) o[k] = s[k].toLowerCase();
  const size = num(s.size, 8, 200);
  if (size !== undefined && s.size !== null && s.size !== "") o.size = size;
  const ls = num(s.ls, -0.3, 1, 0.005);
  if (ls !== undefined && s.ls !== null && s.ls !== "") o.ls = Number(ls.toFixed(3));
  const lh = num(s.lh, 0.6, 4, 0.05);
  if (lh !== undefined && s.lh !== null && s.lh !== "") o.lh = Number(lh.toFixed(2));
  if (["left", "center", "right", "justify"].includes(s.align)) o.align = s.align;
  if ([300, 400, 500, 600, 700, 800, 900].includes(Number(s.weight))) o.weight = Number(s.weight);
  if (s.italic === true) o.italic = true;
  const w = num(s.w, 16, 3000);
  if (w !== undefined && s.w !== null && s.w !== "") o.w = w;
  const h = num(s.h, 8, 4000);
  if (h !== undefined && s.h !== null && s.h !== "") o.h = h;
  if (["left", "center", "right", "float-left", "float-right"].includes(s.place)) o.place = s.place;
  const x = num(s.x, -2000, 2000);
  const y = num(s.y, -2000, 2000);
  if (x || y) {
    o.x = x || 0;
    o.y = y || 0;
  }
  const pad = num(s.pad, 0, 200);
  if (pad) o.pad = pad;
  const radius = num(s.radius, 0, 400);
  if (radius) o.radius = radius;
  if (s.hide === true) o.hide = true;
  if (s.img === true) o.img = true;
  return Object.keys(o).length ? o : null;
}

// 꾸밈 → style 글. 이 함수는 편집 화면(브라우저)에도 그대로 보내 같은 결과를 냅니다.
// 그래서 바깥 변수를 쓰지 않고, 글씨체 목록은 fonts 로 받습니다.
export function cssOf(s, fonts, edit) {
  if (!s) return "";
  const out = [];
  if (s.font && fonts[s.font]) out.push(`font-family:${fonts[s.font].css}`);
  if (s.color) out.push(`color:${s.color}`);
  if (s.bg) out.push(`background-color:${s.bg}`);
  // 공개 화면: 큰 글자는 폭 540px 아래에서만 화면에 맞춰 줄어듭니다. PC 크기는 그대로입니다.
  if (s.size) out.push(`font-size:${!edit && s.size > 24 ? `clamp(24px,${(s.size / 5.4).toFixed(2)}vw,${s.size}px)` : `${s.size}px`}`);
  if (s.ls !== undefined) out.push(`letter-spacing:${s.ls}em`);
  if (s.lh) out.push(`line-height:${s.lh}`);
  if (s.align) out.push(`text-align:${s.align}`);
  if (s.weight) out.push(`font-weight:${s.weight}`);
  if (s.italic) out.push("font-style:italic");
  if (s.w) out.push(`--fe-w:${s.w}px`, `width:${s.w}px`, "max-width:100%", "box-sizing:border-box");
  if (s.img) {
    if (s.h) out.push(`height:${s.h}px`, "object-fit:cover");
    else if (s.w) out.push("height:auto");
  } else if (s.h) out.push(`min-height:${s.h}px`);
  if (s.pad) out.push(`padding:${s.pad}px`);
  if (s.radius) out.push(`border-radius:${s.radius}px`);
  if (s.place === "left") out.push("display:block", "margin-left:0", "margin-right:auto");
  if (s.place === "center") out.push("display:block", "margin-left:auto", "margin-right:auto");
  if (s.place === "right") out.push("display:block", "margin-left:auto", "margin-right:0");
  if (s.place === "float-left") out.push("float:left", "margin:0 1.2em 0.6em 0");
  if (s.place === "float-right") out.push("float:right", "margin:0 0 0.6em 1.2em");
  if (s.x || s.y) out.push(`translate:${s.x || 0}px ${s.y || 0}px`);
  if (s.hide) out.push(edit ? "opacity:0.3" : "display:none !important");
  return out.join(";");
}

// 글 안의 일부 글자에만 준 꾸밈(<span style>)도 같은 범위만 허용합니다.
export function cleanInlineStyle(text) {
  const out = [];
  for (const part of String(text).split(";")) {
    const i = part.indexOf(":");
    if (i < 0) continue;
    const name = part.slice(0, i).trim().toLowerCase();
    const v = part.slice(i + 1).trim().replace(/\s*!important$/i, "");
    if ((name === "color" || name === "background-color") && /^(#[0-9a-f]{3,8}|rgba?\([\d.,\s%]+\))$/i.test(v)) out.push(`${name}:${v}`);
    else if (name === "font-size" && /^\d{1,3}(\.\d+)?px$/.test(v) && parseFloat(v) >= 6 && parseFloat(v) <= 200) out.push(`${name}:${v}`);
    else if (name === "letter-spacing" && /^-?\d?(\.\d+)?em$/.test(v)) out.push(`${name}:${v}`);
    else if (name === "font-weight" && /^(normal|bold|[1-9]00)$/.test(v)) out.push(`${name}:${v}`);
    else if (name === "font-style" && /^(normal|italic)$/.test(v)) out.push(`${name}:${v}`);
    else if (name === "text-decoration" && /^(underline|line-through|none)$/.test(v)) out.push(`${name}:${v}`);
    else if (name === "font-family") {
      const f = Object.values(FONTS).find((x) => x.css.replace(/["']/g, "") === v.replace(/["']/g, ""));
      if (f) out.push(`font-family:${f.css.replace(/"/g, "'")}`);
    }
  }
  return out.join(";");
}

// 글 안의 일부 글자에 준 큰 글씨도 공개 화면에서는 휴대폰 폭에 맞춰 줄어들게 합니다(저장된 값은 그대로).
export function fluidText(html) {
  return String(html).replace(/(<span\b[^>]*?\bstyle=")([^"]*)"/gi, (_, head, css) => {
    const fluid = css.replace(/(^|;)\s*font-size:\s*(\d+(?:\.\d+)?)px/gi, (m, sep, n) =>
      +n > 24 ? sep + "font-size:clamp(24px," + (n / 5.4).toFixed(2) + "vw," + n + "px)" : m,
    );
    return head + fluid + '"';
  });
}

// 쓰인 글씨체만 구글 폰트에서 불러옵니다. all 이면 전부(편집 화면에서 미리 보기용).
export function fontLink(texts, all = false) {
  const fams = [];
  for (const [key, f] of Object.entries(FONTS)) {
    if (!f.google) continue;
    const name = f.css.match(/^"([^"]+)"/)?.[1];
    if (all || texts.some((t) => t.includes(name) || t.includes(`"font":"${key}"`))) fams.push(f.google);
  }
  if (!fams.length) return "";
  return `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${fams.map((g) => "family=" + g).join("&")}&display=swap">`;
}

// 공개 화면에서도 필요한 작은 규칙: 좁은 화면에서는 끌어 옮긴 위치·떠 있는 사진을 풀고,
// PC에서 정한 칸 너비가 바깥 틀을 화면보다 넓히지 않게 합니다. 화면보다 긴 낱말은 줄을 바꿉니다.
export const PUBLIC_CSS =
  "<style>@media (max-width:1000px){[data-fe-xy]{translate:none!important}" +
  '[style*="--fe-w"]{width:min(var(--fe-w),100%)!important;min-width:0}[data-e]{overflow-wrap:break-word}.duo>*{min-width:0}}' +
  "@media (max-width:640px){[data-fe-float]{float:none!important;margin:0 auto 0.8em!important;display:block}}" +
  "img[data-fe-new]{height:auto}</style>";
