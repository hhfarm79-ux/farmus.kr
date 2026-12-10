import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const dir = path.resolve("dist/_astro");
let css = "";
try {
  const files = (await readdir(dir)).filter((name) => name.endsWith(".css"));
  css = (await Promise.all(files.map((name) => readFile(path.join(dir, name), "utf8")))).join("\n");
} catch {
  css = "";
}
await writeFile(path.resolve("dist/content.css"), css);
console.log(`content.css ${css.length} bytes`);
