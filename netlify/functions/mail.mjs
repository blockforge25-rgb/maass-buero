// Mail-Brücke für iPad/iPhone: gleicher gemeinsamer Posteingang wie in der Windows-App (iCloud + T-Online per IMAP/SMTP).
// Aufruf: POST /api/mail/<aktion> mit {"args":[…]}. Nur mit gültiger Anmeldung (Cookie wie die Edge-Funktion).
// Konten liegen im Netlify-Blob-Speicher, Passwörter dort zusätzlich AES-256-GCM-verschlüsselt (Schlüssel aus MAASS_GEHEIMNIS).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { ImapFlow } from "imapflow";
import nodemailer from "nodemailer";
import { simpleParser } from "mailparser";
import { checkCookie, settings } from "../lib/auth.mjs";
import dav from "../lib/caldav.cjs";

const ICLOUD = { imapHost: "imap.mail.me.com", imapPort: 993, smtpHost: "smtp.mail.me.com", smtpPort: 587, label: "iCloud" };
const TONLINE = { imapHost: "secureimap.t-online.de", imapPort: 993, smtpHost: "securesmtp.t-online.de", smtpPort: 465, label: "T-Online" };
const PRESETS = {
  "icloud.com": ICLOUD, "me.com": ICLOUD, "mac.com": ICLOUD,
  "t-online.de": TONLINE, "magenta.de": TONLINE,
  "gmx.de": { imapHost: "imap.gmx.net", imapPort: 993, smtpHost: "mail.gmx.net", smtpPort: 465, label: "GMX" },
  "web.de": { imapHost: "imap.web.de", imapPort: 993, smtpHost: "smtp.web.de", smtpPort: 465, label: "WEB.DE" }
};
const preset = (email) => PRESETS[String(email).split("@")[1]?.toLowerCase()] || {};
const MAX_ATT = 4.2e6;            // Netlify-Antworten max. ~6 MB (Base64 macht +33 %)
const TEST = process.env.MAASS_TEST_DIR || ""; // nur lokale Tests: Dateispeicher statt Netlify Blobs, Klartext-TLS-Ausnahmen

