import { createServer } from "node:http";
import { readdir, readFile } from "node:fs/promises";
import { extname, sep } from "node:path";
import brand from "../lib/brand.json" with { type: "json" };

const port = Number(process.env.PORT || 3000);
const files = new Set((await readdir("out", { recursive: true, withFileTypes: true }))
  .filter(item => item.isFile())
  .map(item => (item.parentPath.slice(3) + sep + item.name).split(sep).join("/")));
const mime = {
  ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript",
  ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".txt": "text/plain",
  ".json": "application/json", ".png": "image/png", ".ico": "image/x-icon"
};
createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(req.url.split("?")[0]);
    const target = path === "/" ? "/index.html" : path;
    if (!files.has(target) || !["GET","HEAD"].includes(req.method)) {
      res.writeHead(404).end();
      return;
    }
    const data = await readFile("out" + target);
    res.writeHead(200, {
      "Content-Type": mime[extname(target)] || "application/octet-stream",
      "Cache-Control": "no-cache", "Content-Length": data.length,
      "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer"
    });
    res.end(req.method === "HEAD" ? undefined : data);
  } catch {
    res.writeHead(400).end();
  }
}).listen(port, "127.0.0.1", () => console.log(brand.name + " on http://127.0.0.1:" + port));
