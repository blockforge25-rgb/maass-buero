// Anmeldefenster vor der ganzen Seite (App + Mail-Brücke). Kostenlos, ohne Netlify-Pro.
import { COOKIE, configured, makeCookie, checkCookie, checkLogin } from "../lib/auth.mjs";

const PUBLIC = /^\/(manifest\.webmanifest|assets\/(icon-192|icon-512|apple-touch-icon|favicon-32)\.png|favicon\.ico|robots\.txt)$/;
const safeNext = (n) => (typeof n === "string" && n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") && !/^\/(login|logout)\b/.test(n) ? n : "/");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function page(next, error, status = 200) {
  const html = `<!doctype html><html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow"><meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Maaß Büro"><meta name="theme-color" content="#F7F4EF">
<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<title>Anmelden · Maaß Büro</title>
<style>
:root{color-scheme:light dark}*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#F7F4EF;color:#2A2A2A;font:16px/1.5 Helvetica,Arial,sans-serif;padding:24px}
.box{width:100%;max-width:380px;background:#fff;border:1px solid #e4ddd2;padding:36px 32px}
h1{font:400 34px/1.1 "Cormorant Garamond",Georgia,serif;margin:0 0 4px}
.sub{color:#8A6A3D;letter-spacing:.18em;text-transform:uppercase;font-size:11px;margin:0 0 28px}
label{display:block;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#6b6259;margin:0 0 6px}
input{width:100%;font:inherit;padding:12px;border:1px solid #d8cfc2;border-radius:0;background:#fff;color:inherit;margin:0 0 18px}
input:focus{outline:2px solid #A9834E;outline-offset:0;border-color:#A9834E}
button{width:100%;font:inherit;padding:13px;border:0;border-radius:0;background:#2A2A2A;color:#F7F4EF;letter-spacing:.08em;text-transform:uppercase;font-size:13px;cursor:pointer}
.err{background:#f6e7e2;color:#7a2e1c;padding:10px 12px;margin:0 0 18px;font-size:14px}
@media (prefers-color-scheme:dark){body{background:#161412;color:#eee6da}.box{background:#1f1c19;border-color:#3a342d}input{background:#161412;border-color:#3a342d}button{background:#A9834E;color:#161412}.err{background:#3b211a;color:#f3c4b5}}
</style></head><body><form class="box" method="post" action="/login">
<h1>Maaß Büro</h1><p class="sub">Sabine Maaß Handelsagentur</p>
${error ? `<p class="err">${esc(error)}</p>` : ""}
<input type="hidden" name="next" value="${esc(next)}">
<label for="u">Benutzer</label><input id="u" name="benutzer" autocomplete="username" autocapitalize="none" autocorrect="off" required>
<label for="p">Passwort</label><input id="p" name="passwort" type="password" autocomplete="current-password" required>
<button type="submit">Anmelden</button></form>
<script>(function(){var n=document.querySelector("[name=next]");if(location.hash&&n.value.indexOf("#")<0)n.value+=location.hash;})();</script></body></html>`;
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY", "x-robots-tag": "noindex, nofollow" } });
}

export default async (req) => {
  const url = new URL(req.url), p = url.pathname;
  if (PUBLIC.test(p)) return;
  if (!configured()) return new Response("Die Anmeldung ist noch nicht eingerichtet: Bei Netlify unter Environment variables MAASS_BENUTZER, MAASS_PASSWORT (mind. 10 Zeichen) und MAASS_GEHEIMNIS (mind. 16 Zeichen) eintragen und neu veröffentlichen.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
  if (p === "/logout") {
    return new Response(null, { status: 303, headers: { location: "/login", "cache-control": "no-store", "set-cookie": `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax` } });
  }
  if (p === "/login") {
    if (req.method === "POST") {
      let f; try { f = await req.formData(); } catch (_) { f = new FormData(); }
      const next = safeNext(f.get("next"));
      if (!(await checkLogin(f.get("benutzer"), f.get("passwort")))) { await sleep(900); return page(next, "Benutzer oder Passwort stimmt nicht.", 401); }
      const c = await makeCookie();
      return new Response(null, { status: 303, headers: { location: next, "cache-control": "no-store", "set-cookie": `${COOKIE}=${c.value}; Path=/; Max-Age=${c.maxAge}; HttpOnly; Secure; SameSite=Lax` } });
    }
    if (await checkCookie(req.headers.get("cookie"))) return new Response(null, { status: 303, headers: { location: safeNext(url.searchParams.get("next")) } });
    return page(safeNext(url.searchParams.get("next")));
  }
  if (await checkCookie(req.headers.get("cookie"))) return; // angemeldet → normale Seite / Mail-Brücke
  const nav = req.method === "GET" && (req.headers.get("sec-fetch-mode") === "navigate" || (req.headers.get("accept") || "").includes("text/html"));
  if (nav) return new Response(null, { status: 302, headers: { location: "/login?next=" + encodeURIComponent(p + url.search), "cache-control": "no-store" } });
  return new Response(JSON.stringify({ error: "Bitte neu anmelden" }), { status: 401, headers: { "content-type": "application/json", "cache-control": "no-store" } });
};
export const config = { path: "/*" };
