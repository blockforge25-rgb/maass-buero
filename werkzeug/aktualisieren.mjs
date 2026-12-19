// Holt die aktuelle App-Fassung in web/ und hängt die Mail-Brücke an.
// Aufruf: node werkzeug/aktualisieren.mjs <Ordner der App, z. B. sabine-cockpit>
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.resolve(process.argv[2] || "");
if (!fs.existsSync(path.join(src, "index.html")) || !fs.existsSync(path.join(src, "app.js"))) { console.error("Bitte den App-Ordner angeben (mit index.html und app.js)."); process.exit(1); }
const web = path.join(root, "web");
fs.rmSync(web, { recursive: true, force: true });
fs.cpSync(src, web, { recursive: true, filter: (p) => !/(^|[\\/])(\.DS_Store|_headers|locked\.json|gate\.js)$/.test(p) });
fs.copyFileSync(path.join(root, "werkzeug/zusatz/mail-web.js"), path.join(web, "mail-web.js"));

let html = fs.readFileSync(path.join(web, "index.html"), "utf8");
if (!html.includes("mail-web.js")) html = html.replace(/(\s*)<script src="app\.js"><\/script>/, '$1<script src="mail-web.js"></script>$1<script src="app.js"></script>');
if (!html.includes("mail-web.js")) throw new Error("index.html: app.js-Einbindung nicht gefunden");
fs.writeFileSync(path.join(web, "index.html"), html);

let sw = fs.readFileSync(path.join(web, "sw.js"), "utf8");
if (!sw.includes('"mail-web.js"')) sw = sw.replace('"app.js",', '"app.js", "mail-web.js",');
sw = sw.replace(/const VERSION = "([^"]+)";/, (_, v) => `const VERSION = "${v}-n";`);
if (!sw.includes('"mail-web.js"')) throw new Error("sw.js: Dateiliste nicht gefunden");
// Mail-Brücke nie aus dem Cache bedienen
if (!sw.includes("/api/")) sw = sw.replace('if (u.pathname === "/login"', 'if (u.pathname.startsWith("/api/")) return;\n  if (u.pathname === "/login"');
fs.writeFileSync(path.join(web, "sw.js"), sw);
console.log("web/ aktualisiert aus", src);
