// 노트북에서 바로 미리보기·올리기·되돌리기 (GitHub를 거치지 않고 Cloudflare에 직접 올립니다).
//   node scripts/laptop.mjs preview | check | backup | copy | publish | rollback
// check 는 publish 와 똑같이 점검하지만 운영 사이트에는 올리지 않습니다.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://www.farmus.kr";
const WRANGLER = "node_modules/wrangler/bin/wrangler.js";
const SKIP_BACKUP = new Set(["node_modules", ".git", "dist", ".astro", ".wrangler"]);
process.chdir(ROOT);

const say = (text) => console.log(`\n■ ${text}`);
const fail = (text) => {
  console.error(`\n✖ ${text}\n  운영 사이트는 바뀌지 않았습니다.`);
  process.exit(1);
};
const run = (cmd, args, options = {}) => spawnSync(cmd, args, { stdio: "inherit", encoding: "utf8", ...options });
const read = (cmd, args) => run(cmd, args, { stdio: ["ignore", "pipe", "pipe"], timeout: 60000 });

async function yes(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`\n${question} (예 / 아니요): `);
  rl.close();
  return ["예", "네", "y", "yes"].includes(answer.trim().toLowerCase());
}

// GitHub 쪽에 이 폴더에 없는 수정이 있으면 멈춥니다. 그대로 올리면 그 수정이 사이트에서 사라집니다.
function checkGitHub() {
  if (!existsSync(".git")) return;
  if (read("git", ["fetch", "--quiet", "origin", "main"]).status !== 0) {
    console.log("  GitHub를 확인하지 못해 건너뜁니다.");
    return;
  }
  const behind = Number(read("git", ["rev-list", "--count", "HEAD..origin/main"]).stdout);
  if (behind > 0) fail(`GitHub에 이 폴더에 없는 수정이 ${behind}건 있습니다. Claude에게 "GitHub 최신 내용을 합쳐 줘"라고 먼저 말해 주세요.`);
}

// /edit 으로 고친 칸이 새 화면에도 남아 있는지 봅니다. 원래 글을 코드에서 바꾸면 그 칸의 수정은 붙지 않습니다.
function lostEdits() {
  const res = read(process.execPath, [WRANGLER, "d1", "execute", "farmus", "--remote", "--json", "--command", "SELECT path, key, value FROM page_edits"]);
  let rows;
  try {
    rows = JSON.parse(res.stdout)[0].results;
    if (!Array.isArray(rows)) throw new Error();
  } catch {
    fail("/edit 으로 고친 내용을 확인하지 못했습니다. 인터넷 연결이나 Cloudflare 로그인을 확인해 주세요.");
  }
  const pages = new Map();
  const htmlOf = (path) => {
    if (!pages.has(path)) {
      const file = join("dist", path, "index.html");
      pages.set(path, existsSync(file) ? readFileSync(file, "utf8") : "");
    }
    return pages.get(path);
  };
  const added = new Set(rows.filter((r) => /^n/.test(r.key)).map((r) => r.key));
  const lost = rows.filter((row) => {
    let key = row.key.replace(/^s:/, "");
    if (/^n/.test(key)) {
      try {
        key = JSON.parse(row.value).after;
      } catch {
        return true;
      }
      if (added.has(key)) return false; // 새 칸끼리 이어 붙은 경우: 맨 앞 칸에서 확인합니다.
    }
    return !htmlOf(row.path === "*" ? "/" : row.path).includes(`data-e="${key}"`);
  });
  return { total: rows.length, lost };
}

function backup() {
  const t = new Date();
  const p = (n) => String(n).padStart(2, "0");
  const stamp = `${t.getFullYear()}${p(t.getMonth() + 1)}${p(t.getDate())}-${p(t.getHours())}${p(t.getMinutes())}${p(t.getSeconds())}`;
  const to = join(dirname(ROOT), "farmus-site-backup", stamp);
  for (const name of readdirSync(ROOT)) {
    if (!SKIP_BACKUP.has(name)) cpSync(join(ROOT, name), join(to, name), { recursive: true });
  }
  return to;
}

