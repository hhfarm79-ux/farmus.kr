/**
 * Refresh the Instagram long-lived token (~60 days) and store the new value.
 * Reads secrets from the environment. Never prints the token.
 *
 * Persistence, any that are configured:
 * - GitHub Actions secret INSTAGRAM_ACCESS_TOKEN (needs GH_PAT)
 * - Cloudflare KV key access_token (needs CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_KV_NAMESPACE_ID)
 * - Vercel env INSTAGRAM_ACCESS_TOKEN (needs VERCEL_TOKEN, VERCEL_PROJECT_ID)
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { refreshLongLivedToken } from "../server/instagram.mjs";

const current = process.env.INSTAGRAM_ACCESS_TOKEN;
if (!current) {
  console.error("INSTAGRAM_ACCESS_TOKEN is not set.");
  process.exit(1);
}

const { accessToken, expiresIn } = await refreshLongLivedToken(current);
console.log(`Instagram token refreshed. expires_in=${expiresIn ?? "unknown"}`);

let saved = 0;

if (process.env.GH_PAT && process.env.GITHUB_REPOSITORY) {
  const dir = mkdtempSync(path.join(tmpdir(), "ig-token-"));
  const file = path.join(dir, "token");
  try {
    writeFileSync(file, accessToken, { mode: 0o600 });
    const result = spawnSync(
      "gh",
      ["secret", "set", "INSTAGRAM_ACCESS_TOKEN", "--repo", process.env.GITHUB_REPOSITORY],
      {
        input: accessToken,
        encoding: "utf8",
        env: { ...process.env, GH_TOKEN: process.env.GH_PAT },
      },
    );
    if (result.status !== 0) {
      console.error("Could not update the GitHub Actions secret.");
      process.exit(1);
    }
    saved += 1;
    console.log("Updated GitHub Actions secret INSTAGRAM_ACCESS_TOKEN.");
  } finally {
    rmSync(dir, { recursive: true, force: true });
    void file;
  }
}

if (
  process.env.CLOUDFLARE_API_TOKEN &&
  process.env.CLOUDFLARE_ACCOUNT_ID &&
  process.env.CLOUDFLARE_KV_NAMESPACE_ID
) {
  const url = `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/storage/kv/namespaces/${process.env.CLOUDFLARE_KV_NAMESPACE_ID}/values/access_token`;
  const res = await fetch(url, {
    method: "PUT",
    headers: {
      authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`,
      "content-type": "text/plain",
    },
    body: accessToken,
  });
  if (!res.ok) {
    console.error("Could not write the Cloudflare KV token.");
    process.exit(1);
  }
  saved += 1;
  console.log("Updated Cloudflare KV key access_token.");
}

if (process.env.VERCEL_TOKEN && process.env.VERCEL_PROJECT_ID) {
  const headers = {
    authorization: `Bearer ${process.env.VERCEL_TOKEN}`,
    "content-type": "application/json",
  };
  const team = process.env.VERCEL_TEAM_ID ? `?teamId=${encodeURIComponent(process.env.VERCEL_TEAM_ID)}` : "";
  const projectId = process.env.VERCEL_PROJECT_ID;
  const list = await fetch(`https://api.vercel.com/v9/projects/${projectId}/env${team}`, { headers });
  if (!list.ok) {
    console.error("Could not list Vercel env vars.");
    process.exit(1);
  }
  const body = await list.json();
  const existing = (body.envs || []).find((item) => item.key === "INSTAGRAM_ACCESS_TOKEN");
  const response = existing
    ? await fetch(`https://api.vercel.com/v9/projects/${projectId}/env/${existing.id}${team}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ value: accessToken }),
      })
    : await fetch(`https://api.vercel.com/v10/projects/${projectId}/env${team}`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          key: "INSTAGRAM_ACCESS_TOKEN",
          value: accessToken,
          type: "encrypted",
          target: ["production", "preview"],
        }),
      });
  if (!response.ok) {
    console.error("Could not update the Vercel env var.");
    process.exit(1);
  }
  saved += 1;
  console.log("Updated Vercel env INSTAGRAM_ACCESS_TOKEN.");
}

if (saved === 0) {
  console.error(
    "The token was refreshed but not stored. Set GH_PAT, Cloudflare KV credentials, or Vercel credentials. The new token was not printed.",
  );
  process.exit(1);
}
