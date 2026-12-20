/* Netlify-Fassung: Mail-Brücke für iPad/iPhone. Gleiche Schnittstelle wie der Posteingang der Windows-App,
   nur über /api/mail/… (geschützt durch die Anmeldung). In der Windows-App wird diese Datei ignoriert. */
(function () {
  if (window.bueroApp || !/^https:$|^http:$/.test(location.protocol)) return;
  const toB64 = (buf) => { const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const fromB64 = (b) => { const s = atob(b); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };
  async function call(action, ...args) {
    let r;
    try { r = await fetch("/api/mail/" + action, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ args }) }); }
    catch (_) { throw new Error(navigator.onLine === false ? "Keine Internetverbindung – E-Mails brauchen Internet." : "Mail-Brücke nicht erreichbar"); }
    if (r.status === 401) { location.href = "/login?next=" + encodeURIComponent(location.pathname + location.hash); throw new Error("Bitte neu anmelden"); }
    let d; try { d = await r.json(); } catch (_) { throw new Error(r.status >= 500 ? "Postfach antwortet zu langsam – bitte noch einmal versuchen." : "Mail-Brücke nicht erreichbar"); }
    if (!r.ok || d.error) throw new Error(d.error || "Fehler");
    return d.data;
  }
  function download(buf, name, type) {
    const url = URL.createObjectURL(new Blob([buf], { type: type || "application/octet-stream" }));
    const a = document.createElement("a"); a.href = url; a.download = name || "Anhang"; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return true;
  }
  window.webMail = {
    isBridge: true,
    accounts: () => call("accounts"),
    preset: (email) => call("preset", String(email || "")),
    addAccount: (a) => call("addAccount", a),
    removeAccount: (id) => call("removeAccount", String(id)),
    contacts: (q) => call("contacts", String(q || "")),
    setSignature: (id, html) => call("setSignature", String(id), String(html || "")),
    folders: (id) => call("folders", String(id)),
    list: (id, box, limit, q) => call("list", String(id), String(box), limit, q ? String(q) : ""),
    listAll: (limit, q) => call("listAll", limit, q ? String(q) : ""),
    get: (id, box, uid) => call("get", String(id), String(box), uid),
    attachment: async (id, box, uid, i, action) => {
      const r = await call("attachment", String(id), String(box), uid, i);
      const data = fromB64(r.data);
      if (action === "data") return { name: r.name, data };
      return download(data, r.name, r.type);   // „Öffnen“ ohne eigene Vorschau und „Speichern“: iPad zeigt die Datei / Teilen-Menü
    },
    remove1: (id, box, uid) => call("delete", String(id), String(box), uid),
    calendar: (from, to) => call("calendar", +from, +to),
    addEvent: (acc, cal, ev) => call("addEvent", String(acc), String(cal), ev),
    deleteEvent: (acc, url) => call("deleteEvent", String(acc), String(url)),
    ics: (url) => call("ics", String(url)),
    send: (m) => {
      const atts = (m.attachments || []).map((x) => ({ name: x.name, data: toB64(x.data) }));
      if (atts.reduce((n, x) => n + x.data.length, 0) > 5.4e6) return Promise.reject(new Error("Anhänge sind zu groß fürs iPad (zusammen max. etwa 4 MB) – bitte am Surface senden."));
      return call("send", Object.assign({}, m, { attachments: atts }));
    }
  };
  // Anmeldung läuft über den Server: „Abmelden“ in den Einstellungen
  window.MAASS_LOCKED = true;
  window.maassLogout = () => { location.href = "/logout"; };
})();