// 올린 파일의 사본을 GitHub main 에 보관합니다. Cloudflare 자동 배포를 끊은 뒤에만 켭니다: git config farmus.copy true
function saveCopy() {
  if (read("git", ["config", "--get", "farmus.copy"]).stdout?.trim() !== "true") return;
  say("GitHub에 보관용 사본 저장");
  const branch = read("git", ["branch", "--show-current"]).stdout.trim();
  let ok = branch === "main" && run("git", ["add", "-A"]).status === 0;
  if (ok && run("git", ["diff", "--cached", "--quiet"]).status !== 0) {
    ok = run("git", ["commit", "--quiet", "-m", `노트북에서 올린 사본 ${new Date().toLocaleString("ko-KR")}`]).status === 0;
  }
  ok = ok && run("git", ["push", "--quiet", "origin", "main"]).status === 0;
  console.log(ok ? "  저장했습니다." : "  ! 사본을 저장하지 못했습니다. 사이트에는 정상으로 올라갔고, 다음에 올릴 때 함께 저장합니다.");
}

async function checkLive() {
  for (const path of ["/", "/about/", "/management/", "/airom/", "/community/", "/api/youtube"]) {
    const res = await fetch(SITE + path, { signal: AbortSignal.timeout(20000) }).catch(() => null);
    console.log(`  ${res?.status === 200 ? "정상" : "확인 필요"}  ${path}`);
  }
}

async function prepare() {
  say("1/4 GitHub에 빠진 수정이 있는지 확인");
  checkGitHub();
  say("2/4 테스트");
  if (run(process.execPath, ["--test", "--test-reporter=dot", ...readdirSync("tests").filter((f) => f.endsWith(".test.mjs")).map((f) => `tests/${f}`)]).status !== 0) fail("테스트에서 문제가 나왔습니다.");
  say("3/4 사이트 만들기");
  const steps = [["scripts/fetch-youtube.mjs"], [astroBin(), "build", "--silent"], ["scripts/copy-content-css.mjs"], ["scripts/mark-editable.mjs"]];
  for (const args of steps) if (run(process.execPath, args).status !== 0) fail(`사이트를 만들지 못했습니다 (${basename(args[0])}).`);
  say("4/4 /edit 으로 고친 내용이 남는지 확인");
  const { total, lost } = lostEdits();
  console.log(`  고친 내용 ${total}건 중 ${total - lost.length}건이 그대로 붙습니다.`);
  for (const [path, n] of Object.entries(Object.groupBy(lost, (r) => r.path)).map(([k, v]) => [k, v.length])) console.log(`  ! ${path}: ${n}건은 화면에 더 이상 나오지 않습니다.`);
  return lost.length;
}

function astroBin() {
  const pkg = JSON.parse(readFileSync("node_modules/astro/package.json", "utf8"));
  return join("node_modules/astro", typeof pkg.bin === "string" ? pkg.bin : pkg.bin.astro);
}

const command = process.argv[2];
if (!existsSync("node_modules")) fail("처음 한 번은 이 폴더에서 npm install 을 실행해야 합니다.");

if (command === "preview") {
  say("미리보기: http://127.0.0.1:43123 (파일을 고치면 화면이 바로 바뀝니다. 끝내려면 이 창을 닫으세요)");
  process.exit(run(process.execPath, [astroBin(), "dev", "--host", "127.0.0.1", "--port", "43123", "--open"]).status ?? 1);
} else if (command === "check") {
  await prepare();
  say("점검이 끝났습니다. 운영 사이트에는 올리지 않았습니다.");
} else if (command === "publish") {
  const lost = await prepare();
  if (lost && !(await yes(`/edit 으로 고친 ${lost}건이 사라져 보입니다. 그래도 계속할까요?`))) fail("올리기를 멈췄습니다.");
  if (!(await yes(`${SITE} 에 지금 올릴까요?`))) fail("올리기를 멈췄습니다.");
  say(`백업: ${backup()}`);
  if (run(process.execPath, [WRANGLER, "deploy"]).status !== 0) {
    console.error("\n✖ 올리는 중에 문제가 생겼습니다. 사이트가 정상인지 확인해 주세요.");
    process.exit(1);
  }
  say("올렸습니다. 사이트 확인:");
  await checkLive();
  saveCopy();
} else if (command === "backup") {
  say(`백업: ${backup()}`);
} else if (command === "copy") {
  saveCopy();
} else if (command === "rollback") {
  say("운영 사이트를 바로 전에 올린 상태로 되돌립니다. (이 폴더의 파일과 게시판 글은 바뀌지 않습니다)");
  if (!(await yes("되돌릴까요?"))) fail("되돌리기를 멈췄습니다.");
  if (run(process.execPath, [WRANGLER, "rollback"]).status !== 0) {
    console.error("\n✖ 되돌리지 못했습니다.");
    process.exit(1);
  }
  await checkLive();
} else {
  console.log("사용법: node scripts/laptop.mjs preview | check | backup | copy | publish | rollback");
  process.exit(1);
}
