// iCloud-Kalender per CalDAV (gleiche Datei in der Windows-App und in der Netlify-Mail-Brücke).
// Anmeldung: Apple-ID-E-Mail + app-spezifisches Passwort (dasselbe wie fürs iCloud-Postfach).
"use strict";

const ICLOUD_CALDAV = "https://caldav.icloud.com/";
const isIcloud = (a) => /mail\.me\.com|icloud|me\.com|mac\.com/i.test((a.imapHost || "") + " " + (a.email || ""));
const caldavBase = (a) => a.caldavUrl || (isIcloud(a) ? (process.env.MAASS_TEST_CALDAV || ICLOUD_CALDAV) : "");

const NS = 'xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/" xmlns:cs="http://calendarserver.org/ns/"';
const decodeXml = (s) => String(s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#13;/g, "\r").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, "&");
const el = (xml, name) => { const m = new RegExp("<(?:[\\w-]+:)?" + name + "(?:\\s[^>]*)?(?:/>|>([\\s\\S]*?)</(?:[\\w-]+:)?" + name + ">)", "i").exec(xml || ""); return m ? (m[1] || "") : null; };
const responses = (xml) => (String(xml || "").match(/<(?:[\w-]+:)?response\b[\s\S]*?<\/(?:[\w-]+:)?response>/gi) || []);
const href = (xml) => decodeXml((el(xml, "href") || "").trim());

async function dav(a, url, method, body, depth, extra) {
  let u = url;
  const auth = "Basic " + Buffer.from(a.email + ":" + a.pass).toString("base64");
  for (let i = 0; i < 6; i++) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 9000);
    let r;
    try {
      r = await fetch(u, { method, redirect: "manual", signal: ctl.signal, body,
        headers: Object.assign({ authorization: auth, "content-type": "application/xml; charset=utf-8", depth: String(depth == null ? 0 : depth) }, extra || {}) });
    } catch (e) { throw new Error("Kalender nicht erreichbar"); } finally { clearTimeout(t); }
    if ([301, 302, 303, 307, 308].includes(r.status) && r.headers.get("location")) { u = new URL(r.headers.get("location"), u).href; continue; }
    if (r.status === 401 || r.status === 403) throw new Error("Kalender: Anmeldung abgelehnt – beim iCloud-Konto das app-spezifische Passwort prüfen.");
    if (!r.ok && r.status !== 207) throw new Error("Kalender-Fehler (" + r.status + ")");
    return { url: u, text: await r.text(), status: r.status };
  }
  throw new Error("Kalender: zu viele Weiterleitungen");
}

// Kalender-Liste (Ergebnis kann zwischengespeichert werden)
async function discover(a) {
  const base = caldavBase(a); if (!base) return [];
  const r1 = await dav(a, base, "PROPFIND", `<d:propfind ${NS}><d:prop><d:current-user-principal/></d:prop></d:propfind>`, 0);
  const pr = href(el(r1.text, "current-user-principal") || ""); if (!pr) throw new Error("Kalender: Konto nicht gefunden");
  const principal = new URL(pr, r1.url).href;
  const r2 = await dav(a, principal, "PROPFIND", `<d:propfind ${NS}><d:prop><c:calendar-home-set/></d:prop></d:propfind>`, 0);
  const hm = href(el(r2.text, "calendar-home-set") || ""); if (!hm) throw new Error("Kalender: keine Kalender gefunden");
  const home = new URL(hm, r2.url).href;
  const r3 = await dav(a, home, "PROPFIND", `<d:propfind ${NS}><d:prop><d:displayname/><d:resourcetype/><c:supported-calendar-component-set/><a:calendar-color/><d:current-user-privilege-set/></d:prop></d:propfind>`, 1);
  const out = [];
  for (const resp of responses(r3.text)) {
    const rt = el(resp, "resourcetype") || "";
    if (!/<(?:[\w-]+:)?calendar\b/i.test(rt)) continue;
    const comps = el(resp, "supported-calendar-component-set");
    if (comps && !/VEVENT/i.test(comps)) continue;
    const priv = el(resp, "current-user-privilege-set");
    out.push({ url: new URL(href(resp), r3.url).href, name: decodeXml(el(resp, "displayname") || "").trim() || "Kalender",
      color: (decodeXml(el(resp, "calendar-color") || "").trim().slice(0, 7)) || "#A9834E", readOnly: !!priv && !/<(?:[\w-]+:)?(write|write-content|all)\b/i.test(priv) });
  }
  return out;
}

