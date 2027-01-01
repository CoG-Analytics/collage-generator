// Build the same editor, including its example project, into one portable file.
import { build } from "esbuild";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import brand from "../lib/brand.json" with { type: "json" };

const options = {
  bundle: true, write: false, minify: true, target: "es2022", legalComments: "inline",
  format: "iife", platform: "browser", jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_BASE_PATH": '""' },
  loader: { ".woff2": "dataurl" },
  outdir: "offline",
};
const result = await build({
  ...options,
  stdin: {
    resolveDir: process.cwd(), loader: "tsx",
    contents: `
      import "@fontsource-variable/dm-sans";
      import "./app/globals.css";
      import "./app/workspace.css";
      import "./app/dialogs.css";
      import "./app/responsive.css";
      import "./app/frames.css";
      import "./app/design.css";
      import { createRoot } from "react-dom/client";
      import Builder from "./components/Builder";
      createRoot(document.getElementById("app")).render(<Builder />);
    `
  }
});
const contents = ext => result.outputFiles.find(item => item.path.endsWith(ext)).text;
const photos = (await readdir("public/italy")).filter(name => name.endsWith(".jpg"));
const icon = await readFile("app/icon.svg", "base64");
const assets = {};
for (const name of [brand.mark, ...photos.map(name => "/italy/" + name)]) {
  const bytes = await readFile("public" + name);
  assets[name] = bytes.toString("base64");
}

const credits = await readFile("CREDITS.md", "utf8");
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${brand.name}</title>
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,${icon}">
<style>${contents(".css")}</style>
</head><body><div id="app"></div>
<!-- ${credits} -->
<script>
globalThis.studioFiles = {};
for (const [path, encoded] of Object.entries(${JSON.stringify(assets)})) {
  const type = path.endsWith(".svg") ? "image/svg+xml" : "image/jpeg";
  const data = Uint8Array.from(atob(encoded), letter => letter.charCodeAt(0));
  globalThis.studioFiles[path] = URL.createObjectURL(new Blob([data], {type}));
}
</script>
<script>${contents(".js").replace(/<\/script/gi,"<\\/script")}</script>
</body></html>`;
await mkdir("offline", { recursive: true });
const output = `offline/${brand.name}.html`;
await writeFile(output, html);
// Older installations may have bookmarks and browser storage tied to this file URL.
const previous = "offline/SnapStitch.html";
if (existsSync(previous)) await writeFile(previous, html);
console.log("Created " + output + " (" + (Buffer.byteLength(html)/1048576).toFixed(1) + " MB)");
