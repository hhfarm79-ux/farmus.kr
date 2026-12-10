import { readFile, writeFile } from "node:fs/promises";

const organic = JSON.parse(await readFile(new URL("../src/data/organic.json", import.meta.url), "utf8"));
const company = JSON.parse(await readFile(new URL("../src/data/company.json", import.meta.url), "utf8"));
const brands = JSON.parse(await readFile(new URL("../src/data/brands.json", import.meta.url), "utf8"));

function q(value) {
  return `'${String(value ?? "").replaceAll("'", "''")}'`;
}

function bodyFrom(post) {
  const images = (post.images || []).map((image) => `![](${image.src})`).join("\n\n");
  return [post.text || post.summary || "", images].filter(Boolean).join("\n\n");
}

const rows = [];
for (const post of organic) {
  const body = bodyFrom(post);
  rows.push(
    `INSERT INTO posts (board, category, title, slug, excerpt, body, cover, published, created_at, updated_at) VALUES ('story', 'organic', ${q(post.title)}, ${q(`organic-${post.num}`)}, ${q(post.excerpt)}, ${q(body)}, ${q(post.images?.[0]?.src || "")}, 1, ${q(`2023-10-${String(post.num).padStart(2, "0")}T00:00:00.000Z`)}, ${q(`2023-10-${String(post.num).padStart(2, "0")}T00:00:00.000Z`)});`,
  );
}

const notice = company.notice;
rows.push(
  `INSERT INTO posts (board, category, title, slug, excerpt, body, cover, published, created_at, updated_at) VALUES ('notice', '공고', ${q(notice.title)}, ${q(notice.slug)}, ${q(notice.title)}, ${q(notice.text)}, '', 1, '2025-04-25T00:00:00.000Z', '2025-04-25T00:00:00.000Z');`,
);

for (const brand of brands) {
  const body = [brand.summary, ...(brand.points || []).map((point) => `- ${point}`)].join("\n\n");
  rows.push(
    `INSERT INTO posts (board, category, title, slug, excerpt, body, cover, published, created_at, updated_at) VALUES ('brand', ${q(brand.slug)}, ${q(brand.name)}, ${q(brand.slug)}, ${q(brand.summary.slice(0, 140))}, ${q(body)}, ${q(brand.images?.[0]?.src || "")}, 1, '2024-01-01T00:00:00.000Z', '2024-01-01T00:00:00.000Z');`,
  );
}

await writeFile(
  new URL("../migrations/0002_seed.sql", import.meta.url),
  `${rows.join("\n")}\n`,
);
console.log(`seed rows ${rows.length}`);
