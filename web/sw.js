/* Offline-Cache. Bei Änderungen VERSION erhöhen, dann holen sich alle Geräte die neue Fassung. */
const VERSION = "maass-buero-v32-n";
const FILES = ["./", "index.html", "styles.css", "app.js", "mail-web.js", "config.js", "assets/signatur.js", "manifest.webmanifest",
  "assets/icon-192.png", "assets/icon-512.png", "assets/apple-touch-icon.png", "assets/favicon-32.png",
  "assets/logos/lambert.png", "assets/logos/eichholtz.png", "assets/logos/rohleder.png", "assets/logos/mojoo.png",
  "assets/logos/collines.png", "assets/logos/qult.svg", "vendor/xlsx.full.min.js", "vendor/pdfjs/pdf.min.mjs", "vendor/pdfjs/pdf.worker.min.mjs",
  "assets/scenes/lambert.jpg", "assets/scenes/eichholtz.jpg", "assets/scenes/rohleder.jpg", "assets/scenes/mojoo.jpg", "assets/scenes/collines.jpg", "assets/scenes/qult.jpg"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  if (u.pathname.startsWith("/api/")) return;
  if (u.pathname === "/login" || u.pathname === "/logout") return; // Anmeldung immer direkt übers Netz
  // Netz zuerst (immer aktuell), offline aus dem Cache. Nur echte Inhalte speichern, nie die Anmeldeseite.
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok && !r.redirected && r.type === "basic") { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request)));
});
