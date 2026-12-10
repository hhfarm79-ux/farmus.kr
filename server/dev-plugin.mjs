import { handleInstagram } from "./instagram.mjs";

export function farmusApiPlugin() {
  return {
    name: "farmus-instagram-dev",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url?.split("?")[0] ?? "";
        if (url !== "/api/instagram") return next();
        try {
          const request = new Request(`http://127.0.0.1${req.url}`, { method: req.method });
          const response = await handleInstagram(request, process.env);
          res.statusCode = response.status;
          response.headers.forEach((value, key) => res.setHeader(key, value));
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (error) {
          console.error(error);
          res.statusCode = 500;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ ok: false, configured: false, items: [] }));
        }
      });
    },
  };
}
