// AYCoG round 6, scripts/brand.mjs (bce01b8066). Drop AY and put the
// shared center of the gear and the two tangent letter circles at (0, 0).
import { readFile, writeFile } from "node:fs/promises";

const ink = "#202020", orange = "#f47b20";
const number = value => String(+value.toFixed(4));

function gear() {
  const outer = 84, root = 66, hole = 30;
  const halfTip = 15, halfBase = 18;
  const tip = Math.sqrt(outer ** 2 - halfTip ** 2);
  const base = Math.sqrt(root ** 2 - halfBase ** 2);
  const arc = `A${root} ${root} 0 0 1 `;
  let d = "";
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const at = (x, y) => [x * cos + y * sin, x * sin - y * cos].map(number).join(" ");
    d += (i ? arc : "M") + at(-halfBase, base)
      + "L" + at(-halfTip, tip) + "L" + at(halfTip, tip) + "L" + at(halfBase, base);
  }
  d += arc + `-${halfBase} ${number(-base)}Z`;
  const bore = `A${hole} ${hole} 0 1 0 `;
  return `<path fill="${orange}" fill-rule="evenodd" d="${d}M${hole} 0${bore}-${hole} 0${bore}${hole} 0Z"/>`;
}

// Radii 200 and 140 give a 60-unit stroke. The cuts follow the 3:4:5
// triangle, with offsets of (160, 120) and (112, 84) from each center.
const barEnd = number(200 + Math.sqrt(140 ** 2 - 60 ** 2));
const letters = "M-40 -120A200 200 0 1 0 -40 120L-88 84A140 140 0 1 1 -88 -84Z"
  + "M40 -120A200 200 0 0 1 360 -120L312 -84A140 140 0 0 0 88 -84Z"
  + `M400 0A200 200 0 0 1 40 120L88 84A140 140 0 0 0 ${barEnd} 60L200 60L200 0Z`;

const svg = (box, label, shapes) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" role="img" aria-label="${label}">\n  ${shapes.join("\n  ")}\n</svg>\n`;

const files = {
  "public/mark.svg": svg("-500 -275 1000 550", "CoG", [`<path fill="${ink}" d="${letters}"/>`, gear()]),
  "app/icon.svg": svg("-84 -84 168 168", "CoG", [gear()]),
};
for (const [path, markup] of Object.entries(files)) {
  const file = new URL("../" + path, import.meta.url);
  if (process.argv.includes("--check")) {
    if ((await readFile(file, "utf8")).replaceAll("\r\n", "\n") !== markup) {
      throw new Error(`Run npm run brand to update ${path}`);
    }
  } else {
    await writeFile(file, markup);
  }
}
