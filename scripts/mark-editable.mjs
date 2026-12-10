// 빌드 뒤에 실행: dist/ 의 HTML에서 화면 편집(/edit)으로 고칠 수 있는 글 칸과 사진에
// data-e="열쇠" 표시를 붙입니다. 열쇠는 원래 글(또는 사진 주소)로 만들기 때문에
// 다시 빌드해도 같은 칸은 같은 열쇠를 가집니다.
//   t…  이 페이지의 글 칸        i…  이 페이지의 사진
//   gt… 모든 페이지 공통(머리말·꼬리말) 글 칸   gi… 공통 사진
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "parse5";

const DIST = "dist";
const SKIP_DIRS = new Set(["_astro", "media", "admin", "edit-kit"]);
const TEXT_TAGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6", "p", "li", "dt", "dd", "figcaption", "blockquote", "td", "th"]);
const INLINE = new Set(["strong", "b", "em", "i", "br", "span", "a", "small", "sup", "sub", "u", "mark"]);
const NEVER_INSIDE = new Set(["nav", "script", "style", "noscript", "template", "svg", "button", "form", "select", "textarea"]);

const hash = (s) => createHash("sha1").update(s).digest("hex").slice(0, 10);
const attr = (node, name) => node.attrs?.find((a) => a.name === name)?.value;

function textOf(node) {
  if (node.nodeName === "#text") return node.value;
  return (node.childNodes || []).map(textOf).join("");
}

// 글 칸 안에는 굵게·기울임·링크·줄바꿈 같은 글자 꾸밈만 있어야 고칠 수 있습니다.
function inlineOnly(node) {
  for (const child of node.childNodes || []) {
    if (child.nodeName === "#text" || child.nodeName === "#comment") continue;
    if (!INLINE.has(child.nodeName) || !inlineOnly(child)) return false;
  }
  return true;
}

function htmlFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (!(dir === DIST && SKIP_DIRS.has(name))) out.push(...htmlFiles(full));
    } else if (name.endsWith(".html") && !(dir === DIST && name === "404.html")) out.push(full);
  }
  return out;
}

function mark(html) {
  const doc = parse(html, { sourceCodeLocationInfo: true });
  const inserts = []; // [offset, text]
  const seen = new Map();
  const key = (prefix, base) => {
    const n = seen.get(prefix + base) || 0;
    seen.set(prefix + base, n + 1);
    return prefix + base + (n ? `-${n}` : "");
  };
  const add = (node, k) => {
    const loc = node.sourceCodeLocation?.startTag;
    if (!loc) return;
    inserts.push([loc.startOffset + 1 + node.tagName.length, ` data-e="${k}"`]);
  };

  const walk = (node, global, blocked) => {
    for (const child of node.childNodes || node.content?.childNodes || []) {
      const tag = child.nodeName;
      if (!child.tagName) continue;
      const g = global || /\bsite-(header|footer)\b/.test(attr(child, "class") || "");
      const b = blocked || NEVER_INSIDE.has(tag);
      if (!b && tag === "img" && attr(child, "src") && !attr(child, "data-e")) {
        add(child, key(g ? "gi" : "i", hash(attr(child, "src"))));
        continue;
      }
      if (!b && TEXT_TAGS.has(tag) && !attr(child, "data-e") && inlineOnly(child)) {
        const text = textOf(child).replace(/\s+/g, " ").trim();
        if (text) {
          add(child, key(g ? "gt" : "t", hash(`${tag}|${text}`)));
          continue;
        }
      }
      walk(child, g, b);
    }
  };
  const body = doc.childNodes.find((n) => n.nodeName === "html")?.childNodes.find((n) => n.nodeName === "body");
  if (!body) return { html, count: 0 };
  walk(body, false, false);

  inserts.sort((a, b) => b[0] - a[0]);
  let out = html;
  for (const [at, text] of inserts) out = out.slice(0, at) + text + out.slice(at);
  return { html: out, count: inserts.length };
}

let pages = 0;
let total = 0;
for (const file of htmlFiles(DIST)) {
  const { html, count } = mark(readFileSync(file, "utf8"));
  writeFileSync(file, html);
  pages += 1;
  total += count;
}
console.log(`mark-editable: ${pages} pages, ${total} editable spots`);