const utc = (d) => new Date(d).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
async function events(a, cal, from, to) {
  const body = `<c:calendar-query ${NS}><d:prop><d:getetag/><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="${utc(from)}" end="${utc(to)}"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`;
  const r = await dav(a, cal.url, "REPORT", body, 1);
  return responses(r.text).map((resp) => ({ href: new URL(href(resp), r.url).href, ics: decodeXml(el(resp, "calendar-data") || "") })).filter((x) => /BEGIN:VEVENT/.test(x.ics));
}

const icsEsc = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const ymd = (s) => String(s).replace(/-/g, "").slice(0, 8);
function buildIcs(ev, uid) {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Maass Buero//DE", "CALSCALE:GREGORIAN", "BEGIN:VEVENT", "UID:" + uid, "DTSTAMP:" + utc(Date.now())];
  if (ev.allDay) {
    const end = new Date(ev.endDate || ev.date); end.setUTCDate(end.getUTCDate() + 1);
    lines.push("DTSTART;VALUE=DATE:" + ymd(ev.date), "DTEND;VALUE=DATE:" + ymd(end.toISOString()));
  } else lines.push("DTSTART:" + utc(ev.start), "DTEND:" + utc(ev.end || new Date(new Date(ev.start).getTime() + 3600e3)));
  lines.push("SUMMARY:" + icsEsc(ev.title || "Termin"));
  if (ev.loc) lines.push("LOCATION:" + icsEsc(ev.loc));
  if (ev.note) lines.push("DESCRIPTION:" + icsEsc(ev.note));
  lines.push("END:VEVENT", "END:VCALENDAR");
  return lines.map((l) => { let o = "", s = l; while (s.length > 74) { o += s.slice(0, 74) + "\r\n "; s = s.slice(74); } return o + s; }).join("\r\n") + "\r\n";
}
async function addEvent(a, calUrl, ev) {
  if (!ev || !(ev.allDay ? ev.date : ev.start)) throw new Error("Bitte Datum und Uhrzeit angeben");
  const uid = require("crypto").randomUUID().toUpperCase();
  const url = new URL(uid + ".ics", calUrl.endsWith("/") ? calUrl : calUrl + "/").href;
  await dav(a, url, "PUT", buildIcs(ev, uid), 0, { "content-type": "text/calendar; charset=utf-8", "if-none-match": "*" });
  return { href: url };
}
async function deleteEvent(a, url) { await dav(a, url, "DELETE", undefined, 0); return true; }

// Alle Termine aller Kalender-Konten
async function allEvents(accs, from, to, cacheGet, cacheSet) {
  const calendars = [], items = [], failed = [];
  await Promise.all(accs.filter((a) => caldavBase(a)).map(async (a) => {
    try {
      let cals = cacheGet ? await cacheGet(a) : null;
      if (!cals) { cals = await discover(a); if (cacheSet) await cacheSet(a, cals); }
      await Promise.all(cals.map(async (c) => {
        calendars.push({ id: c.url, acc: a.id, name: c.name, color: c.color, readOnly: c.readOnly, account: a.email });
        try { for (const e of await events(a, c, from, to)) items.push({ cal: c.url, href: e.href, ics: e.ics }); }
        catch (_) { failed.push(c.name); }
      }));
    } catch (e) { failed.push(a.email + ": " + (e && e.message || "Fehler")); if (cacheSet) await cacheSet(a, null); }
  }));
  return { calendars, items, failed, hasAccount: accs.some((a) => caldavBase(a)) };
}

module.exports = { caldavBase, discover, events, addEvent, deleteEvent, allEvents, buildIcs };
