// Hängt an jede JS-Datei und das Stylesheet einen Inhalts-Hash an (Import-Map in index.html),
// damit Handys nach einer Änderung nicht minutenlang die alte Version aus dem Cache zeigen.
// Vor jedem Commit ausführen: node scripts/cache-bust.mjs
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, readdirSync } from "node:fs";

const h = (f) => createHash("sha1").update(readFileSync(f)).digest("hex").slice(0, 8);
const files = [];
const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = `${d}/${e.name}`; e.isDirectory() ? walk(p) : p.endsWith(".js") && files.push(p); } };
walk("js");
const imports = Object.fromEntries(files.sort().map((f) => [`./${f}`, `./${f}?v=${h(f)}`]));
const all = h("index.html") && createHash("sha1").update(files.map(h).join("")).digest("hex").slice(0, 8);
let html = readFileSync("index.html", "utf8");
const map = `<!--importmap-->\n  <script type="importmap">${JSON.stringify({ imports }, null, 1).replace(/\n\s*/g, "")}</script>\n  <!--/importmap-->`;
html = /<!--importmap-->[\s\S]*?<!--\/importmap-->/.test(html) ? html.replace(/<!--importmap-->[\s\S]*?<!--\/importmap-->/, map) : html.replace("</head>", `  ${map}\n</head>`);
html = html.replace(/href="css\/style\.css[^"]*"/, `href="css/style.css?v=${h("css/style.css")}"`).replace(/src="js\/app\.js[^"]*"/, `src="js/app.js?v=${all}"`);
writeFileSync("index.html", html);
console.log("Hashes gesetzt für", files.length, "Dateien");
