import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import { farmusApiPlugin } from "./server/dev-plugin.mjs";

export default defineConfig({
  site: "https://www.farmus.kr",
  output: "static",
  // 공지사항 목록은 소통 화면 맨 위로 옮겼습니다.
  redirects: { "/story/notices": "/community#notice" },
  integrations: [sitemap()],
  vite: {
    plugins: [tailwindcss(), farmusApiPlugin()],
    // Temporary public tunnels (trycloudflare.com and similar) send a foreign Host header.
    server: { allowedHosts: true },
    preview: { allowedHosts: true },
  },
  server: {
    host: true,
    port: 43123,
  },
});
