// Gemeinsame Anmelde-Prüfung für Edge-Funktion (Deno) und Mail-Funktion (Node). Nur Web-Crypto.
const env = (k) => {
  try { const v = globalThis.Netlify && globalThis.Netlify.env && globalThis.Netlify.env.get(k); if (v) return v; } catch (_) {}
  try { return (globalThis.process && globalThis.process.env[k]) || ""; } catch (_) { return ""; }
};
export const COOKIE = "maass_auth";
const te = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

export function settings() {
  return { user: env("MAASS_BENUTZER").trim().toLowerCase(), pass: env("MAASS_PASSWORT"), secret: env("MAASS_GEHEIMNIS") };
}
export function configured() {
  const s = settings();
  return !!s.user && s.pass.length >= 10 && s.secret.length >= 16;
}
// Schlüssel hängt an Geheimnis + Benutzer + Passwort: Passwort ändern = alle Geräte abgemeldet
async function key() {
  const s = settings();
  const raw = await crypto.subtle.digest("SHA-256", te.encode("maass-login|" + s.secret + "|" + s.user + "|" + s.pass));
  return crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
export async function makeCookie(days = 365) {
  const exp = Date.now() + days * 864e5;
  const sig = await crypto.subtle.sign("HMAC", await key(), te.encode("v1." + exp));
  return { value: exp + "." + b64u(sig), maxAge: days * 86400 };
}
export function readCookie(header) {
  for (const part of String(header || "").split(/;\s*/)) { const i = part.indexOf("="); if (i > 0 && part.slice(0, i) === COOKIE) return part.slice(i + 1); }
  return "";
}
export async function checkCookie(header) {
  if (!configured()) return false;
  const v = readCookie(header); const m = /^(\d{10,16})\.([A-Za-z0-9_-]{20,})$/.exec(v);
  if (!m || +m[1] < Date.now()) return false;
  try { return await crypto.subtle.verify("HMAC", await key(), fromB64u(m[2]), te.encode("v1." + m[1])); } catch (_) { return false; }
}
// Vergleich ohne Zeit-Unterschiede (beide Seiten erst signieren, dann per verify vergleichen)
export async function checkLogin(user, pass) {
  if (!configured()) return false;
  const s = settings(), k = await key();
  const want = await crypto.subtle.sign("HMAC", k, te.encode(s.user + "\u0000" + s.pass));
  return crypto.subtle.verify("HMAC", k, want, te.encode(String(user || "").trim().toLowerCase() + "\u0000" + String(pass || "")));
}