/* ---------- Speicher ---------- */
let blobStore;
async function store() {
  if (TEST) return {
    async get(k) { try { return JSON.parse(fs.readFileSync(path.join(TEST, k + ".json"), "utf8")); } catch (_) { return null; } },
    async set(k, v) { fs.mkdirSync(TEST, { recursive: true }); fs.writeFileSync(path.join(TEST, k + ".json"), JSON.stringify(v)); },
    async del(k) { try { fs.unlinkSync(path.join(TEST, k + ".json")); } catch (_) {} }
  };
  if (!blobStore) {
    const { getStore } = await import("@netlify/blobs");
    const s = getStore({ name: "maass-mail", consistency: "strong" });
    blobStore = { get: (k) => s.get(k, { type: "json" }), set: (k, v) => s.setJSON(k, v), del: (k) => s.delete(k) };
  }
  return blobStore;
}
const keyBuf = () => crypto.createHash("sha256").update("maass-mail|" + settings().secret).digest();
function enc(s) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", keyBuf(), iv);
  const out = Buffer.concat([c.update(String(s), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), out]).toString("base64");
}
function dec(b64) {
  if (!b64) return "";
  const b = Buffer.from(b64, "base64"), d = crypto.createDecipheriv("aes-256-gcm", keyBuf(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
}
async function readAccs() {
  const raw = await (await store()).get("konten");
  return (raw && Array.isArray(raw.accounts) ? raw.accounts : []).map((a) => { let pass = ""; try { pass = dec(a.pass); } catch (_) {} return Object.assign({}, a, { pass }); });
}
async function writeAccs(list) {
  await (await store()).set("konten", { accounts: list.map((a) => Object.assign({}, a, { pass: enc(a.pass) })) });
}
const pub = (a) => ({ id: a.id, email: a.email, name: a.name || "", label: a.label || a.email.split("@")[1], imapHost: a.imapHost, smtpHost: a.smtpHost, signature: a.signature || "" });

/* ---------- eine Anfrage = eigene Verbindungen, am Ende sauber schließen ---------- */
function makeCtx() {
  let accs; const clients = new Map();
  const ctx = {
    async accs() { return accs || (accs = await readAccs()); },
    async acc(id) { const list = await ctx.accs(); const a = list.find((x) => x.id === id) || list[0]; if (!a) throw new Error("Kein Postfach eingerichtet"); return a; },
    async imap(id) {
      const a = await ctx.acc(id);
      if (clients.has(a.id)) return clients.get(a.id);
      const p = (async () => {
        const c = new ImapFlow({ host: a.imapHost, port: +a.imapPort || 993, secure: true, auth: { user: a.email, pass: a.pass }, logger: false, emitLogs: false,
          connectionTimeout: 8000, greetingTimeout: 6000, socketTimeout: 20000, tls: TEST ? { rejectUnauthorized: false } : undefined });
        c.on("error", () => {});
        await c.connect(); return c;
      })();
      clients.set(a.id, p);
      try { return await p; } catch (e) { clients.delete(a.id); throw e; }
    },
    async withBox(id, box, fn) { const c = await ctx.imap(id); const lock = await c.getMailboxLock(box || "INBOX"); try { return await fn(c); } finally { lock.release(); } },
    async special(id, use) {
      const list = await (await ctx.imap(id)).list();
      const f = list.find((m) => m.specialUse === use); if (f) return f.path;
      const names = { "\\Sent": /^(sent|gesendet|gesendete)/i, "\\Trash": /^(trash|papierkorb|gelöscht|deleted)/i }[use];
      const g = names && list.find((m) => names.test(m.name)); return g ? g.path : null;
    },
    async close() { await Promise.all([...clients.values()].map(async (p) => { try { const c = await p; await c.logout(); } catch (_) {} })); }
  };
  return ctx;
}
const addr = (a) => (a && a.value ? a.value.map((v) => (v.name ? v.name + " <" + v.address + ">" : v.address)).join(", ") : "");

async function listBox(ctx, id, boxPath, limit, query) {
  const a = await ctx.acc(id);
  return ctx.withBox(a.id, boxPath, async (c) => {
    const total = c.mailbox.exists; if (!total) return [];
    limit = Math.min(+limit || 60, 200);
    let range;
    if (query) {
      const uids = await c.search({ or: [{ subject: query }, { from: query }, { body: query }] }, { uid: true });
      if (!uids || !uids.length) return [];
      range = uids.slice(-limit).join(",");
    } else range = Math.max(1, total - limit + 1) + ":*";
    const out = [];
    for await (const m of c.fetch(range, { uid: true, flags: true, envelope: true, internalDate: true, bodyStructure: true }, { uid: !!query })) {
      const e = m.envelope || {}, from = (e.from && e.from[0]) || {};
      out.push({ acc: a.id, box: boxPath, uid: m.uid, subject: e.subject || "(kein Betreff)", from: from.name || from.address || "", fromAddr: from.address || "",
        date: (e.date || m.internalDate || new Date()).getTime(), seen: m.flags.has("\\Seen"), flagged: m.flags.has("\\Flagged"),
        hasAtt: JSON.stringify(m.bodyStructure || {}).includes('"disposition":"attachment"') });
    }
    return out;
  });
}
async function parsed(ctx, id, box, uid) {
  return ctx.withBox(id, box, async (c) => {
    const msg = await c.fetchOne(String(uid), { source: true }, { uid: true });
    if (!msg) throw new Error("Nachricht nicht gefunden");
    return { c, p: await simpleParser(msg.source) };
  });
}

/* ---------- Adressbuch (aus Posteingang + Gesendet, schrittweise, damit jede Anfrage kurz bleibt) ---------- */
const BAD = /(^|[.\-_])(no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounce|notifications?)([.\-_+@]|$)/i;
function addContact(book, address, name, weight, date, own) {
  address = String(address || "").trim().toLowerCase();
  if (!/^[^@\s<>,;]+@[^@\s<>,;]+\.[^@\s<>,;]+$/.test(address) || BAD.test(address) || own.has(address)) return;
  const c = book.map[address] || (book.map[address] = { name: "", n: 0, sent: 0, last: 0 });
  name = String(name || "").replace(/^["']|["']$/g, "").trim();
  if (name && name.toLowerCase() !== address && (!c.name || weight > 1)) c.name = name.slice(0, 120);
  c.n += 1; if (weight > 1) c.sent += 1; c.last = Math.max(c.last, +new Date(date || 0) || 0);
}
async function loadBook() { const b = await (await store()).get("kontakte"); return b && b.map ? b : { map: {}, seen: {}, lastScan: 0 }; }
async function scanAll(ctx, book, budgetMs) {
  const deadline = Date.now() + budgetMs, list = await ctx.accs(), own = new Set(list.map((a) => a.email.toLowerCase()));
  let done = true;
  for (const a of list) {
    const seen = book.seen[a.id] || (book.seen[a.id] = {});
    const boxes = [["INBOX", 1]]; try { const s = await ctx.special(a.id, "\\Sent"); if (s) boxes.push([s, 3]); } catch (_) {}
    for (const [box, w] of boxes) {
      if (Date.now() > deadline) { done = false; break; }
      try {
        await ctx.withBox(a.id, box, async (c) => {
          const total = c.mailbox.exists || 0; if (!total) return;
          const from = seen[box] ? seen[box] + 1 : null; let maxUid = seen[box] || 0;
          const range = from ? from + ":*" : Math.max(1, total - 3000 + 1) + ":*";
          for await (const m of c.fetch(range, { envelope: true, uid: true }, { uid: !!from })) {
            if (from && m.uid < from) continue;
            if (Date.now() > deadline) { done = false; continue; } // Rest beim nächsten Mal (Stream sauber leeren)
            maxUid = Math.max(maxUid, m.uid); const e = m.envelope || {};
            const l = w > 1 ? [...(e.to || []), ...(e.cc || [])] : [...(e.from || []), ...(e.cc || [])];
            for (const x of l) addContact(book, x.address, x.name, w, e.date, own);
          }
          seen[box] = maxUid;
        });
      } catch (_) {}
    }
  }
  if (done) book.lastScan = Date.now();
  await (await store()).set("kontakte", book);
}

/* ---------- Aktionen ---------- */
const A = {
  async accounts(ctx) { return (await ctx.accs()).map(pub); },
  async preset(_ctx, email) { return preset(email); },
  async addAccount(ctx, a) {
    a = Object.assign({}, preset(a && a.email), a || {});
    a.email = String(a.email || "").trim();
    if (!a.email || !a.pass || !a.imapHost || !a.smtpHost) throw new Error("Bitte alle Felder ausfüllen");
    const test = new ImapFlow({ host: a.imapHost, port: +a.imapPort || 993, secure: true, auth: { user: a.email, pass: a.pass }, logger: false, connectionTimeout: 8000, tls: TEST ? { rejectUnauthorized: false } : undefined });
    test.on("error", () => {});
    try { await test.connect(); await test.logout(); }
    catch (e) {
      throw new Error(/mail\.me\.com/.test(a.imapHost)
        ? "Anmeldung fehlgeschlagen. iCloud braucht ein app-spezifisches Passwort (account.apple.com → Anmeldung und Sicherheit → App-spezifische Passwörter)."
        : /t-online/.test(a.imapHost) ? "Anmeldung fehlgeschlagen. T-Online braucht das E-Mail-Passwort (im Kundencenter festlegbar), nicht das Login-Passwort."
        : "Anmeldung fehlgeschlagen. Adresse, Passwort und Server prüfen.");
    }
    const list = await ctx.accs();
    const existing = list.find((x) => x.email.toLowerCase() === a.email.toLowerCase());
    const rec = { id: existing ? existing.id : "a" + crypto.randomBytes(4).toString("hex"), email: a.email, name: String(a.name || "").trim(),
      label: a.label || preset(a.email).label || a.email.split("@")[1], signature: existing ? existing.signature || "" : "",
      pass: String(a.pass), imapHost: a.imapHost, imapPort: +a.imapPort || 993, smtpHost: a.smtpHost, smtpPort: +a.smtpPort || 465 };
    await writeAccs(existing ? list.map((x) => (x.id === rec.id ? rec : x)) : list.concat(rec));
    return pub(rec);
  },
  async setSignature(ctx, id, html) {
    html = String(html || ""); if (html.length > 2.5e6) throw new Error("Signatur ist zu groß");
    const list = await ctx.accs(); const a = list.find((x) => x.id === id); if (!a) throw new Error("Konto nicht gefunden");
    a.signature = html; await writeAccs(list); return true;
  },
  async removeAccount(ctx, id) {
    const rest = (await ctx.accs()).filter((x) => x.id !== id);
    if (rest.length) await writeAccs(rest); else await (await store()).del("konten");
    return true;
  },
  async folders(ctx, id) {
    const c = await ctx.imap(id); let list;
    try { list = await c.list({ statusQuery: { unseen: true } }); }
    catch (_) {
      list = await c.list();
      try { const st = await c.status("INBOX", { unseen: true }); const inbox = list.find((m) => m.path === "INBOX"); if (inbox) inbox.status = st; } catch (_) {}
    }
    const order = { "\\Inbox": 0, "\\Drafts": 2, "\\Sent": 3, "\\Junk": 5, "\\Trash": 6 };
    return list.filter((m) => !m.flags.has("\\Noselect")).map((m) => ({
      path: m.path, name: m.path === "INBOX" ? "Posteingang" : m.name, use: m.path === "INBOX" ? "\\Inbox" : (m.specialUse || ""),
      unseen: m.status ? m.status.unseen : 0
    })).sort((x, y) => (order[x.use] ?? 4) - (order[y.use] ?? 4) || x.name.localeCompare(y.name, "de"));
  },
  async list(ctx, id, box, limit, q) { return (await listBox(ctx, id, box, limit, q)).sort((a, b) => b.date - a.date); },
  async listAll(ctx, limit, q) {
    const list = await ctx.accs();
    const res = await Promise.allSettled(list.map((a) => listBox(ctx, a.id, "INBOX", limit || 50, q)));
    return { msgs: res.flatMap((r) => (r.status === "fulfilled" ? r.value : [])).sort((a, b) => b.date - a.date),
      failed: list.filter((_, i) => res[i].status !== "fulfilled").map((a) => a.email) };
  },
  async get(ctx, id, box, uid) {
    const { c, p } = await parsed(ctx, id, box, uid);
    await ctx.withBox(id, box, (cc) => cc.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true }).catch(() => {}));
    let html = p.html || "", budget = 3.5e6 - html.length;
    for (const a of p.attachments || []) if (a.contentId && html && a.size < budget) {
      const cid = a.contentId.replace(/^<|>$/g, ""); budget -= a.size * 1.4;
      html = html.split("cid:" + cid).join("data:" + a.contentType + ";base64," + a.content.toString("base64"));
    }
    void c;
    const atts = (p.attachments || []).map((a, i) => ({ i, name: a.filename || "Anhang " + (i + 1), size: a.size, type: a.contentType, related: !!a.related })).filter((a) => !a.related || !html);
    return { acc: id, box, uid, subject: p.subject || "(kein Betreff)", from: addr(p.from), fromAddr: p.from?.value?.[0]?.address || "", to: addr(p.to), cc: addr(p.cc),
      date: (p.date || new Date()).getTime(), html, text: p.text || "", attachments: atts, messageId: p.messageId || "", references: [].concat(p.references || []) };
  },
  async attachment(ctx, id, box, uid, i) {
    const { p } = await parsed(ctx, id, box, uid);
    const a = (p.attachments || [])[+i]; if (!a) throw new Error("Anhang nicht gefunden");
    if (a.size > MAX_ATT) throw new Error("Anhang ist zu groß fürs iPad (über 4 MB) – bitte am Surface öffnen.");
    return { name: a.filename || "Anhang", type: a.contentType || "application/octet-stream", data: a.content.toString("base64") };
  },
  async delete(ctx, id, box, uid) {
    const trash = await ctx.special(id, "\\Trash");
    return ctx.withBox(id, box, async (c) => {
      if (trash && trash !== box) await c.messageMove(String(uid), trash, { uid: true });
      else await c.messageDelete(String(uid), { uid: true });
      return true;
    });
  },
  async send(ctx, m) {
    m = m || {};
    const a = await ctx.acc(m.from);
    const port = +a.smtpPort || 465, starttls = [25, 587, 2525].includes(port);
    const t = nodemailer.createTransport({ host: a.smtpHost, port, secure: !starttls, requireTLS: starttls, auth: { user: a.email, pass: a.pass },
      connectionTimeout: 8000, tls: TEST ? { rejectUnauthorized: false } : undefined });
    const mail = {
      from: a.name ? { name: a.name, address: a.email } : a.email,
      to: String(m.to || ""), cc: String(m.cc || "") || undefined, subject: String(m.subject || ""), text: String(m.text || ""), html: m.html ? String(m.html) : undefined, attachDataUrls: true,
      inReplyTo: m.inReplyTo || undefined, references: m.references && m.references.length ? m.references : undefined,
      attachments: (m.attachments || []).slice(0, 20).map((x) => ({ filename: String(x.name), content: Buffer.from(String(x.data || ""), "base64") }))
    };
    if (!mail.to.trim()) throw new Error("Bitte einen Empfänger eintragen");
    const info = await t.sendMail(mail);
    try {
      const book = await loadBook(), own = new Set((await ctx.accs()).map((x) => x.email.toLowerCase()));
      for (const part of (mail.to + "," + (mail.cc || "")).split(/[,;]/)) { const mm = part.match(/^\s*"?([^"<]*)"?\s*<([^>]+)>/); addContact(book, mm ? mm[2] : part, mm ? mm[1] : "", 3, new Date(), own); }
      await (await store()).set("kontakte", book);
    } catch (_) {}
    try { // Kopie in „Gesendet“ (iCloud legt sie selbst ab, T-Online nicht)
      if (!/mail\.me\.com/.test(a.smtpHost)) {
        const sent = await ctx.special(a.id, "\\Sent");
        if (sent) {
          const raw = await new Promise((res, rej) => nodemailer.createTransport({ streamTransport: true, buffer: true }).sendMail(Object.assign({}, mail, { messageId: info.messageId }), (err, i) => (err ? rej(err) : res(i.message))));
          await (await ctx.imap(a.id)).append(sent, raw, ["\\Seen"]);
        }
      }
    } catch (_) {}
    return true;
  },
  async calendar(ctx, from, to) {
    const st = await store();
    return dav.allEvents(await ctx.accs(), new Date(+from), new Date(+to),
      async (a) => { const c = await st.get("kal-" + a.id); return c && Date.now() - c.at < 6 * 3600e3 ? c.cals : null; },
      async (a, v) => { if (v) await st.set("kal-" + a.id, { at: Date.now(), cals: v }); else await st.del("kal-" + a.id); });
  },
  async addEvent(ctx, accId, calUrl, ev) { return dav.addEvent(await ctx.acc(accId), String(calUrl), ev); },
  async deleteEvent(ctx, accId, url) { return dav.deleteEvent(await ctx.acc(accId), String(url)); },
  // Abo-Link (webcal) für die Kalender-Spalte holen – das iPad darf ihn wegen CORS nicht selbst laden
  async ics(_ctx, url) {
    const u = new URL(String(url || "").replace(/^webcals?:\/\//i, "https://"));
    if (u.protocol !== "https:" || /^(localhost|127\.|10\.|192\.168\.|169\.254\.|\[)/i.test(u.hostname)) throw new Error("Ungültiger Kalender-Link");
    const r = await fetch(u.href, { redirect: "follow", signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error("Kalender-Link nicht erreichbar");
    const t = await r.text(); if (!/BEGIN:VCALENDAR/.test(t)) throw new Error("Kein Kalender unter diesem Link");
    return t.slice(0, 4e6);
  },
  async contacts(ctx, q, _x, context) {
    q = String(q || "").trim().toLowerCase();
    let book = await loadBook();
    if (Date.now() - (book.lastScan || 0) > 10 * 60e3) {
      const empty = !Object.keys(book.map).length;
      if (empty || !q) await scanAll(ctx, book, q ? 4000 : 6000); // erster Aufbau bzw. beim Öffnen von „Neue E-Mail“
    }
    void context;
    if (!q) return [];
    const words = q.split(/\s+/);
    return Object.entries(book.map)
      .filter(([ad, c]) => { const hay = ad + " " + (c.name || "").toLowerCase(); return words.every((w) => hay.includes(w)); })
      .map(([ad, c]) => ({ address: ad, name: c.name, score: c.n + c.sent * 3 + (c.last > Date.now() - 90 * 864e5 ? 5 : 0) + ((c.name || "").toLowerCase().startsWith(q) || ad.startsWith(q) ? 20 : 0), last: c.last }))
      .sort((x, y) => y.score - x.score || y.last - x.last).slice(0, 8).map(({ address, name }) => ({ address, name }));
  }
};

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

export default async (req, context) => {
  if (req.method !== "POST") return json(405, { error: "Nur POST" });
  if (!(await checkCookie(req.headers.get("cookie")))) return json(401, { error: "Bitte neu anmelden" });
  const action = (context && context.params && context.params.action) || new URL(req.url).pathname.split("/").pop();
  if (action === "ping") return json(200, { data: true });
  const fn = Object.prototype.hasOwnProperty.call(A, action) ? A[action] : null;
  if (!fn) return json(404, { error: "Unbekannte Aktion" });
  let args = [];
  try { const b = await req.json(); args = Array.isArray(b && b.args) ? b.args : []; } catch (_) {}
  const ctx = makeCtx();
  try { return json(200, { data: await fn(ctx, ...args.slice(0, 5)) }); }
  catch (e) { return json(400, { error: String((e && e.message) || "Fehler").slice(0, 400) }); }
  finally { const done = ctx.close(); if (context && typeof context.waitUntil === "function") context.waitUntil(done); }
};
export const config = { path: "/api/mail/:action" };
