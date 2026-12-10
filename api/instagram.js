import { handleInstagram } from "../server/instagram.mjs";

export default async function handler(req, res) {
  const request = new Request("https://www.farmus.kr/api/instagram", { method: req.method || "GET" });
  const response = await handleInstagram(request, process.env);
  res.status(response.status).setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", response.headers.get("cache-control") || "no-store");
  res.send(await response.text());
}
