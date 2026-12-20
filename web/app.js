/* Sabine Maaß · Büro – Firmen-Oberfläche (PWA)
   Läuft gleich auf iPad, iPhone und Surface. Einstellungen liegen im Gerät (localStorage)
   und können als Datei exportiert/importiert werden. */
(() => {
  "use strict";

  /* ---------- Helpers ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const STORE_KEY = "maass-cockpit-settings-v1";

  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else if (k.startsWith("on") && typeof v === "function") e.addEventListener(k.slice(2), v);
      else if (k === "href") e.setAttribute("href", safeUrl(v) || "#");
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
    return e;
  }
  function safeUrl(u) {
    if (!u) return "";
    u = String(u).trim();
    if (u.startsWith("#") || /^(assets|vendor)\//.test(u) || u.startsWith("blob:")) return u;
    try {
      const p = new URL(u);
      if (["https:", "mailto:", "tel:", "ms-outlook:", "calshow:", "message:", "shortcuts:"].includes(p.protocol)) return u;
    } catch (_) {}
    return "";
  }
  function normUrl(u) {
    u = (u || "").trim();
    if (!u) return "";
    if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = "https://" + u;
    return safeUrl(u);
  }
  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.add("on");
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("on"), 2600);
  }
  function openUrl(u) {
    u = safeUrl(u); if (!u) return toast("Kein Link hinterlegt – bitte unter Einstellungen eintragen.");
    if ((window.bueroApp || mailApp() === "builtin") && /^mailto:/i.test(u)) return composeFromMailto(u);
    if (isIOS && mailApp() === "webmail" && /^mailto:/i.test(u)) return webCompose(u);   // Windows-App: eigenes „Neue E-Mail“
    if (window.bueroApp && /^tel:/i.test(u)) return copyTel(u);
    if (/^(ms-outlook|mailto|tel|calshow|message):/.test(u)) { if (window.bueroApp) window.bueroApp.openExternal(u); else location.href = u; }
    else if (/^https?:/.test(u) && window.bueroApp) Browser.open(u);           // Windows-App: eigener Tab
    else if (/^https?:/.test(u) && (isIOS || isStandalone)) Browser.open(u);    // iPad/iPhone-App: eigener Browser in der App
    else window.open(u, "_blank", "noopener");
  }
  function composeFromMailto(u) {
    let to = "", q = new URLSearchParams();
    try { const i = u.indexOf("?"); to = decodeURIComponent(u.slice(7, i < 0 ? undefined : i)); q = new URLSearchParams(i < 0 ? "" : u.slice(i + 1)); } catch (_) {}
    const get = (k) => { for (const [kk, v] of q) if (kk.toLowerCase() === k) return v; return ""; };
    MailUI.compose({ to: [to, get("to")].filter(Boolean).join(", "), cc: get("cc"), subject: get("subject"), text: get("body") });
  }
  function copyTel(u) {
    const n = decodeURIComponent(u.replace(/^tel:/i, ""));
    (navigator.clipboard ? navigator.clipboard.writeText(n) : Promise.reject()).then(() => toast("Telefonnummer kopiert: " + n), () => toast("Telefon: " + n));
  }
  const fmtSize = (n) => n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(0) + " KB" : (n / 1048576).toFixed(1) + " MB";
  const fmtDate = (t) => t ? new Date(t).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "";

  /* ---------- Device ---------- */
  const ua = navigator.userAgent;
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isWindows = /Windows/.test(ua);
  const isElectron = /Electron\//.test(ua);
  const isStandalone = isElectron || matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const canPickFolder = "showDirectoryPicker" in window;
  const deviceName = isIOS ? (/iPhone/.test(ua) ? "iPhone" : "iPad") : isElectron ? "Surface (Windows-App)" : isWindows ? "Surface / Windows" : "Computer";

  /* ---------- Settings ---------- */
  const clone = (o) => JSON.parse(JSON.stringify(o));
  function loadSettings() {
    const def = clone(window.COCKPIT_DEFAULTS);
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null"); } catch (_) {}
    if (!saved) return def;
    const s = Object.assign({}, def, saved);
    s.dataFolder = Object.assign({}, def.dataFolder, saved.dataFolder);
    s.outlook = Object.assign({}, def.outlook, saved.outlook);
    if (!s.outlook.tonlineUrl) s.outlook.tonlineUrl = def.outlook.tonlineUrl;
    s.app4sales = Object.assign({}, def.app4sales, saved.app4sales);
    s.app4sales.appStoreUrl = def.app4sales.appStoreUrl; // immer App4Sales Legacy
    s.calendar = Object.assign({}, def.calendar, saved.calendar);
    s.version = def.version;
    // Marken zusammenführen: neue Standard-Marken kommen automatisch dazu
    const byId = new Map((saved.brands || []).map((b) => [b.id, b]));
    s.brands = def.brands.map((b) => Object.assign({}, b, byId.get(b.id) || {}));
    for (const b of saved.brands || []) if (!def.brands.find((d) => d.id === b.id)) s.brands.push(b);
    s.mailTemplates = def.mailTemplates;
    s.englishBrands = def.englishBrands;
    return s;
  }
  let S = loadSettings();
  const save = () => { localStorage.setItem(STORE_KEY, JSON.stringify(S)); };

  /* ---------- Dark Mode ---------- */
  const darkMQ = matchMedia("(prefers-color-scheme: dark)");
  const themeLabel = { auto: "Design: automatisch", light: "Design: hell", dark: "Design: dunkel" };
  function applyTheme() {
    const t = S.theme === "auto" || !S.theme ? (darkMQ.matches ? "dark" : "light") : S.theme;
    document.documentElement.dataset.theme = t;
    const b = $("#themeToggle"); if (b) b.textContent = themeLabel[S.theme || "auto"];
    if (window.bueroApp && window.bueroApp.setTheme) window.bueroApp.setTheme(t);
  }
  darkMQ.addEventListener("change", applyTheme);
  $("#themeToggle").addEventListener("click", () => {
    S.theme = { auto: "light", light: "dark", dark: "auto" }[S.theme || "auto"]; save(); applyTheme();
  });

  /* ---------- Eigene Markenbilder (im Gerät gespeichert) ---------- */
  const brandImg = {};
  async function loadBrandImages() { for (const b of S.brands) { const d = await idb.get("img:" + b.id).catch(() => null); if (d) brandImg[b.id] = d; } }
  function pickBrandImage(b) {
    const i = h("input", { type: "file", accept: "image/*" });
    i.addEventListener("change", async () => {
      const f = i.files[0]; if (!f) return;
      try {
        const bmp = await createImageBitmap(f);
        const sc = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
        const c = document.createElement("canvas"); c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
        c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
        const data = c.toDataURL("image/jpeg", 0.82);
        await idb.set("img:" + b.id, data); brandImg[b.id] = data; toast("Bild gespeichert"); route();
      } catch (_) { toast("Bild konnte nicht gelesen werden."); }
    });
    i.click();
  }

  /* ---------- Outlook / App4Sales links ---------- */
  function outlookMode() {
    const m = S.outlook.mode === "auto" ? "web" : S.outlook.mode;   // überall Outlook im Web (iPad: in der App-Ansicht)
    return m === "desktop" && !(window.bueroApp && window.bueroApp.openOutlook) ? "web" : m;
  }
  /* Allgemeine Mail: iPad/iPhone = Apple Mail, Windows-App = eigener Posteingang, sonst T-Online im Web */
  const mailApi = () => (window.bueroApp && window.bueroApp.mail) || window.webMail || null;
  function mailApp() {
    const m = S.outlook.mailApp || "auto";
    if (m !== "auto") return m === "builtin" && !(mailApi()) ? "web" : m;
    // iPad/iPhone: Apple Mail (dort laufen iCloud + T-Online zusammen) · Surface: gemeinsamer Posteingang in der App
    if (mailApi()) return "builtin";   // Windows-App oder Netlify-Mail-Brücke: gemeinsamer Posteingang in der App
    return isIOS ? "webmail" : "apple";
  }
  const ICLOUD_MAIL = "https://www.icloud.com/mail/";
  // iPad/iPhone ohne Apple Mail: Text kopieren und Webmail in der App-Ansicht öffnen (Webmail kann keine vorbereiteten Mails annehmen)
  function webCompose(u, where) {
    let to = "", q = new URLSearchParams();
    try { const i = u.indexOf("?"); to = decodeURIComponent(u.slice(7, i < 0 ? undefined : i)); q = new URLSearchParams(i < 0 ? "" : u.slice(i + 1)); } catch (_) {}
    const subj = q.get("subject") || "", body = q.get("body") || "";
    const txt = [to && "An: " + to, subj && "Betreff: " + subj, body].filter(Boolean).join("\n\n");
    const go = () => openUrl(where === "icloud" ? ICLOUD_MAIL : S.outlook.tonlineUrl);
    if (!txt) return go();
    (navigator.clipboard ? navigator.clipboard.writeText(body || txt) : Promise.reject()).then(
      () => { toast((to ? "An " + to + " · " : "") + "Text kopiert – im Postfach „Neue E-Mail“ und einfügen"); setTimeout(go, 900); },
      () => go());
  }
  function openMailApp() {
    const m = mailApp();
    if (m === "apple") {
      if (isIOS) return openUrl("message://");
      if (window.bueroApp) return Browser.open("https://www.icloud.com/mail/", { label: "iCloud Mail", key: "icloud-mail" });
      return openUrl("https://www.icloud.com/mail/");
    }
    if (m === "builtin") return (location.hash = "mail");
    if (m === "webmail") return openUrl(ICLOUD_MAIL);
    openUrl(S.outlook.tonlineUrl);
  }

  /* Eichholtz = Outlook im Web (Partner-Postfach), Microsoft bleibt Deutsch, eigener Tab */
  function openEichholtz() {
    const mode = outlookMode();
    if (mode === "app") return openUrl("ms-outlook://emails");
    let u = S.outlook.webUrl || "https://outlook.office.com/mail/";
    if (window.bueroApp) { if (location.hash !== "#eichholtz") location.hash = "eichholtz"; else EichView.show(); return; }
    openUrl(u);
  }
  async function actOutlook(what) {
    if (outlookMode() === "desktop") {
      const ok = await window.bueroApp.openOutlook(what);
      if (ok) return toast("Outlook wird geöffnet …");
      toast("Outlook-Programm nicht gefunden – öffne Outlook im Web.");
      return openUrl(what === "calendar" ? S.outlook.calendarUrl : S.outlook.webUrl);
    }
    openUrl(what === "calendar" ? outlookCalendar() : outlookInbox());
  }
  function outlookInbox() { return outlookMode() === "app" ? "ms-outlook://emails" : S.outlook.webUrl; }
  function outlookCalendar() { return outlookMode() === "app" ? "ms-outlook://events" : S.outlook.calendarUrl; }
  function openCalendar() { if (S.calendar.mode === "outlook") return actOutlook("calendar"); if (Cal.davApi()) { Cal.toggle(false); if (location.hash !== "#kalender") location.hash = "kalender"; else route(); return; } openUrl(calendarUrl()); }
  function calendarUrl() {
    if (S.calendar.mode === "outlook") return outlookCalendar();
    return S.calendar.icloudUrl;   // Apple-Kalender-App bzw. iCloud-Kalender am Surface
  }
  const calendarSub = () => S.calendar.mode === "outlook" ? "Outlook-Kalender" : "iCloud-Kalender";
  function composeUrl(to, subject, body) {
    const q = (o) => Object.entries(o).filter(([, v]) => v).map(([k, v]) => k + "=" + encodeURIComponent(v)).join("&");
    const mode = outlookMode();
    if (mailApi() && mailApp() === "builtin") return "mailto:" + encodeURIComponent(to || "").replace(/%40/g, "@") + "?" + q({ subject, body }); // Windows-App: eigenes Fenster
    if (isIOS && (mailApp() === "apple" || mailApp() === "webmail")) return "mailto:" + encodeURIComponent(to || "").replace(/%40/g, "@") + "?" + q({ subject, body });
    if (mode === "app") return "ms-outlook://compose?" + q({ to, subject, body });
    if (mode === "desktop") return "mailto:" + encodeURIComponent(to || "").replace(/%40/g, "@") + "?" + q({ subject, body });
    if (mode === "web") {
      const base = (S.outlook.webUrl || "").replace(/\/mail\/?.*$/, "");
      if (/outlook\.(office|live)\.com/.test(base)) return base + "/mail/deeplink/compose?" + q({ to, subject, body });
    }
    return "mailto:" + encodeURIComponent(to || "").replace(/%40/g, "@") + "?" + q({ subject, body });
  }
  async function openApp4Sales() {
    const a = S.app4sales;
    if (isElectron && window.bueroApp.openApp4Sales) {
      if (await window.bueroApp.openApp4Sales().catch(() => false)) return;
      if (a.webUrl) return openUrl(a.webUrl);
      return toast("App4Sales ist auf diesem Surface nicht installiert – App4Sales Legacy gibt es nur für iPad und iPhone.");
    }
    if (isIOS) {
      const custom = String(a.appUrl || "").trim();
      if (custom && /^[a-z][a-z0-9+.-]*:/i.test(custom) && !/^(javascript|data|vbscript|file):/i.test(custom)) { location.href = custom; return; }
      location.href = "shortcuts://run-shortcut?name=" + encodeURIComponent(a.shortcut || "App4Sales"); return;
    }
    openUrl(a.webUrl || a.appStoreUrl);
  }
  function app4salesUrl() { return isIOS ? S.app4sales.appStoreUrl : (S.app4sales.webUrl || S.app4sales.appStoreUrl); } // überall App4Sales Legacy

  /* ---------- Eingebauter Browser (nur Windows-App) ---------- */
  const Browser = {
    tabs: [], active: null, seq: 0,
    el: (id) => document.getElementById(id),
    open(url, opt) {
      opt = opt || {};
      if (!window.bueroApp) return this.openFrame(url, opt);
      if (opt.key) { const ex = this.tabs.find((t) => t.key === opt.key); if (ex) { this.select(ex.id); if (location.hash !== "#browser") location.hash = "browser"; else this.show(); return; } }
      const id = ++this.seq;
      const wv = document.createElement("webview");
      wv.setAttribute("partition", opt.partition === "persist:eichholtz" ? "persist:eichholtz" : "persist:web");
      wv.setAttribute("allowpopups", "");
      wv.setAttribute("src", url);
      const tab = { id, wv, key: opt.key, label: opt.label, title: opt.label || url.replace(/^https?:\/\/(www\.)?/, "").split("/")[0], url };
      wv.addEventListener("page-title-updated", (e) => { tab.title = tab.label || e.title; this.renderTabs(); });
      wv.addEventListener("did-navigate", (e) => { tab.url = e.url; this.sync(); });
      wv.addEventListener("did-navigate-in-page", (e) => { if (e.isMainFrame) { tab.url = e.url; this.sync(); } });
      wv.addEventListener("did-start-loading", () => { tab.loading = true; this.sync(); });
      wv.addEventListener("did-stop-loading", () => { tab.loading = false; this.sync(); });
      this.el("brViews").append(wv);
      this.tabs.push(tab);
      this.select(id);
      if (location.hash !== "#browser") location.hash = "browser"; else this.show();
    },
    // iPad/iPhone/Browser: Seiten in der App als eingebettete Ansicht (iframe). Seiten, die das verbieten
    // (Microsoft, Apple/iCloud, T-Online, Google …), öffnen in der App-eigenen Vollansicht von iOS.
    NOFRAME: /(^|\.)(office\.com|office365\.com|live\.com|outlook\.com|microsoft\.com|microsoftonline\.com|icloud\.com|apple\.com|t-online\.de|google\.com|netlify\.app)$/i,
    direct(url) { if (isIOS || isStandalone) location.href = url; else window.open(url, "_blank", "noopener"); },
    openFrame(url, opt) {
      let host = ""; try { host = new URL(url).hostname; } catch (_) { return; }
      if (this.NOFRAME.test(host)) return this.direct(url);
      const key = opt.key || host;
      const ex = this.tabs.find((t) => t.key === key);
      if (ex) { if (ex.url !== url) { ex.wv.src = url; ex.url = url; } this.select(ex.id); if (location.hash !== "#browser") location.hash = "browser"; else this.show(); return; }
      const id = ++this.seq;
      const wv = document.createElement("iframe");
      wv.setAttribute("allow", "clipboard-write; fullscreen; geolocation");
      wv.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
      wv.title = opt.label || host; wv.src = url;
      const tab = { id, wv, key, frame: true, label: opt.label, title: opt.label || host.replace(/^www\./, ""), url, loading: true };
      wv.addEventListener("load", () => { tab.loading = false; this.sync(); });
      this.el("brViews").append(wv);
      this.tabs.push(tab);
      this.select(id);
      if (location.hash !== "#browser") location.hash = "browser"; else this.show();
    },
    select(id) {
      this.active = id;
      if (!this.el("browser").hidden) setTimeout(() => this.show(), 0);
      for (const t of this.tabs) t.wv.classList.toggle("off", t.id !== id);
      this.renderTabs(); this.sync();
    },
    close(id) {
      const i = this.tabs.findIndex((t) => t.id === id); if (i < 0) return;
      this.tabs[i].wv.remove(); this.tabs.splice(i, 1);
      if (!this.tabs.length) { this.active = null; this.renderTabs(); location.hash = "start"; return; }
      if (this.active === id) this.select(this.tabs[Math.max(0, i - 1)].id); else this.renderTabs();
    },
    cur() { return this.tabs.find((t) => t.id === this.active); },
    renderTabs() {
      const box = this.el("brTabs"); box.replaceChildren();
      for (const t of this.tabs) box.append(h("div", { class: "br-tab" + (t.id === this.active ? " on" : ""), role: "tab", "aria-selected": String(t.id === this.active), onclick: () => this.select(t.id) },
        h("span", { class: "tt", text: t.title || "Neuer Tab", title: (t.title || "") + "\n" + (t.url || "") }),
        h("button", { class: "tx", type: "button", "aria-label": "Tab schließen", text: "✕", onclick: (e) => { e.stopPropagation(); this.close(t.id); } })));
      const nb = this.el("navBrowser"); nb.hidden = !this.tabs.length;
      nb.querySelector("span:last-child").textContent = "Browser (" + this.tabs.length + ")";
    },
    sync() {
      const t = this.cur(); if (!t) return;
      this.el("browser").classList.toggle("br-loading", !!t.loading);
      let back = false;
      try { back = !t.frame && t.wv.canGoBack(); } catch (_) {}
      this.el("brBack").disabled = !back; this.el("brBack").hidden = !!t.frame;
      const out = this.el("brOut"); if (out) out.hidden = !t.frame;
      const hint = this.el("brHint"); if (hint) hint.hidden = !t.frame;
    },
    show() {
      document.querySelectorAll(".viewer").forEach((v) => v.hidden = true);
      if (typeof EichView !== "undefined") EichView.hide();
      this.el("browser").hidden = false;
      const c = this.cur(), v = c && c.key === "eichholtz" ? "eichholtz" : "browser";
      document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.dataset.view === v));
      $("#topTitle").textContent = "Browser";
      this.sync();
    },
    hide() { this.el("browser").hidden = true; },
    init() {
      if (window.bueroApp) {
        window.bueroApp.onOpenTab((url, partition) => this.open(url, { partition }));
        if (window.bueroApp.onComposeMail) window.bueroApp.onComposeMail((url) => composeFromMailto(url));
        if (window.bueroApp.onTel) window.bueroApp.onTel((url) => copyTel(url));
      }
      if (this.el("brOut")) this.el("brOut").addEventListener("click", () => { const t = this.cur(); if (t) this.direct(t.url); });
      this.el("brHome").addEventListener("click", () => history.length > 1 ? history.back() : (location.hash = "start"));
      this.el("brBack").addEventListener("click", () => { const t = this.cur(); if (t && t.wv.canGoBack()) t.wv.goBack(); });
      this.el("brReload").addEventListener("click", () => { const t = this.cur(); if (!t) return; if (t.frame) { t.loading = true; t.wv.src = t.url; this.sync(); } else t.wv.reload(); });
      addEventListener("keydown", (e) => {
        if (this.el("browser").hidden) return;
        if (e.ctrlKey && e.key.toLowerCase() === "w") { e.preventDefault(); if (this.active) this.close(this.active); }
        if (e.key === "F5" || (e.ctrlKey && e.key.toLowerCase() === "r")) { e.preventDefault(); this.el("brReload").click(); }
      });
    }
  };
  Browser.init();

  /* ---------- Eigener Posteingang (Windows-App, IMAP) ---------- */
  /* Signaturen & HTML-Mails */
  function cleanHtml(html) {
    const d = new DOMParser().parseFromString("<body>" + String(html || "") + "</body>", "text/html");
    d.querySelectorAll("script,iframe,object,embed,link,meta,base,form,input,button,textarea,select,style").forEach((x) => x.remove());
    d.querySelectorAll("*").forEach((el) => { for (const at of [...el.attributes]) {
      const n = at.name.toLowerCase(), v = at.value.trim();
      if (n.startsWith("on") || n === "srcdoc" || n === "contenteditable") el.removeAttribute(at.name);
      else if ((n === "href" || n === "src") && !/^(https?:|mailto:|tel:|data:image\/|cid:|#)/i.test(v)) el.removeAttribute(at.name);
    } });
    return d.body.innerHTML;
  }
  function insertImageFile(f, target) {
    return new Promise((res) => { const r = new FileReader(); r.onload = () => {
      const img = document.createElement("img"); img.src = r.result; img.style.maxWidth = "320px";
      const sel = getSelection(); if (sel.rangeCount && target.contains(sel.anchorNode)) { const rg = sel.getRangeAt(0); rg.deleteContents(); rg.insertNode(img); } else target.append(img);
      res(); }; r.readAsDataURL(f); });
  }
  function pasteImages(e, target) {
    const fs_ = [...(e.clipboardData && e.clipboardData.files || [])].filter((f) => /^image\//.test(f.type));
    if (fs_.length && !(e.clipboardData.getData("text/html") || "").includes("<img")) { e.preventDefault(); fs_.forEach((f) => insertImageFile(f, target)); }
  }
  function mailHtml(ed) {
    return '<div style="font-family:Helvetica,Arial,sans-serif;font-size:14px;color:#222">' + cleanHtml(ed.innerHTML) + "</div>";
  }
  function addrSuggest(input) {
    const api = mailApi(); if (!api || !api.contacts) return input;
    const box = h("div", { class: "ac-list", role: "listbox" }); box.hidden = true;
    const wrap = h("div", { class: "ac-wrap" }, input, box);
    let items = [], idx = 0, seq = 0;
    const token = () => { const v = input.value, i = Math.max(v.lastIndexOf(","), v.lastIndexOf(";")); return { head: i < 0 ? "" : v.slice(0, i + 1) + " ", tok: v.slice(i + 1).trim() }; };
    const close = () => { box.hidden = true; items = []; };
    const pick = (c) => { const { head } = token(); input.value = head + (c.name ? '"' + c.name.replace(/"/g, "") + '" <' + c.address + ">" : c.address) + ", "; close(); input.focus(); };
    const draw = () => {
      box.replaceChildren(...items.map((c, i) => h("div", { class: "ac-i" + (i === idx ? " on" : ""), role: "option", onmousedown: (e) => { e.preventDefault(); pick(c); } },
        h("b", { text: c.name || c.address }), c.name ? h("span", { class: "muted", text: " " + c.address }) : null)));
      box.hidden = !items.length;
    };
    input.setAttribute("autocomplete", "off");
    input.addEventListener("input", async () => {
      const { tok } = token(), my = ++seq;
      if (tok.length < 1) return close();
      const r = await api.contacts(tok).catch(() => []);
      if (my !== seq) return; items = r; idx = 0; draw();
    });
    input.addEventListener("keydown", (e) => {
      if (box.hidden) return;
      if (e.key === "ArrowDown") { e.preventDefault(); idx = (idx + 1) % items.length; draw(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); idx = (idx - 1 + items.length) % items.length; draw(); }
      else if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pick(items[idx]); }
      else if (e.key === "Escape") { e.stopPropagation(); close(); }
    });
    input.addEventListener("blur", () => setTimeout(close, 150));
    return wrap;
  }
  function defaultSignature(a) {
    // Standard-Signatur nur für das T-Online-Konto
    const isT = a && (/@t-online\.de$/i.test(a.email || "") || /t-online/i.test(a.imapHost || "") || /t-online/i.test(a.label || ""));
    return isT ? (window.MAASS_SIGNATURE || "") : "";
  }
  function editSignature(a, done) {
    const ed = h("div", { class: "compose-editor", contenteditable: "true", style: "min-height:30vh" }); ed.innerHTML = cleanHtml(a.signature || defaultSignature(a));
    ed.addEventListener("paste", (e) => pasteImages(e, ed));
    const pick = h("input", { type: "file", accept: "image/*", style: "display:none" });
    pick.addEventListener("change", async () => { for (const f of pick.files) await insertImageFile(f, ed); pick.value = ""; });
    const ov = h("div", { class: "viewer compose" });
    const save = async () => { const html = cleanHtml(ed.innerHTML);
      if (html.length > 3e6) return toast("Signatur ist zu groß – Bild bitte verkleinern");
      await mailApi().setSignature(a.id, html); toast("Signatur gespeichert"); ov.remove(); done && done(); };
    ov.append(h("div", { class: "viewer-bar" }, h("span", { class: "viewer-name", text: "Signatur · " + a.email }),
        h("span", { class: "viewer-actions" }, h("button", { class: "btn btn-line btn-sm", type: "button", text: "Standard-Signatur", onclick: () => { ed.innerHTML = cleanHtml(defaultSignature(a)); } }),
          h("button", { class: "btn btn-line btn-sm", type: "button", text: "Bild/Logo einfügen", onclick: () => pick.click() }), pick,
          h("button", { class: "btn btn-dark btn-sm", type: "button", text: "Speichern", onclick: save }),
          h("button", { class: "btn btn-line btn-sm", type: "button", text: "Abbrechen", onclick: () => ov.remove() }))),
      h("div", { class: "viewer-body" }, h("div", { class: "compose-form" },
        h("p", { class: "muted", style: "margin-bottom:12px", text: "Tipp: Die Signatur in Outlook oder Apple Mail markieren, kopieren (Strg+C) und hier einfügen (Strg+V) – Schrift, Farben, Links und Logo bleiben erhalten. Oder Text tippen und ein Logo über „Bild/Logo einfügen“ hinzufügen." }),
        ed)));
    document.body.append(ov); ed.focus();
  }

  const MailUI = {
    acc: "all", box: "INBOX", sel: null, msgs: [], q: "", showImages: true, accs: [],
    api: () => mailApi(),
    accOf(id) { return this.accs.find((a) => a.id === id) || {}; },
    async mount(root) {
      this.root = root;
      root.replaceChildren(h("div", { class: "empty", text: "Postfach wird geladen …" }));
      this.accs = await this.api().accounts().catch(() => []);
      if (!this.accs.length) return this.setup(root, true);
      if (this.acc !== "all" && this.acc !== "eichholtz" && !this.accs.find((a) => a.id === this.acc)) { this.acc = "all"; this.box = "INBOX"; }
      const folders = h("div", { class: "mx-folders" }), list = h("div", { class: "mx-list" }), read = h("div", { class: "mx-read" }, h("div", { class: "empty", text: "Nachricht auswählen" }));
      const search = h("input", { type: "search", placeholder: "Suchen …" }); search.value = this.q;
      let t; search.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { this.q = search.value.trim(); this.loadList(); }, 450); });
      this.el = { folders, list, read };
      if (this.acc === "eichholtz") {
        const wv = document.createElement("webview");
        wv.setAttribute("partition", "persist:eichholtz"); wv.setAttribute("allowpopups", ""); wv.className = "mx-web";
        wv.setAttribute("src", (S.outlook && S.outlook.webUrl) || "https://outlook.office.com/mail/");
        root.replaceChildren(
          h("div", { class: "mx-top" }, h("h2", { text: "Eichholtz" }), h("span", { class: "muted", text: "Microsoft · Outlook im Web" }),
            h("span", { class: "mx-tools" },
              h("button", { class: "btn btn-line btn-sm", type: "button", text: "Groß öffnen", onclick: () => openEichholtz() }),
              h("button", { class: "btn btn-line btn-sm", type: "button", text: "↻", "aria-label": "Neu laden", onclick: () => { try { wv.reload(); } catch (_) {} } }))),
          h("div", { class: "mx eich" }, folders, wv));
        this.loadFolders(); clearInterval(this.timer); return;
      }
      root.replaceChildren(
        h("div", { class: "mx-top" }, h("h2", { text: this.acc === "all" ? "Alle Posteingänge" : this.accOf(this.acc).label }),
          h("span", { class: "muted", text: this.accs.map((a) => a.email).join(" · ") }),
          h("span", { class: "mx-tools" }, search,
            h("button", { class: "btn btn-dark btn-sm", type: "button", text: "Neue E-Mail", onclick: () => this.compose({}) }),
            h("button", { class: "btn btn-line btn-sm", type: "button", text: "↻", "aria-label": "Aktualisieren", onclick: () => { this.loadFolders(); this.loadList(); } }))),
        h("div", { class: "mx" + (this.sel ? " reading" : "") }, folders, list, read));
      this.loadFolders(); this.loadList();
      clearInterval(this.timer); this.timer = setInterval(() => { if (document.body.contains(list)) { this.loadList(true); this.loadFolders(); } else clearInterval(this.timer); }, 120000);
    },
    go(acc, box) { this.acc = acc; this.box = box; this.sel = null; this.q = ""; this.mount(this.root); },
    async loadFolders() {
      const box = this.el.folders;
      const items = [h("button", { type: "button", class: "mx-f all" + (this.acc === "all" ? " on" : ""), onclick: () => this.go("all", "INBOX") }, h("span", { text: "Alle Posteingänge" }))];
      const per = await Promise.all(this.accs.map((a) => this.api().folders(a.id).then((f) => ({ a, f }), () => ({ a, f: null }))));
      for (const { a, f } of per) {
        items.push(h("div", { class: "mx-acc", text: a.label + " · " + a.email }));
        if (!f) { items.push(h("div", { class: "mx-f muted", text: "nicht erreichbar" })); continue; }
        for (const x of f) items.push(h("button", { type: "button", class: "mx-f" + (this.acc === a.id && this.box === x.path ? " on" : ""), onclick: () => this.go(a.id, x.path) },
          h("span", { text: x.name }), x.unseen ? h("span", { class: "mx-n", text: String(x.unseen) }) : null));
      }
      items.push(h("div", { class: "mx-acc", text: "Eichholtz · Microsoft" }),
        h("button", { type: "button", class: "mx-f" + (this.acc === "eichholtz" ? " on" : ""), onclick: () => openEichholtz() }, h("span", { text: "Outlook im Web" })));
      items.push(h("button", { type: "button", class: "mx-f add", text: "+ Konto hinzufügen", onclick: () => this.setup(this.root, false) }));
      box.replaceChildren(...items);
    },
    async loadList(quiet) {
      const list = this.el.list;
      if (!quiet) list.replaceChildren(h("div", { class: "empty", text: "Lade E-Mails …" }));
      let failed = [];
      try {
        if (this.acc === "all") { const r = await this.api().listAll(60, this.q); this.msgs = r.msgs; failed = r.failed; }
        else this.msgs = await this.api().list(this.acc, this.box, 80, this.q);
      } catch (e) { list.replaceChildren(h("div", { class: "empty" }, "Verbindung fehlgeschlagen. ", h("button", { class: "btn btn-line btn-sm", type: "button", text: "Erneut versuchen", onclick: () => this.loadList() }))); return; }
      const warn = failed.length ? h("div", { class: "note", style: "margin:8px", text: "Nicht erreichbar: " + failed.join(", ") }) : null;
      if (!this.msgs.length) return list.replaceChildren(...[warn, h("div", { class: "empty", text: this.q ? "Nichts gefunden." : "Keine E-Mails." })].filter(Boolean));
      const today = new Date().toDateString(), multi = this.acc === "all" && this.accs.length > 1;
      list.replaceChildren(...[warn].filter(Boolean), ...this.msgs.map((m) => {
        const d = new Date(m.date);
        return h("button", { type: "button", class: "mx-m" + (m.seen ? "" : " unread") + (this.sel === m.acc + m.uid ? " on" : ""), onclick: () => this.open(m) },
          h("span", { class: "mx-from", text: m.from || m.fromAddr }),
          h("span", { class: "mx-date", text: d.toDateString() === today ? d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" }) }),
          h("span", { class: "mx-subj" }, multi ? h("span", { class: "mx-tag", text: this.accOf(m.acc).label }) : null, (m.hasAtt ? "📎 " : "") + m.subject));
      }));
    },
    async open(m) {
      this.sel = m.acc + m.uid; m.seen = true; this.showImages = true;
      this.el.list.querySelectorAll(".mx-m").forEach((b) => b.classList.remove("on"));
      const btns = [...this.el.list.querySelectorAll(".mx-m")], idx = this.msgs.indexOf(m);
      if (btns[idx]) { btns[idx].classList.add("on"); btns[idx].classList.remove("unread"); }
      this.root.querySelector(".mx").classList.add("reading");
      const read = this.el.read; read.replaceChildren(h("div", { class: "empty", text: "Öffne …" }));
      let d; try { d = await this.api().get(m.acc, m.box, m.uid); } catch (_) { read.replaceChildren(h("div", { class: "empty", text: "Nachricht konnte nicht geladen werden." })); return; }
      this.cur = d; this.renderRead();
    },
    renderRead() {
      const d = this.cur, read = this.el.read, me = this.accOf(d.acc);
      const frame = h("iframe", { class: "mx-frame", sandbox: "allow-same-origin allow-popups allow-popups-to-escape-sandbox", title: d.subject, referrerpolicy: "no-referrer" });
      const csp = this.showImages ? "default-src 'none'; style-src 'unsafe-inline' https: http:; font-src data: https: http:; img-src data: cid: blob: https: http:; media-src https: http:"
        : "default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:";
      const esc = (t) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
      const bodyHtml = d.html || "<pre style='white-space:pre-wrap;font:15px/1.55 Helvetica,Arial,sans-serif'>" + esc(d.text || "") + "</pre>";
      frame.srcdoc = "<!DOCTYPE html><html><head><meta charset='utf-8'><meta http-equiv='Content-Security-Policy' content=\"" + csp + "\"><base target='_blank'>" +
        "<style>body{margin:16px;font:15px/1.55 Helvetica,Arial,sans-serif;color:#2A2A2A;background:#fff;word-wrap:break-word}img{max-width:100%;height:auto}</style></head><body>" + bodyHtml + "</body></html>";
      frame.addEventListener("load", () => { try { frame.style.height = Math.max(300, frame.contentDocument.documentElement.scrollHeight + 20) + "px"; } catch (_) { frame.style.height = "70vh"; } });
      const hasRemote = /<img[^>]+src=["']?https?:/i.test(d.html || "");
      const quote = () => "Am " + new Date(d.date).toLocaleString("de-DE") + " schrieb " + d.from + ":\n" + (d.text || "").split("\n").map((l) => "> " + l).join("\n");
      const re = (s) => /^(re|aw):/i.test(s) ? s : "Re: " + s;
      const others = [d.fromAddr].concat((d.to + "," + d.cc).split(",").map((x) => (x.match(/<([^>]+)>/) || [0, x])[1].trim())).filter((x, i, a) => x && a.indexOf(x) === i && !this.accs.some((ac) => ac.email.toLowerCase() === x.toLowerCase()));
      read.replaceChildren(...[
        h("div", { class: "mx-rhead" },
          h("button", { class: "back mx-back", type: "button", text: "← Liste", onclick: () => { this.sel = null; this.root.querySelector(".mx").classList.remove("reading"); } }),
          h("h3", { text: d.subject }),
          h("div", { class: "muted" }, h("b", { text: d.from }), h("br"), "an " + d.to + (d.cc ? " · cc " + d.cc : ""), h("br"),
            new Date(d.date).toLocaleString("de-DE") + " · Konto: " + (me.label || "") ),
          h("div", { class: "btns", style: "margin-top:12px" },
            h("button", { class: "btn btn-dark btn-sm", type: "button", text: "Antworten", onclick: () => this.compose({ from: d.acc, to: d.fromAddr, subject: re(d.subject), quote: quote(), inReplyTo: d.messageId, references: d.references.concat(d.messageId ? [d.messageId] : []) }) }),
            h("button", { class: "btn btn-line btn-sm", type: "button", text: "Allen antworten", onclick: () => this.compose({ from: d.acc, to: others.join(", "), subject: re(d.subject), quote: quote(), inReplyTo: d.messageId }) }),
            h("button", { class: "btn btn-line btn-sm", type: "button", text: "Weiterleiten", onclick: () => this.compose({ from: d.acc, subject: "WG: " + d.subject, quote: "---------- Weitergeleitete Nachricht ----------\nVon: " + d.from + "\nBetreff: " + d.subject + "\n\n" + (d.text || ""), fwd: { acc: d.acc, box: d.box, uid: d.uid, atts: d.attachments } }) }),
            h("button", { class: "btn btn-line btn-sm", type: "button", text: "Löschen", onclick: async () => { try { await this.api().remove1(d.acc, d.box, d.uid); toast("Gelöscht"); this.sel = null; this.mount(this.root); } catch (_) { toast("Löschen fehlgeschlagen"); } } }))),
        d.attachments.length ? h("div", { class: "mx-atts" }, d.attachments.map((a) => h("span", { class: "mx-att" },
          h("button", { type: "button", class: "mx-att-open", text: "📎 " + a.name + " (" + fmtSize(a.size || 0) + ")", onclick: async () => {
            if (/\.(pdf|xlsx?|xlsm|csv|numbers|png|jpe?g|gif|webp|txt)$/i.test(a.name)) { const r = await this.api().attachment(d.acc, d.box, d.uid, a.i, "data"); openFile(new File([r.data], r.name), () => this.api().attachment(d.acc, d.box, d.uid, a.i, "open")); }
            else this.api().attachment(d.acc, d.box, d.uid, a.i, "open"); } }),
          h("button", { type: "button", class: "mx-att-save", text: "Speichern", onclick: () => this.api().attachment(d.acc, d.box, d.uid, a.i, "save") })))) : null,
        hasRemote && !this.showImages ? h("div", { class: "note", style: "margin:10px 0" }, "Bilder aus dem Internet sind zum Schutz blockiert. ", h("button", { class: "btn btn-line btn-sm", type: "button", text: "Bilder laden", onclick: () => { this.showImages = true; this.renderRead(); } })) : null,
        frame].filter(Boolean));
    },
    async compose(o) {
      o = o || {};
      if (!(mailApi())) return openUrl(composeUrl(o.to || "", o.subject || "", o.text || ""));
      if (!this.accs.length) this.accs = await this.api().accounts().catch(() => []);
      if (!this.accs.length) { toast("Bitte zuerst ein Postfach verbinden"); location.hash = "mail"; return; }
      const ov = h("div", { class: "viewer compose" });
      const defFrom = o.from || (this.acc !== "all" ? this.acc : (this.accs.find((a) => /t-online/.test(a.imapHost)) || this.accs[0]).id);
      const from = h("select", null, this.accs.map((a) => h("option", { value: a.id, text: (a.name ? a.name + " · " : "") + a.email + " (" + a.label + ")", selected: a.id === defFrom })));
      const to = h("input", { type: "text", placeholder: "empfaenger@beispiel.de" }); to.value = o.to || "";
      const cc = h("input", { type: "text", placeholder: "optional" }); cc.value = o.cc || "";
      const subj = h("input", { type: "text" }); subj.value = o.subject || "";
      const esc = (t) => String(t || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");
      const text = h("div", { class: "compose-editor", contenteditable: "true", spellcheck: "true" });
      const sigOf = (id) => { const a = this.accOf(id); return a.signature || defaultSignature(a); };
      text.innerHTML = "<div>" + (esc(o.text) || "<br>") + "</div><div><br></div>" +
        '<div class="mx-sig" data-sig="1">' + cleanHtml(sigOf(defFrom)) + "</div>" +
        (o.quote ? '<div><br></div><blockquote style="margin:0 0 0 .8ex;border-left:2px solid #ccc;padding-left:1ex;color:#555">' + esc(o.quote) + "</blockquote>" : "");
      from.addEventListener("change", () => { const sg = text.querySelector("[data-sig]"); if (sg) sg.innerHTML = cleanHtml(sigOf(from.value)); });
      text.addEventListener("paste", (e) => pasteImages(e, text));
      if (this.api().contacts) this.api().contacts("").catch(() => {});
      const files = []; const fileList = h("div", { class: "mx-atts" });
      const showFiles = () => fileList.replaceChildren(...files.map((f, i) => h("span", { class: "mx-att" }, h("span", { class: "mx-att-open", text: "📎 " + f.name }), h("button", { type: "button", class: "mx-att-save", text: "✕", onclick: () => { files.splice(i, 1); showFiles(); } }))));
      const pick = h("input", { type: "file", multiple: true, style: "display:none" });
      pick.addEventListener("change", async () => { for (const f of pick.files) files.push({ name: f.name, data: await f.arrayBuffer() }); pick.value = ""; showFiles(); });
      (async () => { if (o.fwd) for (const a of o.fwd.atts || []) { try { const r = await this.api().attachment(o.fwd.acc, o.fwd.box, o.fwd.uid, a.i, "data"); files.push({ name: r.name, data: r.data }); showFiles(); } catch (_) {} } })();
      const sendBtn = h("button", { class: "btn btn-dark", type: "button", text: "Senden" });
      sendBtn.addEventListener("click", async () => {
        sendBtn.setAttribute("aria-disabled", "true"); sendBtn.textContent = "Sende …";
        try { await this.api().send({ from: from.value, to: to.value, cc: cc.value, subject: subj.value, html: mailHtml(text), text: text.innerText, inReplyTo: o.inReplyTo, references: o.references, attachments: files }); toast("E-Mail gesendet"); ov.remove(); }
        catch (e) { toast(String(e && e.message || "Senden fehlgeschlagen").replace(/^Error invoking remote method '[^']+': (Error: )?/, "")); sendBtn.removeAttribute("aria-disabled"); sendBtn.textContent = "Senden"; }
      });
      ov.append(
        h("div", { class: "viewer-bar" }, h("span", { class: "viewer-name", text: "Neue E-Mail" }),
          h("span", { class: "viewer-actions" }, h("button", { class: "btn btn-line btn-sm", type: "button", text: "Signatur", onclick: () => editSignature(this.accOf(from.value), async () => { this.accs = await this.api().accounts().catch(() => this.accs); const sg = text.querySelector("[data-sig]"); if (sg) sg.innerHTML = cleanHtml(sigOf(from.value)); }) }), h("button", { class: "btn btn-line btn-sm", type: "button", text: "Anhang", onclick: () => pick.click() }), pick,
            sendBtn, h("button", { class: "btn btn-line btn-sm", type: "button", text: "Verwerfen", onclick: () => ov.remove() }))),
        h("div", { class: "viewer-body" }, h("div", { class: "compose-form" },
          h("label", { class: "f" }, h("span", { text: "Von" }), from),
          h("label", { class: "f" }, h("span", { text: "An" }), addrSuggest(to)), h("label", { class: "f" }, h("span", { text: "Cc" }), addrSuggest(cc)),
          h("label", { class: "f" }, h("span", { text: "Betreff" }), subj), fileList, h("label", { class: "f" }, h("span", { text: "Text" }), text))));
      document.body.append(ov);
      (o.to ? text : to).focus();
    },
    setup(root, first) {
      const email = h("input", { type: "email", placeholder: "name@icloud.com oder name@t-online.de", autocomplete: "email" });
      const name = h("input", { type: "text", placeholder: "Sabine Maaß" }); name.value = S.owner || "";
      const pass = h("input", { type: "password", placeholder: "Passwort", autocomplete: "current-password" });
      const ih = h("input", { type: "text" }), ip = h("input", { type: "text" }), sh = h("input", { type: "text" }), sp = h("input", { type: "text" });
      const hint = h("p", { class: "muted", style: "margin:-6px 0 14px" });
      const fillPreset = async () => {
        const p = await this.api().preset(email.value.trim());
        if (p.imapHost) { ih.value = p.imapHost; ip.value = p.imapPort; sh.value = p.smtpHost; sp.value = p.smtpPort; }
        hint.textContent = /mail\.me\.com/.test(p.imapHost || "") ? "iCloud: hier ein app-spezifisches Passwort eintragen (account.apple.com → Anmeldung und Sicherheit → App-spezifische Passwörter)."
          : /t-online/.test(p.imapHost || "") ? "T-Online: hier das E-Mail-Passwort eintragen (im Kundencenter festlegbar), nicht das Login-Passwort." : "";
      };
      email.addEventListener("change", fillPreset);
      const btn = h("button", { class: "btn btn-dark", type: "button", text: "Konto verbinden" });
      btn.addEventListener("click", async () => {
        btn.setAttribute("aria-disabled", "true"); btn.textContent = "Prüfe Anmeldung …";
        try { await this.api().addAccount({ email: email.value.trim(), name: name.value, pass: pass.value, imapHost: ih.value.trim(), imapPort: ip.value, smtpHost: sh.value.trim(), smtpPort: sp.value }); pass.value = ""; toast("Konto verbunden"); this.acc = "all"; this.box = "INBOX"; this.mount(root); }
        catch (e) { toast(String(e && e.message || "Fehler").replace(/^Error invoking remote method '[^']+': (Error: )?/, "")); btn.removeAttribute("aria-disabled"); btn.textContent = "Konto verbinden"; }
      });
      root.replaceChildren(h("div", { class: "card", style: "max-width:760px" },
        first ? null : h("button", { class: "back", type: "button", text: "← Zurück zum Posteingang", onclick: () => this.mount(root) }),
        h("h2", { text: first ? "E-Mail-Konten verbinden" : "Weiteres Konto hinzufügen", style: "margin-bottom:8px" }),
        h("p", { class: "muted", style: "margin-bottom:18px", text: "iCloud und T-Online laufen hier zusammen in einem Posteingang. Erst ein Konto verbinden, danach über „+ Konto hinzufügen“ das zweite. " + (window.bueroApp ? "Passwörter werden verschlüsselt nur auf diesem Surface gespeichert." : "Passwörter werden verschlüsselt in Ihrem geschützten Netlify-Speicher abgelegt – iPad und iPhone nutzen dieselben Konten.") }),
        h("div", { class: "grid g2", style: "gap:0 16px" },
          h("label", { class: "f" }, h("span", { text: "E-Mail-Adresse" }), email), h("label", { class: "f" }, h("span", { text: "Absendername" }), name)),
        h("label", { class: "f" }, h("span", { text: "Passwort" }), pass), hint,
        h("details", { style: "margin:4px 0 18px" }, h("summary", { class: "muted", text: "Server (wird automatisch ausgefüllt)" }),
          h("div", { class: "grid g2", style: "gap:0 16px;margin-top:12px" },
            h("label", { class: "f" }, h("span", { text: "IMAP-Server" }), ih), h("label", { class: "f" }, h("span", { text: "IMAP-Port" }), ip),
            h("label", { class: "f" }, h("span", { text: "SMTP-Server" }), sh), h("label", { class: "f" }, h("span", { text: "SMTP-Port" }), sp))),
        btn));
    }
  };

  /* ---------- Kalender-Spalte ---------- */
  const CAL_KEY = "maass-cockpit-ics-cache";
  const Cal = {
    month: new Date(new Date().getFullYear(), new Date().getMonth(), 1), sel: null, events: [], status: "", loading: false,
    parseDate(v, params) {
      const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/.exec(v); if (!m) return null;
      const allDay = !m[4] || /VALUE=DATE(?!-)/.test(params);
      if (allDay) return { d: new Date(+m[1], m[2] - 1, +m[3]), allDay: true };
      return { d: m[7] ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6])) : new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]), allDay: false };
    },
    parse(text) {
      const lines = text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
      const out = []; let ev = null;
      const un = (v) => v.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1");
      for (const ln of lines) {
        if (ln === "BEGIN:VEVENT") { ev = { exdates: [] }; continue; }
        if (ln === "END:VEVENT") { if (ev && ev.start) out.push(ev); ev = null; continue; }
        if (!ev) continue;
        const i = ln.indexOf(":"); if (i < 0) continue;
        const key = ln.slice(0, i), val = ln.slice(i + 1), name = key.split(";")[0];
        if (name === "DTSTART") { const r = this.parseDate(val, key); if (r) { ev.start = r.d; ev.allDay = r.allDay; } }
        else if (name === "DTEND") { const r = this.parseDate(val, key); if (r) ev.end = r.d; }
        else if (name === "SUMMARY") ev.title = un(val);
        else if (name === "LOCATION") ev.loc = un(val);
        else if (name === "RRULE") ev.rrule = val;
        else if (name === "EXDATE") for (const v of val.split(",")) { const r = this.parseDate(v, key); if (r) ev.exdates.push(r.d.getTime()); }
      }
      return out;
    },
    expand(list, from, to) {
      const res = [];
      for (const e of list) {
        const dur = (e.end ? e.end - e.start : 0);
        if (!e.rrule) { if (e.start < to && (e.end || e.start) >= from) res.push(e); continue; }
        const r = Object.fromEntries(e.rrule.split(";").map((x) => x.split("=")));
        const step = +(r.INTERVAL || 1), until = r.UNTIL ? (this.parseDate(r.UNTIL, "") || {}).d : null, count = r.COUNT ? +r.COUNT : 0;
        const byday = r.BYDAY ? r.BYDAY.split(",").map((d) => ["SU","MO","TU","WE","TH","FR","SA"].indexOf(d.slice(-2))) : null;
        let cur = new Date(e.start), n = 0, guard = 0;
        while (cur < to && guard++ < 3000) {
          if (until && cur > until) break;
          const occ = [];
          if (r.FREQ === "WEEKLY" && byday) {
            const wk = new Date(cur); wk.setDate(cur.getDate() - cur.getDay());
            for (const d of byday.slice().sort()) { const o = new Date(wk); o.setDate(wk.getDate() + d); o.setHours(e.start.getHours(), e.start.getMinutes(), 0, 0); if (o >= e.start) occ.push(o); }
          } else occ.push(new Date(cur));
          for (const o of occ) {
            if (until && o > until) break;
            if (count && n >= count) break;
            n++;
            if (o >= from && o < to && !e.exdates.includes(o.getTime())) res.push(Object.assign({}, e, { start: o, end: new Date(o.getTime() + dur) }));
          }
          if (count && n >= count) break;
          if (r.FREQ === "DAILY") cur.setDate(cur.getDate() + step);
          else if (r.FREQ === "WEEKLY") cur.setDate(cur.getDate() + 7 * step);
          else if (r.FREQ === "MONTHLY") cur.setMonth(cur.getMonth() + step);
          else if (r.FREQ === "YEARLY") cur.setFullYear(cur.getFullYear() + step);
          else break;
        }
      }
      return res.sort((a, b) => a.start - b.start);
    },
    davApi() { const m = mailApi(); return m && m.calendar ? m : null; },
    async load(force) {
      const url = (S.calendar.icsUrl || "").trim(), api = this.davApi();
      const key = (api ? "dav|" : "") + url;
      const cached = (() => { try { return JSON.parse(localStorage.getItem(CAL_KEY) || "null"); } catch (_) { return null; } })();
      const use = (c) => {
        const list = [];
        for (const it of c.items || []) for (const e of this.parse(it.ics)) list.push(Object.assign(e, { cal: it.cal, href: it.href }));
        if (c.text) list.push(...this.parse(c.text));
        this.calendars = c.calendars || []; this.hasAccount = !!c.hasAccount; this.failed = c.failed || [];
        const col = Object.fromEntries(this.calendars.map((k) => [k.id, k.color]));
        for (const e of list) if (e.cal) e.color = col[e.cal];
        this.raw = list;
      };
      if (cached && cached.key === key) use(cached);
      if (!api && !url) { this.raw = []; this.status = "none"; return this.render(); }
      if (!force && cached && cached.key === key && Date.now() - cached.at < 15 * 60 * 1000) { this.status = cached.status || ""; return this.render(); }
      if (this.loading) return; this.loading = true; this.render();
      try {
        const c = { key, at: Date.now(), items: [], calendars: [], text: "" };
        if (api) {
          const now = new Date(), from = new Date(now.getFullYear(), now.getMonth() - 3, 1), to = new Date(now.getFullYear(), now.getMonth() + 14, 1);
          const r = await api.calendar(from, to);
          c.items = r.items; c.calendars = r.calendars; c.hasAccount = r.hasAccount; c.failed = r.failed;
        }
        if (url) {
          try {
            if (window.bueroApp && window.bueroApp.fetchIcs) c.text = await window.bueroApp.fetchIcs(url);
            else if (api && api.ics) c.text = await api.ics(url);
            else { const r = await fetch(url.replace(/^webcals?:\/\//i, "https://")); if (!r.ok) throw 0; c.text = await r.text(); }
          } catch (e) { if (!api) throw e; }
        }
        c.status = api && !c.hasAccount && !url ? "noaccount" : "";
        localStorage.setItem(CAL_KEY, JSON.stringify(c));
        use(c); this.status = c.status;
      } catch (_) { this.status = cached && cached.key === key ? "offline" : "blocked"; }
      this.loading = false; this.render();
    },
    sameDay: (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(),
    fmtT(e) { return e.allDay ? "ganztg." : e.start.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }); },
    render() {
      if (CalPage.box && document.body.contains(CalPage.box)) CalPage.render();
      const box = $("#cal"); if (!box) return;
      const y = this.month.getFullYear(), mo = this.month.getMonth();
      const first = new Date(y, mo, 1), startOff = (first.getDay() + 6) % 7;
      const gridStart = new Date(y, mo, 1 - startOff), gridEnd = new Date(gridStart); gridEnd.setDate(gridEnd.getDate() + 42);
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const agendaEnd = new Date(today); agendaEnd.setDate(agendaEnd.getDate() + 30);
      const evs = this.expand(this.raw || [], new Date(Math.min(gridStart, today)), new Date(Math.max(gridEnd, agendaEnd)));
      const daysWith = new Set(evs.map((e) => new Date(e.start).toDateString()));
      const grid = h("div", { class: "cal-grid" }, ["MO","DI","MI","DO","FR","SA","SO"].map((d) => h("span", { class: "dow", text: d })));
      for (let i = 0; i < 42; i++) {
        const d = new Date(gridStart); d.setDate(gridStart.getDate() + i);
        const cls = [d.getMonth() !== mo ? "out" : "", this.sameDay(d, today) ? "today" : "", this.sel && this.sameDay(d, this.sel) ? "sel" : "", daysWith.has(d.toDateString()) ? "has" : ""].join(" ");
        grid.append(h("button", { type: "button", class: cls, text: String(d.getDate()), "aria-label": d.toLocaleDateString("de-DE"), onclick: () => { this.sel = this.sel && this.sameDay(this.sel, d) ? null : d; this.render(); } }));
      }
      const list = h("div");
      const onDay = (d) => evs.filter((e) => this.sameDay(new Date(e.start), d) || (e.allDay && e.start <= d && e.end > d));
      let show;
      if (this.sel) show = onDay(this.sel);
      else {
        // Heute immer zuerst – auch ganztägige und schon laufende Termine
        const tomorrow = new Date(today); tomorrow.setDate(today.getDate() + 1);
        const now = new Date(), todays = onDay(today);
        list.append(h("div", { class: "cal-today" },
          h("div", { class: "cal-day", text: "Heute · " + today.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" }) }),
          todays.length ? todays.map((e) => h("div", { class: "ev" + (!e.allDay && e.end && e.end < now ? " past" : !e.allDay && e.start <= now && e.end > now ? " now" : "") },
            h("span", { class: "t", text: this.fmtT(e) }), h("span", { class: "s", style: e.color ? "border-left:3px solid " + e.color + ";padding-left:8px" : null }, e.title || "(ohne Titel)", e.loc ? h("span", { class: "l", text: e.loc }) : null)))
          : h("p", { class: "muted", style: "padding:6px 0 4px", text: this.raw && this.raw.length ? "Heute keine Termine." : "—" })));
        show = evs.filter((e) => e.start >= tomorrow && e.start < agendaEnd).slice(0, 25);
      }
      let lastDay = "";
      for (const e of show) {
        const ds = new Date(e.start).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
        if (ds !== lastDay) { list.append(h("div", { class: "cal-day", text: this.sel ? ds : (lastDay === "" ? "Demnächst · " : "") + ds })); lastDay = ds; }
        list.append(h("div", { class: "ev" }, h("span", { class: "t", text: this.fmtT(e) }), h("span", { class: "s", style: e.color ? "border-left:3px solid " + e.color + ";padding-left:8px" : null }, e.title || "(ohne Titel)", e.loc ? h("span", { class: "l", text: e.loc }) : null)));
      }
      const msg = this.loading ? "Termine werden geladen …"
        : this.status === "none" ? "Noch kein Kalender verbunden. Unter Einstellungen → Kalender den Abo-Link eintragen."
        : this.status === "noaccount" ? "Für die Termine unter „Mail“ das iCloud-Konto verbinden (app-spezifisches Passwort) – dann erscheinen sie hier."
        : this.status === "blocked" ? (window.bueroApp ? "Kalender nicht erreichbar. Link prüfen." : "Termine lädt die Windows-App. Hier: „Kalender öffnen“.")
        : this.status === "offline" ? "Offline – zuletzt geladene Termine." : !show.length && this.sel ? "Keine Termine an diesem Tag." : "";
      box.replaceChildren(...[
        h("div", { class: "cal-head" },
          h("div", null, h("div", { class: "eyebrow", text: String(y) }), h("h2", { text: this.month.toLocaleDateString("de-DE", { month: "long" }) })),
          h("div", { class: "cal-nav" },
            h("button", { type: "button", text: "‹", "aria-label": "Voriger Monat", onclick: () => { this.month = new Date(y, mo - 1, 1); this.render(); } }),
            h("button", { type: "button", text: "•", "aria-label": "Heute", onclick: () => { this.month = new Date(today.getFullYear(), today.getMonth(), 1); this.sel = null; this.render(); } }),
            h("button", { type: "button", text: "›", "aria-label": "Nächster Monat", onclick: () => { this.month = new Date(y, mo + 1, 1); this.render(); } }),
            h("button", { type: "button", class: "cal-x", text: "✕", "aria-label": "Kalender schließen", onclick: () => Cal.toggle(false) }))),
        grid,
        this.sel ? h("div", { class: "eyebrow", text: "Termine am " + this.sel.toLocaleDateString("de-DE") }) : null,
        msg ? h("p", { class: "muted", style: "margin-top:10px", text: msg }) : null,
        list,
        h("div", { class: "cal-foot" },
          h("button", { class: "btn btn-dark", type: "button", text: S.calendar.mode === "outlook" ? "Outlook-Kalender öffnen" : this.davApi() ? "Kalender groß öffnen" : isIOS ? "Apple Kalender öffnen" : "iCloud-Kalender öffnen", onclick: openCalendar }),
          S.calendar.icsUrl || this.davApi() ? h("button", { class: "btn btn-line btn-sm", type: "button", text: "Termine aktualisieren", onclick: () => this.load(true) }) : h("a", { class: "btn btn-line btn-sm", href: "#einstellungen", text: "Kalender verbinden" }))].filter(Boolean));
    },
    toggle(force) {
      const narrow = matchMedia("(max-width: 1280px)").matches, root = document.documentElement;
      if (narrow) root.classList.toggle("cal-open", force !== undefined ? force : !root.classList.contains("cal-open"));
      else { const off = force !== undefined ? !force : !root.classList.contains("cal-off"); root.classList.toggle("cal-off", off); localStorage.setItem("maass-cal-off", off ? "1" : ""); }
    },
    init() {
      if (localStorage.getItem("maass-cal-off")) document.documentElement.classList.add("cal-off");
      document.querySelector(".nav-cal").addEventListener("click", (e) => { if (this.davApi() && S.calendar.mode !== "outlook") { this.toggle(false); return; } e.preventDefault(); this.toggle(); });
      this.load();
      // automatisch aktuell halten: alle 15 Min. neu laden, jede Minute „jetzt“ markieren, nach Mitternacht neuer Tag
      setInterval(() => this.load(), 15 * 60 * 1000);
      let day = new Date().toDateString();
      setInterval(() => {
        const d = new Date();
        if (d.toDateString() !== day) { day = d.toDateString(); this.month = new Date(d.getFullYear(), d.getMonth(), 1); this.sel = null; this.load(true); }
        else this.render();
      }, 60 * 1000);
      addEventListener("focus", () => this.load());
    }
  };


  /* ---------- Kalender-Seite (wie der Posteingang: alles in der App) ---------- */
  const CalPage = {
    box: null,
    mount(main) {
      this.box = h("div", { class: "kal" }); main.append(this.box);
      Cal.load();
      this.render();
    },
    render() {
      const box = this.box; if (!box) return;
      const api = Cal.davApi(), y = Cal.month.getFullYear(), mo = Cal.month.getMonth();
      const first = new Date(y, mo, 1), startOff = (first.getDay() + 6) % 7, gridStart = new Date(y, mo, 1 - startOff), gridEnd = new Date(gridStart); gridEnd.setDate(gridEnd.getDate() + 42);
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const sel = Cal.sel || today;
      const evs = Cal.expand(Cal.raw || [], gridStart, gridEnd);
      const onDay = (d) => { const n = new Date(d); n.setDate(d.getDate() + 1); return evs.filter((e) => (e.start < n && (e.end || e.start) > d) || Cal.sameDay(new Date(e.start), d)); };
      const writable = (Cal.calendars || []).filter((c) => !c.readOnly);
      const grid = h("div", { class: "kal-grid" }, ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((d) => h("div", { class: "kal-dow", text: d })));
      for (let i = 0; i < 42; i++) {
        const d = new Date(gridStart); d.setDate(gridStart.getDate() + i);
        const list = onDay(d), more = list.length - 3;
        grid.append(h("button", { type: "button", class: "kal-d" + (d.getMonth() !== mo ? " out" : "") + (Cal.sameDay(d, today) ? " today" : "") + (Cal.sameDay(d, sel) ? " sel" : ""),
          onclick: () => { Cal.sel = d; Cal.render(); } },
          h("span", { class: "kal-n", text: String(d.getDate()) }),
          ...list.slice(0, 3).map((e) => h("span", { class: "kal-e", style: "--c:" + (e.color || "var(--brass)") }, (e.allDay ? "" : Cal.fmtT(e) + " ") + (e.title || "(ohne Titel)"))),
          more > 0 ? h("span", { class: "kal-more", text: "+" + more + " weitere" }) : null));
      }
      const dayList = onDay(sel);
      const calName = (id) => ((Cal.calendars || []).find((c) => c.id === id) || {}).name || "";
      const side = h("div", { class: "kal-side" },
        h("div", { class: "eyebrow", text: Cal.sameDay(sel, today) ? "Heute" : "Ausgewählt" }),
        h("h3", { text: sel.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" }) }),
        dayList.length ? h("div", { class: "kal-list" }, dayList.map((e) => h("div", { class: "kal-item", style: "--c:" + (e.color || "var(--brass)") },
          h("div", { class: "kal-t", text: e.allDay ? "ganztägig" : Cal.fmtT(e) + (e.end ? " – " + e.end.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : "") }),
          h("div", { class: "kal-title", text: e.title || "(ohne Titel)" }),
          e.loc ? h("div", { class: "muted", text: e.loc }) : null,
          e.cal ? h("div", { class: "kal-cal", text: calName(e.cal) }) : null,
          api && e.href && !e.rrule && !((Cal.calendars || []).find((c) => c.id === e.cal) || {}).readOnly ? h("button", { class: "btn btn-line btn-sm", type: "button", text: "Löschen", onclick: async () => {
            if (!confirm("Termin „" + (e.title || "") + "“ löschen?")) return;
            const c = (Cal.calendars || []).find((k) => k.id === e.cal) || {};
            try { await api.deleteEvent(c.acc, e.href); toast("Termin gelöscht"); Cal.load(true); } catch (err) { toast(String(err && err.message || "Löschen fehlgeschlagen").replace(/^Error invoking remote method '[^']+': (Error: )?/, "")); } } }) : null)))
          : h("p", { class: "muted", text: "Keine Termine." }),
        h("button", { class: "btn btn-dark", type: "button", text: "Neuer Termin", onclick: () => this.compose(sel) }));
      const fail = (Cal.failed || []).length ? "Kalender nicht geladen: " + Cal.failed.join(" · ") : "";
      const msg = Cal.loading ? "Termine werden geladen …" : fail ? fail : api && !Cal.hasAccount ? "Termine kommen hier nur über den Abo-Link (nur lesen). Zum Eintragen unter „Mail“ → „+ Konto hinzufügen“ das iCloud-Konto verbinden (app-spezifisches Passwort)." : Cal.status === "noaccount" ? "Für die Termine unter „Mail“ das iCloud-Konto verbinden (app-spezifisches Passwort) – dann erscheinen sie hier."
        : Cal.status === "none" ? "Noch kein Kalender verbunden." : Cal.status === "blocked" ? "Kalender nicht erreichbar." : Cal.status === "offline" ? "Offline – zuletzt geladene Termine." : "";
      box.replaceChildren(
        h("div", { class: "mx-top" },
          h("h2", { text: Cal.month.toLocaleDateString("de-DE", { month: "long", year: "numeric" }) }),
          h("span", { class: "muted", text: (Cal.calendars || []).map((c) => c.name).filter((n, i, a) => a.indexOf(n) === i).join(" · ") }),
          h("span", { class: "mx-tools" },
            h("button", { class: "btn btn-line btn-sm", type: "button", text: "‹", "aria-label": "Voriger Monat", onclick: () => { Cal.month = new Date(y, mo - 1, 1); Cal.render(); } }),
            h("button", { class: "btn btn-line btn-sm", type: "button", text: "Heute", onclick: () => { Cal.month = new Date(today.getFullYear(), today.getMonth(), 1); Cal.sel = null; Cal.render(); } }),
            h("button", { class: "btn btn-line btn-sm", type: "button", text: "›", "aria-label": "Nächster Monat", onclick: () => { Cal.month = new Date(y, mo + 1, 1); Cal.render(); } }),
            h("button", { class: "btn btn-dark btn-sm", type: "button", text: "Neuer Termin", onclick: () => this.compose(sel) }),
            h("button", { class: "btn btn-line btn-sm", type: "button", text: "↻", "aria-label": "Aktualisieren", onclick: () => Cal.load(true) }))),
        ...(msg ? [h("p", { class: "note", style: "margin:0 0 12px", text: msg })] : []),
        h("div", { class: "kal-wrap" }, grid, side));
    },
    compose(day) {
      const api = Cal.davApi(); const cals = (Cal.calendars || []).filter((c) => !c.readOnly);
      if (!api) return toast("Neue Termine gehen in der Windows-App und in der Netlify-App.");
      if (!cals.length) {
        if (!Cal.hasAccount) { toast("Zum Eintragen bitte zuerst das iCloud-Konto verbinden (app-spezifisches Passwort)"); location.hash = "mail"; setTimeout(() => MailUI.setup && MailUI.root && MailUI.setup(MailUI.root, false), 900); return; }
        return toast("Kein beschreibbarer iCloud-Kalender gefunden" + ((Cal.failed || []).length ? ": " + Cal.failed.join(" · ") : ""));
      }
      const pad = (n) => String(n).padStart(2, "0"), dstr = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
      const ov = h("div", { class: "viewer compose" });
      const title = h("input", { type: "text", placeholder: "z. B. Termin Eichholtz Showroom" });
      const date = h("input", { type: "date" }); date.value = dstr(day || new Date());
      const allDay = h("input", { type: "checkbox" });
      const t1 = h("input", { type: "time" }), t2 = h("input", { type: "time" });
      const hNow = new Date().getHours() + 1; t1.value = pad(Math.min(hNow, 22)) + ":00"; t2.value = pad(Math.min(hNow + 1, 23)) + ":00";
      t1.addEventListener("change", () => { const [a, b] = t1.value.split(":").map(Number); if (!isNaN(a)) t2.value = pad(Math.min(a + 1, 23)) + ":" + pad(b); });
      const loc = h("input", { type: "text", placeholder: "optional" }), note = h("textarea", { rows: "3", placeholder: "optional" });
      const cal = h("select", null, cals.map((c) => h("option", { value: c.id, text: c.name + (cals.some((x) => x.account !== c.account) ? " (" + c.account + ")" : "") })));
      const times = h("div", { class: "grid g2", style: "gap:0 16px" }, h("label", { class: "f" }, h("span", { text: "Beginn" }), t1), h("label", { class: "f" }, h("span", { text: "Ende" }), t2));
      allDay.addEventListener("change", () => { times.hidden = allDay.checked; });
      const save = h("button", { class: "btn btn-dark btn-sm", type: "button", text: "Speichern" });
      save.addEventListener("click", async () => {
        if (!title.value.trim()) { toast("Bitte einen Titel eintragen"); title.focus(); return; }
        const c = cals.find((k) => k.id === cal.value) || cals[0];
        const ev = { title: title.value.trim(), loc: loc.value.trim(), note: note.value.trim(), allDay: allDay.checked };
        if (allDay.checked) ev.date = date.value;
        else {
          const s1 = new Date(date.value + "T" + (t1.value || "09:00")), s2 = new Date(date.value + "T" + (t2.value || t1.value || "10:00"));
          if (s2 <= s1) s2.setTime(s1.getTime() + 3600e3);
          ev.start = s1.toISOString(); ev.end = s2.toISOString();
        }
        save.setAttribute("aria-disabled", "true"); save.textContent = "Speichere …";
        try { await api.addEvent(c.acc, c.id, ev); toast("Termin gespeichert"); ov.remove(); Cal.sel = new Date(date.value + "T00:00"); Cal.month = new Date(Cal.sel.getFullYear(), Cal.sel.getMonth(), 1); Cal.load(true); }
        catch (e) { toast(String(e && e.message || "Speichern fehlgeschlagen").replace(/^Error invoking remote method '[^']+': (Error: )?/, "")); save.removeAttribute("aria-disabled"); save.textContent = "Speichern"; }
      });
      ov.append(
        h("div", { class: "viewer-bar" }, h("span", { class: "viewer-name", text: "Neuer Termin" }),
          h("span", { class: "viewer-actions" }, save, h("button", { class: "btn btn-line btn-sm", type: "button", text: "Abbrechen", onclick: () => ov.remove() }))),
        h("div", { class: "viewer-body" }, h("div", { class: "compose-form" },
          h("label", { class: "f" }, h("span", { text: "Titel" }), title),
          h("div", { class: "grid g2", style: "gap:0 16px" }, h("label", { class: "f" }, h("span", { text: "Datum" }), date),
            h("label", { class: "f kal-check" }, allDay, h("span", { text: "Ganztägig" }))),
          times,
          h("label", { class: "f" }, h("span", { text: "Ort" }), loc),
          h("label", { class: "f" }, h("span", { text: "Kalender" }), cal),
          h("label", { class: "f" }, h("span", { text: "Notiz" }), note))));
      document.body.append(ov); title.focus();
    }
  };

  /* ---------- Eichholtz (Windows-App): Outlook im Web als eigene Seite, ohne Browser-Leiste ---------- */
  const EichView = {
    el: null, wv: null,
    show() {
      if (!this.el) {
        this.wv = document.createElement("webview");
        this.wv.setAttribute("partition", "persist:eichholtz"); this.wv.setAttribute("allowpopups", "");
        this.wv.setAttribute("src", S.outlook.webUrl || "https://outlook.office.com/mail/");
        this.el = h("section", { class: "browser eich-full", "aria-label": "Eichholtz – Outlook im Web" }, this.wv);
        document.body.append(this.el);
      }
      Browser.hide(); this.el.hidden = false;
      document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.dataset.view === "eichholtz"));
      $("#topTitle").textContent = "Eichholtz"; document.title = "Eichholtz · Sabine Maaß Büro";
    },
    hide() { if (this.el) this.el.hidden = true; }
  };

  /* ---------- Router ---------- */
  const titles = { browser: "Browser", start: "Start", marken: "Marken", dateien: "Dateien", mail: "Mail", bestellen: "Bestellen", kalender: "Kalender", einstellungen: "Einstellungen" };
  function route() {
    const hash = location.hash.slice(1) || "start";
    const [view, arg] = hash.split("/");
    if (view === "outlook") { location.replace("#mail"); return; }
    if (view === "eichholtz") { if (window.bueroApp) { EichView.show(); return; } history.replaceState(null, "", "#mail"); openEichholtz(); route(); return; }
    EichView.hide();
    if (view === "browser") { if (Browser.tabs.length) { Browser.show(); return; } location.replace("#start"); return; }
    Browser.hide();
    const v = titles[view] ? view : "start";
    document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.dataset.view === v));
    $("#topTitle").textContent = titles[v];
    document.title = titles[v] + " · Sabine Maaß Büro";
    const main = $("#main"); main.replaceChildren();
    ({ start: viewStart, marken: viewBrands, dateien: viewFiles, mail: viewOutlook, bestellen: viewOrder, kalender: (m) => CalPage.mount(m), einstellungen: viewSettings })[v](main, arg && decodeURIComponent(arg));
    window.scrollTo(0, 0);
  }
  addEventListener("hashchange", route);

  function head(eyebrow, title, lead) {
    return h("div", { class: "head" }, h("div", { class: "eyebrow", text: eyebrow }), h("h1", { text: title }), lead ? h("p", { class: "lead", text: lead }) : null);
  }
  function tile(icon, title, sub, onClick, dark) {
    return h("button", { class: "tile" + (dark ? " dark" : ""), type: "button", onclick: onClick },
      h("span", { class: "t-ico", text: icon, "aria-hidden": "true" }),
      h("span", null, h("span", { class: "t-title", text: title }), h("span", { class: "t-sub", text: sub })));
  }
  function brandMark(b) {
    const wm = h("span", { class: "wm", text: b.name });
    if (!b.logo) return wm;
    const img = h("img", { src: b.logo, alt: b.name });
    img.addEventListener("error", () => img.replaceWith(wm));
    return img;
  }
  function brandScene(b) {
    const src = brandImg[b.id] || b.scene;
    if (!src) return h("span", { class: "scene blank", "aria-hidden": "true" });
    return h("img", { class: "scene", src, alt: "", "aria-hidden": "true", style: "object-position:" + (brandImg[b.id] ? "50% 50%" : (b.scenePos || "50% 50%")) });
  }

  /* ---------- Start ---------- */
  function viewStart(m) {
    const hr = new Date().getHours();
    const greet = hr < 11 ? "Guten Morgen" : hr < 18 ? "Guten Tag" : "Guten Abend";
    const date = new Date().toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    m.append(head(date, greet + ", " + S.owner.split(" ")[0] + ".", "Alles für den Arbeitstag an einem Ort: Marken, Dateien, Outlook, B2B-Shops und App4Sales Legacy."));
    m.append(h("div", { class: "grid g3" },
      tile("✉", "Eichholtz", "Outlook · English", () => openEichholtz(), true),
      mailApp() === "webmail" ? tile("✉", "E-Mail", "iCloud & T-Online in der App", () => { location.hash = "mail"; }) :
      tile("✉", mailApp() === "apple" ? (isIOS ? "Apple Mail" : "iCloud Mail") : mailApp() === "builtin" ? "Posteingang" : "T-Online", mailApp() === "apple" ? (isIOS ? "Mail-App öffnen" : "E-Mails von Apple") : mailApp() === "builtin" ? "E-Mails in der App" : "E-Mail Center im Web", () => openMailApp()),
      tile("◷", "Kalender", calendarSub(), () => openCalendar()),
      tile("◈", "App4Sales Legacy", "Bestell-App öffnen", () => openApp4Sales()),
      tile("▤", "Dateien", S.dataFolder.cloudUrl || S.dataFolder.localPath ? "Datenordner öffnen" : "Datei öffnen", () => location.hash = "dateien"),
      tile("▦", "B2B-Shops", countB2B() + " von " + S.brands.length + " hinterlegt", () => location.hash = "bestellen"),
      tile("❖", "Marken", S.brands.length + " Marken im Portfolio", () => location.hash = "marken")));

    const sec = h("div", { class: "section" }, h("div", { class: "eyebrow", text: "Portfolio" }), h("h2", { text: "Meine Marken", style: "margin:8px 0 16px" }));
    sec.append(brandGrid());
    m.append(sec);

    const missing = S.brands.filter((b) => !b.b2bUrl).map((b) => b.name);
    if (missing.length || !S.dataFolder.cloudUrl) {
      m.append(h("div", { class: "section note" },
        h("b", { text: "Noch einzurichten: " }),
        [!S.dataFolder.cloudUrl ? "Link zum Datenordner (OneDrive o. ä.)" : null, missing.length ? "B2B-Shop-Links für " + missing.join(", ") : null].filter(Boolean).join(" · ") + ". ",
        h("a", { href: "#einstellungen", text: "Jetzt eintragen →" })));
    }
  }
  const countB2B = () => S.brands.filter((b) => b.b2bUrl).length;

  /* ---------- Marken ---------- */
  function brandGrid() {
    return h("div", { class: "brands" }, S.brands.map((b) =>
      h("a", { class: "brand" + (b.strong ? " strong" : ""), href: "#marken/" + encodeURIComponent(b.id), "aria-label": b.name + " – Details" },
        brandScene(b),
        h("span", { class: "badges" }, b.isNew ? h("span", { class: "badge new", text: "Neu" }) : null),
        h("span", { class: "plate" }, brandMark(b), h("span", { class: "tag", text: b.tag })))));
  }
  function viewBrands(m, id) {
    const b = id && S.brands.find((x) => x.id === id);
    if (!b) {
      m.append(head("Partner", "Markenportfolio", S.brands.length + " Marken. Tippen für Website, B2B-Shop, Unterlagen und Notizen."));
      m.append(brandGrid());
      return;
    }
    m.append(h("a", { class: "back", href: "#marken", text: "← Alle Marken" }));
    m.append(head(b.tag, b.name));
    const row = (k, v, btn) => h("div", { class: "row" }, h("span", { class: "k", text: k }), h("span", { class: "v" }, v), btn || h("span"));
    const linkRow = (k, url, label) => row(k, url ? url.replace(/^https?:\/\//, "") : h("span", { class: "badge miss", text: "fehlt" }),
      url ? h("button", { class: "btn btn-dark btn-sm", type: "button", text: label, onclick: () => openUrl(url) }) : h("a", { class: "btn btn-line btn-sm", href: "#einstellungen", text: "Eintragen" }));
    const notes = h("textarea", { placeholder: "Notizen zu " + b.name + " (Konditionen, Messetermine, Mindestbestellwert …)" });
    notes.value = b.notes || "";
    notes.addEventListener("change", () => { b.notes = notes.value; save(); toast("Notiz gespeichert"); });
    const contact = h("input", { type: "text", placeholder: "Name, Telefon oder E-Mail" });
    contact.value = b.contact || "";
    contact.addEventListener("change", () => { b.contact = contact.value; save(); toast("Gespeichert"); });
    const emailInContact = (b.contact || "").match(/[^\s,;<>]+@[^\s,;<>]+/);
    m.append(h("div", { class: "detail" },
      h("div", null,
        h("div", { class: "brand logo-box" + (b.strong ? " strong" : "") }, brandScene(b), h("span", { class: "plate" }, brandMark(b))),
        h("div", { class: "btns", style: "margin-top:12px" },
          h("button", { class: "btn btn-line btn-sm", type: "button", text: brandImg[b.id] || !b.scene ? "Bild ändern" : "Eigenes Bild", onclick: () => pickBrandImage(b) }),
          brandImg[b.id] ? h("button", { class: "btn btn-line btn-sm", type: "button", text: "Bild entfernen", onclick: async () => { await idb.set("img:" + b.id, null); delete brandImg[b.id]; route(); } }) : null)),
      h("div", null,
        h("div", { class: "rows" },
          linkRow("Website", b.website, "Öffnen ↗"),
          linkRow("B2B-Shop", b.b2bUrl, "Bestellen ↗"),
          linkRow("Unterlagen", b.folderUrl, "Ordner ↗"),
          row("Ansprechpartner", contact, emailInContact ? h("button", { class: "btn btn-line btn-sm", type: "button", text: "E-Mail", onclick: () => openUrl(composeUrl(emailInContact[0], "", "")) }) : null)),
        h("label", { class: "f", style: "margin-top:20px" }, h("span", { text: "Notizen" }), notes),
        h("p", { class: "muted", text: "Notizen und Ansprechpartner werden auf diesem Gerät gespeichert. Für alle Geräte: Einstellungen → Exportieren." }))));
  }

  /* ---------- Dateien ---------- */
  const idb = {
    db: null,
    open() { return this.db || (this.db = new Promise((res, rej) => { const r = indexedDB.open("maass-cockpit", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); })); },
    async get(k) { const db = await this.open(); return new Promise((res) => { const r = db.transaction("kv").objectStore("kv").get(k); r.onsuccess = () => res(r.result); r.onerror = () => res(null); }); },
    async set(k, v) { const db = await this.open(); return new Promise((res) => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = () => res(); t.onerror = () => res(); }); }
  };
  const FS = { root: null, stack: [], filter: "" };

  function fileIcon(name, isDir) {
    if (isDir) return "▸";
    const e = (name.split(".").pop() || "").toLowerCase();
    return { pdf: "◧", xlsx: "▦", xls: "▦", csv: "▦", numbers: "▦", jpg: "◩", jpeg: "◩", png: "◩", heic: "◩", doc: "≣", docx: "≣", txt: "≣", msg: "✉", eml: "✉" }[e] || "▫";
  }

  /* Windows-App: fester Datenpfad über die App selbst (zuverlässig, merkt sich den Pfad) */
  const NFS = { rel: "", filter: "" };
  const nfs = () => window.bueroApp && window.bueroApp.fs;
  async function viewFilesNative(m) {
    const api = nfs();
    let root = await api.root();
    const card = h("div", { class: "card" }, h("div", { class: "eyebrow", text: "Datenordner" }),
      h("h2", { text: root || "Noch kein Ordner gewählt", style: "margin:8px 0 14px; overflow-wrap:anywhere; font-size:26px" }));
    const pathIn = h("input", { type: "text", placeholder: "C:\\Users\\…\\OneDrive\\Handelsagentur" }); pathIn.value = root || S.dataFolder.localPath || "";
    const setBtn = h("button", { class: "btn btn-line", type: "button", text: "Pfad übernehmen", onclick: async () => {
      const r = await api.setRoot(pathIn.value); if (!r.ok) return toast("Diesen Ordner gibt es nicht.");
      S.dataFolder.localPath = r.root; save(); NFS.rel = ""; route(); } });
    card.append(h("div", { class: "btns" },
      h("button", { class: "btn btn-dark", type: "button", text: root ? "Anderen Ordner wählen" : "Ordner wählen", onclick: async () => { const r = await api.pick(); if (r) { S.dataFolder.localPath = r; save(); NFS.rel = ""; route(); } } }),
      S.dataFolder.cloudUrl ? h("button", { class: "btn btn-line", type: "button", text: "Cloud-Ordner ↗", onclick: () => openUrl(S.dataFolder.cloudUrl) }) : null),
      h("label", { class: "f", style: "margin-top:18px" }, h("span", { text: "Oder Pfad eintippen" }), pathIn), setBtn);
    return { card, root };
  }
  async function renderNativeList(box) {
    const api = nfs();
    const search = h("input", { type: "search", placeholder: "Im Datenordner suchen (Dateiname) …" }); search.value = NFS.filter;
    const list = h("div", { class: "flist" });
    const parts = NFS.rel ? NFS.rel.split("/") : [];
    const crumbs = h("div", { class: "crumbs" },
      parts.length ? h("button", { type: "button", text: "Datenordner", onclick: () => { NFS.rel = ""; NFS.filter = ""; renderNativeList(box); } }) : h("span", { text: "Datenordner" }),
      parts.map((p, i) => [h("span", { text: "/", class: "muted" }), i === parts.length - 1 ? h("span", { text: p }) :
        h("button", { type: "button", text: p, onclick: () => { NFS.rel = parts.slice(0, i + 1).join("/"); NFS.filter = ""; renderNativeList(box); } })]));
    box.replaceChildren(h("div", { class: "toolbar" }, search,
      h("button", { class: "btn btn-line btn-sm", type: "button", text: "Aktualisieren", onclick: () => renderNativeList(box) }),
      h("button", { class: "btn btn-line btn-sm", type: "button", text: "Im Explorer", onclick: () => api.showFolder(NFS.rel || ".") })), crumbs, list);
    let t; search.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { NFS.filter = search.value.trim(); fill(); }, 250); });
    async function fill() {
      list.replaceChildren(h("div", { class: "empty", text: "Lade …" }));
      let items;
      try { items = NFS.filter ? await api.search(NFS.filter) : await api.list(NFS.rel); }
      catch (e) { list.replaceChildren(h("div", { class: "empty", text: "Ordner konnte nicht gelesen werden." })); return; }
      items.sort((a, b) => a.dir === b.dir ? a.name.localeCompare(b.name, "de") : a.dir ? -1 : 1);
      if (!items.length) { list.replaceChildren(h("div", { class: "empty", text: NFS.filter ? "Nichts gefunden." : "Ordner ist leer." })); return; }
      list.replaceChildren(...items.map((it) => h("button", { class: "fitem", type: "button", onclick: async () => {
          if (it.dir) { NFS.rel = it.rel; NFS.filter = ""; renderNativeList(box); return; }
          const ext = (it.name.split(".").pop() || "").toLowerCase();
          if (!/^(pdf|png|jpe?g|gif|webp|svg|bmp|xlsx|xlsm|xlsb|xls|ods|csv|numbers|txt|md|json|xml|log|ini)$/.test(ext)) { api.openPath(it.rel); return; }
          try { const buf = await api.read(it.rel); openFile(new File([buf], it.name), () => api.openPath(it.rel)); }
          catch (_) { toast("Datei konnte nicht geöffnet werden."); }
        } },
        h("span", { class: "fi", text: fileIcon(it.name, it.dir) }),
        h("span", { class: "fn", text: NFS.filter && it.rel.includes("/") ? it.rel : it.name }),
        h("span", { class: "fm", text: it.dir ? "Ordner" : fmtDate(it.mtime) + " · " + fmtSize(it.size) }))));
    }
    fill();
  }

  function viewFiles(m) {
    m.append(head("Daten", "Dateien", "Dateien öffnen und ansehen: PDF, Excel, CSV, Bilder und Text – direkt in der App."));
    if (nfs()) {
      const top = h("div", { class: "grid g2" }); m.append(top);
      const box = h("div", { class: "section" }); m.append(box);
      viewFilesNative(m).then(({ card, root }) => { top.append(card, fileDrop()); if (root) renderNativeList(box); });
      return;
    }

    // 1) Datenordner
    const folderCard = h("div", { class: "card" }, h("div", { class: "eyebrow", text: "Datenordner" }));
    const hasCloud = !!S.dataFolder.cloudUrl;
    folderCard.append(h("h2", { text: S.dataFolder.localPath || (hasCloud ? "Cloud-Ordner" : "Noch kein Ordner"), style: "margin:8px 0 14px; overflow-wrap:anywhere" }));
    const btns = h("div", { class: "btns" });
    if (hasCloud) btns.append(h("button", { class: "btn btn-dark", type: "button", text: "Cloud-Ordner öffnen ↗", onclick: () => openUrl(S.dataFolder.cloudUrl) }));
    if (canPickFolder) btns.append(h("button", { class: "btn " + (hasCloud ? "btn-line" : "btn-dark"), type: "button", text: FS.root ? "Anderen Ordner wählen" : "Ordner auf diesem Gerät verbinden", onclick: pickFolder }));
    if (!hasCloud) btns.append(h("a", { class: "btn btn-line", href: "#einstellungen", text: "Cloud-Link eintragen" }));
    folderCard.append(btns);
    folderCard.append(h("p", { class: "muted", style: "margin-top:14px", text: canPickFolder
      ? "Am Surface kann der Ordner direkt verbunden werden – die App merkt ihn sich. Der Cloud-Link (z. B. OneDrive) öffnet denselben Ordner auf iPad und iPhone."
      : "Auf " + deviceName + " öffnet der Cloud-Link (z. B. OneDrive) den Datenordner. Einzelne Dateien lassen sich unten direkt öffnen – auch aus OneDrive über die Dateien-App." }));

    m.append(h("div", { class: "grid g2" }, folderCard, fileDrop()));
    m.append(h("div", { class: "section", id: "picked" }));
    const browser = h("div", { class: "section", id: "fsBrowser" });
    m.append(browser);
    if (canPickFolder) restoreFolder().then(() => renderBrowser());
  }

  function fileDrop() {
    const input = h("input", { type: "file", multiple: true, style: "position:absolute;width:1px;height:1px;opacity:0;pointer-events:none" });
    input.addEventListener("change", () => { const fs = [...input.files]; if (fs.length === 1) openFile(fs[0]); else if (fs.length) showPicked(fs); input.value = ""; });
    const drop = h("div", { class: "drop" },
      h("h3", { text: "Datei öffnen", style: "margin-bottom:10px" }),
      h("p", { class: "muted", style: "margin-bottom:16px", text: isIOS ? "Wählt aus der Dateien-App, OneDrive oder iCloud." : "Datei hier hineinziehen oder auswählen." }),
      h("button", { class: "btn btn-brass", type: "button", text: "Datei wählen", onclick: () => input.click() }), input);
    drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("over"));
    drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); const fs = [...e.dataTransfer.files]; if (fs.length === 1) openFile(fs[0]); else if (fs.length) showPicked(fs); });
    return drop;
  }

  function showPicked(files) {
    let box = $("#picked");
    if (!box) { box = h("div", { class: "section", id: "picked" }); $("#main").append(box); }
    box.replaceChildren(h("h2", { text: "Ausgewählte Dateien", style: "margin-bottom:14px" }),
      h("div", { class: "flist" }, files.map((f) => h("button", { class: "fitem", type: "button", onclick: () => openFile(f) },
        h("span", { class: "fi", text: fileIcon(f.name) }), h("span", { class: "fn", text: f.name }), h("span", { class: "fm", text: fmtSize(f.size) })))));
  }

  async function pickFolder() {
    try {
      const dir = await window.showDirectoryPicker({ id: "maass-daten", mode: "read" });
      FS.root = dir; FS.stack = [dir];
      await idb.set("rootDir", dir);
      if (!S.dataFolder.localPath) { S.dataFolder.localPath = dir.name; save(); }
      route();
    } catch (e) { if (e.name !== "AbortError") toast("Ordner konnte nicht geöffnet werden."); }
  }
  async function restoreFolder() {
    if (FS.root) return;
    const dir = await idb.get("rootDir").catch(() => null);
    if (dir) { FS.root = dir; FS.stack = [dir]; }
  }
  async function ensurePermission(dir) {
    const o = { mode: "read" };
    if ((await dir.queryPermission(o)) === "granted") return true;
    return (await dir.requestPermission(o)) === "granted";
  }
  async function renderBrowser() {
    const box = $("#fsBrowser"); if (!box || !FS.root) return;
    box.replaceChildren(h("h2", { text: "Ordner: " + FS.root.name, style: "margin-bottom:14px" }));
    if ((await FS.root.queryPermission({ mode: "read" })) !== "granted") {
      box.append(h("div", { class: "card" }, h("p", { style: "margin-bottom:14px", text: "Aus Sicherheitsgründen fragt der Browser nach jedem Neustart einmal nach." }),
        h("button", { class: "btn btn-dark", type: "button", text: "Zugriff auf „" + FS.root.name + "“ erlauben", onclick: async () => { if (await ensurePermission(FS.root)) renderBrowser(); } })));
      return;
    }
    const search = h("input", { type: "search", placeholder: "Im Ordner suchen (Dateiname) …" });
    search.value = FS.filter;
    const list = h("div", { class: "flist" });
    const crumbs = h("div", { class: "crumbs" }, FS.stack.map((d, i) => [i ? h("span", { text: "/", class: "muted" }) : null,
      i === FS.stack.length - 1 ? h("span", { text: d.name }) : h("button", { type: "button", text: d.name, onclick: () => { FS.stack = FS.stack.slice(0, i + 1); FS.filter = ""; renderBrowser(); } })]));
    box.append(h("div", { class: "toolbar" }, search, h("button", { class: "btn btn-line btn-sm", type: "button", text: "Aktualisieren", onclick: renderBrowser })), crumbs, list);
    let timer;
    search.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => { FS.filter = search.value.trim(); fillList(list); }, 250); });
    fillList(list);
  }
  async function fillList(list) {
    list.replaceChildren(h("div", { class: "empty", text: "Lade …" }));
    const dir = FS.stack[FS.stack.length - 1];
    let items = [];
    try {
      if (FS.filter) items = await searchDir(dir, FS.filter.toLowerCase(), "", 400);
      else for await (const [name, handle] of dir.entries()) items.push({ name, handle, path: "" });
    } catch (e) { list.replaceChildren(h("div", { class: "empty", text: "Ordner konnte nicht gelesen werden." })); return; }
    items = items.filter((i) => !i.name.startsWith(".") && !i.name.startsWith("~$"));
    items.sort((a, b) => (a.handle.kind === b.handle.kind ? a.name.localeCompare(b.name, "de") : a.handle.kind === "directory" ? -1 : 1));
    if (!items.length) { list.replaceChildren(h("div", { class: "empty", text: FS.filter ? "Nichts gefunden." : "Ordner ist leer." })); return; }
    list.replaceChildren(...items.map((it) => {
      const isDir = it.handle.kind === "directory";
      const meta = h("span", { class: "fm", text: isDir ? "Ordner" : "" });
      if (!isDir) it.handle.getFile().then((f) => { meta.textContent = fmtDate(f.lastModified) + " · " + fmtSize(f.size); }).catch(() => {});
      return h("button", { class: "fitem", type: "button", onclick: async () => {
        if (isDir) { FS.stack.push(it.handle); FS.filter = ""; renderBrowser(); }
        else openFile(await it.handle.getFile());
      } }, h("span", { class: "fi", text: fileIcon(it.name, isDir) }), h("span", { class: "fn", text: (it.path ? it.path + "/" : "") + it.name }), meta);
    }));
  }
  async function searchDir(dir, q, path, limit, out = []) {
    for await (const [name, handle] of dir.entries()) {
      if (out.length >= limit) break;
      if (name.toLowerCase().includes(q)) out.push({ name, handle, path });
      if (handle.kind === "directory" && !name.startsWith(".")) await searchDir(handle, q, path ? path + "/" + name : name, limit, out);
    }
    return out;
  }

  /* ---------- Viewer ---------- */
  let viewerUrl = null;
  function closeViewer() {
    $("#viewer").hidden = true; $("#viewerBody").replaceChildren();
    if (viewerUrl) { URL.revokeObjectURL(viewerUrl); viewerUrl = null; }
  }
  $("#viewerClose").addEventListener("click", closeViewer);
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#viewer").hidden) closeViewer(); });

  async function openFile(file, openNative) {
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    const body = $("#viewerBody"); body.replaceChildren(h("div", { class: "empty", text: "Öffne …" }));
    if (viewerUrl) URL.revokeObjectURL(viewerUrl);
    viewerUrl = URL.createObjectURL(file);
    $("#viewerName").textContent = file.name;
    const openA = $("#viewerOpen"); openA.href = viewerUrl;
    openA.onclick = openNative ? (e) => { e.preventDefault(); openNative(); } : null;
    const saveA = $("#viewerSave"); saveA.href = viewerUrl; saveA.setAttribute("download", file.name);
    $("#viewer").hidden = false;
    try {
      if (ext === "pdf") await showPdf(file, body);
      else if (/^(png|jpe?g|gif|webp|svg|bmp)$/.test(ext)) body.replaceChildren(h("img", { src: viewerUrl, alt: file.name }));
      else if (/^(xlsx|xlsm|xlsb|xls|ods|csv|numbers)$/.test(ext)) await showSheet(file, ext, body);
      else if (/^(txt|md|json|xml|log|ini)$/.test(ext) || file.type.startsWith("text/")) body.replaceChildren(h("pre", { text: await file.text() }));
      else body.replaceChildren(h("div", { class: "empty" }, h("p", { text: "Dieses Format (." + ext + ") kann hier nicht angezeigt werden." }), h("p", { text: "„Extern öffnen“ nutzt das passende Programm (z. B. Word)." })));
    } catch (e) { console.error("Viewer:", e); body.replaceChildren(h("div", { class: "empty", text: "Datei konnte nicht angezeigt werden." })); }
  }
  /* PDF: eigener Viewer (PDF.js) – zeigt alle Seiten gleich auf Surface, iPad und iPhone */
  let pdfjs = null;
  async function loadPdfjs() {
    if (pdfjs) return pdfjs;
    const base = new URL("vendor/pdfjs/", location.href).href;
    const mod = await import(base + "pdf.min.mjs");
    mod.GlobalWorkerOptions.workerSrc = base + "pdf.worker.min.mjs";
    pdfjs = { lib: mod, _base: base, getDocument: (o) => mod.getDocument(o) };
    return pdfjs;
  }
  async function showPdf(file, body) {
    const lib = await loadPdfjs();
    const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), cMapUrl: lib._base + "cmaps/", cMapPacked: true,
      standardFontDataUrl: lib._base + "standard_fonts/", wasmUrl: lib._base + "wasm/", iccUrl: lib._base + "iccs/", isEvalSupported: false, enableScripting: false }).promise;
    let zoom = 1;
    const pages = h("div", { class: "pdf-pages" });
    const info = h("span", { class: "muted", text: doc.numPages + (doc.numPages === 1 ? " Seite" : " Seiten") });
    const zoomTxt = h("span", { class: "muted", text: "100 %" });
    const bar = h("div", { class: "pdf-bar" }, info,
      h("span", { class: "btns" },
        h("button", { class: "btn btn-line btn-sm", type: "button", text: "−", "aria-label": "Verkleinern", onclick: () => setZoom(zoom / 1.25) }), zoomTxt,
        h("button", { class: "btn btn-line btn-sm", type: "button", text: "+", "aria-label": "Vergrößern", onclick: () => setZoom(zoom * 1.25) })));
    body.replaceChildren(bar, pages);
    const slots = [];
    for (let n = 1; n <= doc.numPages; n++) { const c = h("canvas", { class: "pdf-page" }); const slot = h("div", { class: "pdf-slot" }, c); slots.push({ n, c, slot, done: 0 }); pages.append(slot); }
    const first = await doc.getPage(1), vp1 = first.getViewport({ scale: 1 });
    const fitW = () => Math.min(body.clientWidth - 32, 1100);
    const sizeAll = () => { for (const sl of slots) { const w = fitW() * zoom; sl.slot.style.width = w + "px"; sl.slot.style.height = (w * vp1.height / vp1.width) + "px"; } };
    async function render(sl) {
      if (sl.done === zoom) return; sl.done = zoom;
      const page = await doc.getPage(sl.n), base = page.getViewport({ scale: 1 });
      const scale = (fitW() * zoom) / base.width, dpr = Math.min(window.devicePixelRatio || 1, 2);
      const vp = page.getViewport({ scale: scale * dpr });
      sl.c.width = Math.floor(vp.width); sl.c.height = Math.floor(vp.height);
      sl.c.style.width = vp.width / dpr + "px"; sl.c.style.height = vp.height / dpr + "px";
      sl.slot.style.height = vp.height / dpr + "px";
      await page.render({ canvasContext: sl.c.getContext("2d"), viewport: vp, canvas: sl.c }).promise;
    }
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) render(slots[+e.target.dataset.i]).catch(() => {}); }), { root: body, rootMargin: "600px 0px" });
    slots.forEach((sl, i) => { sl.slot.dataset.i = i; io.observe(sl.slot); });
    function setZoom(z) { zoom = Math.max(.5, Math.min(4, z)); zoomTxt.textContent = Math.round(zoom * 100) + " %"; sizeAll(); slots.forEach((sl) => { io.unobserve(sl.slot); io.observe(sl.slot); }); }
    sizeAll();
  }

  function loadXLSX() {
    if (window.XLSX) return Promise.resolve();
    return new Promise((res, rej) => { const s = document.createElement("script"); s.src = "vendor/xlsx.full.min.js"; s.onload = res; s.onerror = rej; document.head.append(s); });
  }
  async function showSheet(file, ext, body) {
    await loadXLSX();
    const data = ext === "csv" ? await file.text() : await file.arrayBuffer();
    const wb = ext === "csv" ? XLSX.read(data, { type: "string", raw: true }) : XLSX.read(data, { type: "array", cellDates: true });
    const tabs = h("div", { class: "sheet-tabs" }), wrap = h("div");
    const show = (name) => {
      tabs.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.textContent === name));
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, defval: "" }).slice(0, 3000);
      if (!rows.length) return wrap.replaceChildren(h("div", { class: "empty", text: "Blatt ist leer." }));
      wrap.replaceChildren(h("table", { class: "data" }, rows.map((r) => h("tr", null, r.map((c) => h("td", { text: c }))))));
    };
    wb.SheetNames.forEach((n) => tabs.append(h("button", { type: "button", text: n, onclick: () => show(n) })));
    body.replaceChildren(tabs, wrap);
    show(wb.SheetNames[0]);
  }

  /* ---------- Outlook ---------- */
  function viewOutlook(m) {
    const mode = outlookMode(), app = mailApp();
    if (app !== "builtin") m.append(head("E-Mail & Kalender", "Mail", app === "webmail" ? "iCloud Mail, T-Online und Eichholtz öffnen direkt hier in der App." : app === "apple" ? (isIOS ? "E-Mails laufen über Apple Mail." : "E-Mails laufen über iCloud Mail – direkt in der App.") + " Eichholtz über Outlook im Web." : "Postfächer, Kalender und E-Mail-Vorlagen."));
    const newMail = () => app === "builtin" ? MailUI.compose({}) : (app === "apple" && !isIOS) ? openMailApp() : openUrl(composeUrl("", "", ""));
    if (app === "builtin") { const box = h("div", { class: "mx-wrap" }); m.append(box); MailUI.mount(box); }
    m.append(h("div", { class: "grid g3" + (app === "builtin" ? " section" : "") },
      tile("✉", "Eichholtz", "Outlook im Web", () => openEichholtz()),
      app === "webmail" ? tile("✉", "iCloud Mail", "E-Mails von Apple", () => openUrl(ICLOUD_MAIL), true) : null,
      app === "webmail" ? tile("✉", "T-Online", "E-Mail Center", () => openUrl(S.outlook.tonlineUrl), true) : null,
      app === "builtin" || app === "webmail" ? null : tile("✉", app === "apple" ? (isIOS ? "Apple Mail" : "iCloud Mail") : "T-Online", app === "apple" ? (isIOS ? "Mail-App öffnen" : "E-Mails von Apple") : "E-Mail Center im Web", () => openMailApp(), true),
      tile("◷", "Kalender", calendarSub(), () => openCalendar()),
      app === "webmail" ? null : tile("✎", "Neue E-Mail", app === "apple" ? "In Apple Mail" : "Leere Nachricht", newMail)));


    // Vorlagen
    let tpl = S.mailTemplates[0];
    const brandSel = h("select", null, S.brands.map((b) => h("option", { value: b.id, text: b.name })));
    const to = h("input", { type: "email", placeholder: "kunde@beispiel.de", autocomplete: "email" });
    const name = h("input", { type: "text", placeholder: "Frau Muster" });
    const subj = h("input", { type: "text" });
    const body = h("textarea");
    const langHint = h("span", { class: "badge new", style: "margin-left:10px" });
    const fill = () => {
      const b = S.brands.find((x) => x.id === brandSel.value) || S.brands[0];
      const en = (S.englishBrands || []).includes(b.id);
      const r = (t) => (t || "").replace(/\{marke\}/g, b.name).replace(/\{name\}/g, name.value.trim() || "");
      subj.value = r(en ? tpl.subjectEn : tpl.subject);
      body.value = r(en ? tpl.bodyEn : tpl.body).replace("Guten Tag ,", "Guten Tag,").replace("Dear ,", "Dear Sir or Madam,");
      langHint.textContent = en ? "Englisch · " + b.name : ""; langHint.hidden = !en;
    };
    const list = h("div", { class: "tpl-list" }, S.mailTemplates.map((t, i) => h("button", { class: "tpl" + (i ? "" : " on"), type: "button", text: t.title, onclick: (e) => {
      tpl = t; list.querySelectorAll(".tpl").forEach((x) => x.classList.remove("on")); e.currentTarget.classList.add("on"); fill(); } })));
    brandSel.addEventListener("change", fill); name.addEventListener("input", fill);
    fill();
    m.append(h("div", { class: "section" }, h("h2", { text: "E-Mail aus Vorlage", style: "margin-bottom:16px" }),
      h("div", { class: "grid", style: "grid-template-columns:minmax(200px,280px) 1fr" },
        list,
        h("div", { class: "card" },
          h("div", { class: "grid g2", style: "gap:0 16px" },
            h("label", { class: "f" }, h("span", { text: "Marke" }), brandSel),
            h("label", { class: "f" }, h("span", { text: "Anrede / Name" }), name)),
          h("div", { style: "margin:-4px 0 12px;min-height:18px" }, langHint),
          h("label", { class: "f" }, h("span", { text: "An" }), to),
          h("label", { class: "f" }, h("span", { text: "Betreff" }), subj),
          h("label", { class: "f" }, h("span", { text: "Text" }), body),
          h("div", { class: "btns" },
            h("button", { class: "btn btn-dark", type: "button", text: app === "builtin" ? "Im Posteingang verfassen" : app === "webmail" ? "Text kopieren & T-Online öffnen" : app === "apple" ? (isIOS ? "In Apple Mail öffnen" : "In iCloud Mail verfassen") : "Im Mailprogramm öffnen",
              onclick: async () => {
                if (app === "builtin") return MailUI.compose({ to: to.value.trim(), subject: subj.value, text: body.value });
                if (app === "apple" && !isIOS) {   // iCloud Mail im Web nimmt keine vorbereiteten Mails an: Text kopieren, iCloud öffnen
                  try { await navigator.clipboard.writeText(body.value); } catch (_) {}
                  toast("Text kopiert – in iCloud Mail „Neue E-Mail“ und einfügen (Strg+V)"); return openMailApp();
                }
                openUrl(composeUrl(to.value.trim(), subj.value, body.value)); } }),
            h("button", { class: "btn btn-line", type: "button", text: "Text kopieren", onclick: async () => { try { await navigator.clipboard.writeText(body.value); toast("Text kopiert"); } catch (_) { toast("Kopieren nicht möglich"); } } })),
          h("p", { class: "muted", style: "margin-top:12px", text: "Die E-Mail wird nur vorbereitet. Gesendet wird erst nach deinem Klick auf „Senden“." })))));
    if (matchMedia("(max-width:760px)").matches) m.lastChild.querySelector(".grid").style.gridTemplateColumns = "1fr";
  }

  /* ---------- Bestellen: B2B + App4Sales ---------- */
  function viewOrder(m) {
    m.append(head("Bestellen", "B2B-Shops & App4Sales Legacy", "Alle Bestellwege an einem Ort."));
    m.append(h("div", { class: "grid g2" },
      h("div", { class: "card card-feature" },
        h("div", { class: "eyebrow", text: "Bestell-App", style: "color:#d9c3a0" }),
        h("h2", { text: "App4Sales Legacy", style: "margin:8px 0 10px" }),
        h("p", { style: "color:#cfc8bc;margin-bottom:18px;font-size:15px", text: isIOS ? "Öffnet App4Sales Legacy direkt (über den Kurzbefehl „" + (S.app4sales.shortcut || "App4Sales") + "“, einmalig in der Kurzbefehle-App anlegen: + → Aktion „App öffnen“ → App4Sales Legacy)." : "Öffnet App4Sales auf diesem Gerät. App4Sales Legacy selbst gibt es nur für iPad und iPhone." }),
        h("div", { class: "btns" },
          h("button", { class: "btn btn-brass", type: "button", text: "App4Sales Legacy öffnen", onclick: () => openApp4Sales() }))),
      h("div", { class: "card" },
        h("div", { class: "eyebrow", text: "Status" }),
        h("h2", { text: countB2B() + " / " + S.brands.length + " Shops", style: "margin:8px 0 10px" }),
        h("p", { class: "muted", style: "margin-bottom:18px", text: "B2B-Links der Hersteller sind hinterlegt. Fehlende einfach unter Einstellungen ergänzen." }),
        h("a", { class: "btn btn-line", href: "#einstellungen", text: "Links verwalten" }))));
    m.append(h("div", { class: "section" }, h("h2", { text: "B2B-Shops der Marken", style: "margin-bottom:16px" }),
      h("div", { class: "flist" }, S.brands.map((b) => h("div", { class: "fitem", style: "cursor:default;grid-template-columns:1fr auto" },
        h("span", null, h("span", { class: "fn", text: b.name, style: "font-family:var(--serif);font-size:22px" }), " ", b.isNew ? h("span", { class: "badge new", text: "Neu" }) : null,
          h("div", { class: "muted", text: b.b2bUrl ? b.b2bUrl.replace(/^https?:\/\//, "") : "B2B-Link fehlt" })),
        b.b2bUrl ? h("button", { class: "btn btn-dark btn-sm", type: "button", text: "Shop ↗", onclick: () => openUrl(b.b2bUrl) })
                 : h("a", { class: "btn btn-line btn-sm", href: "#marken/" + b.id, text: "Details" }))))));
  }

  /* ---------- Einstellungen ---------- */
  function viewSettings(m) {
    m.append(head("System", "Einstellungen", "Links hier eintragen. Mit Export/Import sind alle Geräte gleich eingerichtet."));
    const inp = (label, obj, key, ph, type = "url") => {
      const i = h("input", { type, placeholder: ph || "" }); i.value = obj[key] || "";
      i.addEventListener("change", () => { const v = type === "url" ? normUrl(i.value) : i.value.trim(); if (type === "url" && i.value.trim() && !v) { toast("Ungültiger Link"); return; } obj[key] = v; i.value = v; save(); toast("Gespeichert"); if (key === "icsUrl") Cal.load(true); });
      return h("label", { class: "f" }, h("span", { text: label }), i);
    };
    const modeSel = h("select", null, [["auto", "Automatisch (iPad/iPhone: Outlook-App · Surface: Outlook im Web)"], ["desktop", "Outlook-Programm am PC (für IMAP / T-Online)"], ["app", "Outlook-App (iPad/iPhone)"], ["web", "Outlook im Web"]].map(([v, t]) => h("option", { value: v, text: t, selected: S.outlook.mode === v })));
    modeSel.addEventListener("change", () => { S.outlook.mode = modeSel.value; save(); toast("Gespeichert"); });
    const appSel = h("select", null, [["auto", "Automatisch (iPad/iPhone: alles in der App · Surface: gemeinsamer Posteingang iCloud + T-Online)"], ["builtin", "Gemeinsamer Posteingang in der App (Windows-App · iPad mit Mail-Brücke)"], ["webmail", "iCloud Mail + T-Online im Web, in der App"], ["apple", "Apple Mail / iCloud Mail im Web"], ["web", "T-Online im Web"]].map(([v, t]) => h("option", { value: v, text: t, selected: (S.outlook.mailApp || "auto") === v })));
    appSel.addEventListener("change", () => { S.outlook.mailApp = appSel.value; save(); toast("Gespeichert"); });
    const webSel = h("select", null, [["https://outlook.office.com/mail/", "Microsoft 365 (Firma)"], ["https://outlook.live.com/mail/", "Outlook.com (privat)"], ["https://email.t-online.de/", "T-Online E-Mail Center"]].map(([v, t]) => h("option", { value: v, text: t, selected: S.outlook.webUrl === v })));
    webSel.addEventListener("change", () => { S.outlook.webUrl = webSel.value; S.outlook.calendarUrl = /outlook/.test(webSel.value) ? webSel.value.replace("/mail/", "/calendar/") : S.calendar.icloudUrl; save(); toast("Gespeichert"); });

    const themeSel = h("select", null, [["auto", "Automatisch (wie das Gerät)"], ["light", "Hell"], ["dark", "Dunkel"]].map(([v, t]) => h("option", { value: v, text: t, selected: (S.theme || "auto") === v })));
    themeSel.addEventListener("change", () => { S.theme = themeSel.value; save(); applyTheme(); });
    const calSel = h("select", null, [["apple", "Apple Kalender (iPad/iPhone) · iCloud am Surface"], ["outlook", "Outlook-Kalender"]].map(([v, t]) => h("option", { value: v, text: t, selected: S.calendar.mode === v })));
    calSel.addEventListener("change", () => { S.calendar.mode = calSel.value; save(); toast("Gespeichert"); });
    m.append(h("div", { class: "grid g2", style: "margin-bottom:16px" },
      h("div", { class: "card" }, h("h3", { text: "Darstellung", style: "margin-bottom:14px" }), h("label", { class: "f" }, h("span", { text: "Design" }), themeSel)),
      h("div", { class: "card" }, h("h3", { text: "Kalender", style: "margin-bottom:14px" }), h("label", { class: "f" }, h("span", { text: "Kalender öffnen als" }), calSel),
        inp("Termine in der Kalender-Spalte (Abo-Link webcal://…)", S.calendar, "icsUrl", "webcal://p…-caldav.icloud.com/published/…", "text"),
        h("p", { class: "muted", text: "So geht’s: In der Kalender-App auf iPhone/iPad unten „Kalender“ tippen → beim gewünschten Kalender ⓘ → „Öffentlicher Kalender“ einschalten → „Link teilen“ und hier einfügen." }))));
    m.append(h("div", { class: "grid g2" },
      h("div", { class: "card" }, h("h3", { text: "Datenordner", style: "margin-bottom:14px" }),
        inp("Cloud-Link (OneDrive, SharePoint …)", S.dataFolder, "cloudUrl", "https://1drv.ms/f/…"),
        inp("Pfad am Surface (Anzeige)", S.dataFolder, "localPath", "C:\\Users\\…\\OneDrive\\Handelsagentur", "text")),
      h("div", { class: "card" }, h("h3", { text: "Outlook & App4Sales Legacy", style: "margin-bottom:14px" }),
        h("label", { class: "f" }, h("span", { text: "E-Mail allgemein" }), appSel),
        h("label", { class: "f" }, h("span", { text: "Eichholtz (Outlook) öffnen als" }), modeSel),
        h("label", { class: "f" }, h("span", { text: "Outlook im Web" }), webSel),
        inp("T-Online E-Mail (Web)", S.outlook, "tonlineUrl", "https://email.t-online.de/"),
        inp("App4Sales Web-Portal (optional)", S.app4sales, "webUrl", "https://…"),
        inp("iPad/iPhone: Name des Kurzbefehls für App4Sales", S.app4sales, "shortcut", "App4Sales", "text"))));

    const brandBox = h("div", { class: "card section" }, h("h3", { text: "Marken & B2B-Shops", style: "margin-bottom:6px" }));
    for (const b of S.brands) brandBox.append(h("div", { class: "set-brand" }, h("h3", { text: b.name }),
      h("div", { class: "grid g3", style: "gap:0 16px" }, inp("Website", b, "website"), inp("B2B-Shop", b, "b2bUrl", "https://…"), inp("Unterlagen-Ordner", b, "folderUrl", "https://…"))));
    m.append(brandBox);

    const imp = h("input", { type: "file", accept: "application/json,.json", style: "display:none" });
    imp.addEventListener("change", async () => {
      const f = imp.files[0]; if (!f) return;
      try { const d = JSON.parse(await f.text()); if (!d || !Array.isArray(d.brands)) throw 0; localStorage.setItem(STORE_KEY, JSON.stringify(d)); S = loadSettings(); toast("Einstellungen übernommen"); route(); }
      catch (_) { toast("Datei ist keine gültige Einstellungs-Datei."); }
    });
    m.append(h("div", { class: "card section" }, h("h3", { text: "Alle Geräte gleich einrichten", style: "margin-bottom:10px" }),
      h("p", { class: "muted", style: "margin-bottom:16px", text: "1. Hier exportieren · 2. Datei in OneDrive/iCloud legen oder per Mail schicken · 3. Auf dem anderen Gerät importieren." }),
      h("div", { class: "btns" },
        h("button", { class: "btn btn-dark", type: "button", text: "Exportieren", onclick: exportSettings }),
        h("button", { class: "btn btn-line", type: "button", text: "Importieren", onclick: () => imp.click() }), imp,
        h("button", { class: "btn btn-line", type: "button", text: "Zurücksetzen", onclick: () => { if (confirm("Alle Einstellungen auf diesem Gerät zurücksetzen?")) { localStorage.removeItem(STORE_KEY); S = loadSettings(); route(); } } }))));
    if (mailApi()) {
      const accBox = h("div", { class: "card section" }, h("h3", { text: "E-Mail-Konten in der App", style: "margin-bottom:10px" }));
      m.append(accBox);
      mailApi().accounts().then((accs) => {
        if (!accs.length) accBox.append(h("p", { class: "muted", text: "Noch kein Konto verbunden – unter „Mail“ einrichten." }));
        for (const a of accs) accBox.append(h("div", { class: "row" }, h("span", { class: "k", text: a.label }), h("span", { class: "v", text: a.email }),
          h("button", { class: "btn btn-line btn-sm", type: "button", text: "Signatur", onclick: () => editSignature(a, () => { MailUI.accs = []; route(); }) }),
          h("button", { class: "btn btn-line btn-sm", type: "button", text: "Trennen", onclick: async () => { await mailApi().removeAccount(a.id); toast("Konto getrennt"); route(); } })));
      });
    }
    if (window.MAASS_LOCKED && window.maassLogout) m.append(h("div", { class: "card section" }, h("h3", { text: "Anmeldung", style: "margin-bottom:10px" }),
      h("p", { class: "muted", style: "margin-bottom:12px", text: "Dieses Gerät bleibt angemeldet, bis hier abgemeldet wird. Beim Abmelden werden die Einstellungen auf diesem Gerät gelöscht." }),
      h("button", { class: "btn btn-line btn-sm", type: "button", text: "Abmelden", onclick: () => window.maassLogout() })));
    m.append(h("p", { class: "muted section", text: "Gerät: " + deviceName + (isStandalone ? " · als App installiert" : " · im Browser") + " · Version " + S.version }));
  }
  async function exportSettings() {
    const blob = new Blob([JSON.stringify(S, null, 2)], { type: "application/json" });
    const name = "maass-buero-einstellungen.json";
    const file = new File([blob], name, { type: "application/json" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: "Einstellungen" }); return; } catch (e) { if (e.name === "AbortError") return; } }
    const a = h("a", { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove();
  }

  /* ---------- Start ---------- */
  $("#sideFoot").textContent = S.company;
  applyTheme();
  Cal.init();
  loadBrandImages().finally(route);
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
})();
