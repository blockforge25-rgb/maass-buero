/* Grundeinstellungen der Firmen-Oberfläche.
   Alles hier lässt sich in der App unter „Einstellungen“ ändern.
   Wer hier Links einträgt und neu veröffentlicht, hat sie auf allen Geräten gleich. */
window.COCKPIT_DEFAULTS = {
  version: 6,
  owner: "Sabine Maaß",
  company: "Sabine Maaß Handelsagentur",
  email: "maasssabine@t-online.de",
  phone: "+49 172 214 50 66",

  /* Ordner, aus dem die Daten kommen.
     cloudUrl: Freigabe-Link (OneDrive / SharePoint / Dropbox) – funktioniert auf iPad, iPhone und Surface.
     localPath: nur zur Anzeige, z. B. "C:\\Users\\Sabine\\OneDrive\\Handelsagentur" */
  dataFolder: {
    cloudUrl: "",
    localPath: ""
  },

  /* Darstellung: "auto" folgt dem Gerät (hell/dunkel), sonst "light" oder "dark". */
  theme: "auto",

  /* Kalender: "apple" = Apple-Kalender (iPad/iPhone: Kalender-App, Surface: iCloud-Kalender), "outlook" = Outlook-Kalender */
  calendar: {
    mode: "apple",
    icloudUrl: "https://www.icloud.com/calendar/",
    /* Abo-Link für die Kalender-Spalte: in iCloud Kalender teilen → „Öffentlicher Kalender“ → Link (webcal://…) */
    icsUrl: ""
  },

  /* Outlook: "auto" nimmt auf iPad/iPhone die Outlook-App, in der Windows-App das Outlook-Programm
     (dort funktionieren IMAP-Konten wie T-Online), sonst Outlook im Web. */
  outlook: {
    mode: "auto",                       // auto | app | desktop | web
    webUrl: "https://outlook.office.com/mail/",
    calendarUrl: "https://outlook.office.com/calendar/",
    tonlineUrl: "https://email.t-online.de/"   // T-Online E-Mail Center (Web), läuft neben Outlook im Web
  },

  /* App4Sales Legacy (id815528148): auf iPad/iPhone die App, am Surface ein Web-Link (falls vorhanden). */
  app4sales: {
    appStoreUrl: "https://apps.apple.com/de/app/app4sales-legacy/id815528148",
    webUrl: "",
    shortcut: "App4Sales",   // iPad/iPhone: Kurzbefehl „App öffnen → App4Sales Legacy“
    appUrl: "",               // optional: eigener App-Link (URL-Schema), falls bekannt
    infoUrl: "https://www.app4sales.net/"
  },

  /* Marken. b2bUrl = Händler-/B2B-Shop, folderUrl = Ordner mit Preislisten, Katalogen usw. */
  brands: [
    { id: "lambert",   name: "Lambert",              tag: "Möbel & Wohnaccessoires",          scene: "assets/scenes/lambert.jpg", scenePos: "50% 52%", strong: false, logo: "assets/logos/lambert.png",   website: "https://lambert-home.de/",               b2bUrl: "", folderUrl: "", contact: "", notes: "", isNew: false },
    { id: "eichholtz", name: "Eichholtz",            tag: "Möbel, Leuchten & Accessoires",    scene: "assets/scenes/eichholtz.jpg", scenePos: "50% 50%", strong: true, logo: "assets/logos/eichholtz.png", website: "https://www.eichholtz.com/",             b2bUrl: "", folderUrl: "", contact: "", notes: "", isNew: false },
    { id: "rohleder",  name: "Rohleder",             tag: "Kissen, Plaids & Wohntextilien",   scene: "assets/scenes/rohleder.jpg", scenePos: "50% 50%", strong: false, logo: "assets/logos/rohleder.png",  website: "https://www.rohleder.com/",              b2bUrl: "", folderUrl: "", contact: "", notes: "", isNew: false },
    { id: "mojoo",     name: "Mojoo",                tag: "Skandinavische Wohnaccessoires",   scene: "assets/scenes/mojoo.jpg", scenePos: "50% 50%", strong: true, logo: "assets/logos/mojoo.png",     website: "https://mojooshop.com/",                 b2bUrl: "", folderUrl: "", contact: "", notes: "", isNew: false },
    { id: "collines",  name: "Collines de Provence", tag: "Raumdüfte & Naturkosmetik",        scene: "assets/scenes/collines.jpg", scenePos: "50% 0%", strong: false, logo: "assets/logos/collines.png",  website: "https://www.collinesdeprovence.com/",    b2bUrl: "", folderUrl: "", contact: "", notes: "", isNew: false },
    { id: "qult",      name: "Qult Design",          tag: "Farluce™ Dauerkerzen & Accessoires", scene: "assets/scenes/qult.jpg", scenePos: "50% 66%", strong: false, logo: "assets/logos/qult.svg",    website: "https://www.qult.de/",                   b2bUrl: "", folderUrl: "", contact: "", notes: "", isNew: false },
    { id: "missoni",   name: "Missoni Home",         tag: "Wohntextilien & Accessoires",      logo: "", website: "https://www.missoni.com/",               b2bUrl: "", folderUrl: "", contact: "", notes: "", isNew: true },
    { id: "adler",     name: "Jonathan Adler",       tag: "Keramik, Möbel & Wohnaccessoires", logo: "", website: "https://jonathanadler.com/",             b2bUrl: "https://jonathanadler.com/pages/wholesale", folderUrl: "", contact: "", notes: "", isNew: true },
    { id: "apparis",   name: "Apparis",              tag: "Faux Fur & Plaids",                logo: "", website: "https://www.apparis.com/",               b2bUrl: "", folderUrl: "", contact: "", notes: "", isNew: true },
    { id: "seletti",   name: "Seletti",              tag: "Design-Objekte & Leuchten",        logo: "", website: "https://www.seletti.com/",               b2bUrl: "", folderUrl: "", contact: "", notes: "", isNew: true },
    { id: "skogsberg", name: "Skogsberg & Smart",    tag: "Wohnaccessoires",                  logo: "", website: "https://www.skogsbergsmart.com/",        b2bUrl: "", folderUrl: "", contact: "", notes: "", isNew: true }
  ],

  /* Textvorlagen für neue E-Mails. {marke} und {name} werden ersetzt. */
  mailTemplates: [
    { id: "termin",   title: "Terminanfrage Kollektion", subject: "Vorstellung der neuen {marke}-Kollektion", body: "Guten Tag {name},\n\ngerne würde ich Ihnen die neue Kollektion von {marke} persönlich bei Ihnen vorstellen. Passt Ihnen ein Termin in den kommenden zwei Wochen?\n\nHerzliche Grüße\nSabine Maaß",
      subjectEn: "Presentation of the new {marke} collection", bodyEn: "Dear {name},\n\nI would be delighted to present the new {marke} collection to you in person. Would an appointment within the next two weeks suit you?\n\nKind regards\nSabine Maaß" },
    { id: "nachbest", title: "Nachbestellung",          subject: "Nachbestellung {marke}",                    body: "Guten Tag {name},\n\nanbei die Nachbestellung für {marke}:\n\n- \n\nBitte bestätigen Sie mir kurz den Liefertermin.\n\nHerzliche Grüße\nSabine Maaß",
      subjectEn: "Reorder {marke}", bodyEn: "Dear {name},\n\nplease find below the reorder for {marke}:\n\n- \n\nCould you kindly confirm the delivery date?\n\nKind regards\nSabine Maaß" },
    { id: "reklam",   title: "Reklamation",             subject: "Reklamation {marke}",                       body: "Guten Tag {name},\n\nzu folgender Lieferung von {marke} gibt es eine Reklamation:\n\nAuftrag / Lieferschein: \nArtikel: \nProblem: \n\nFotos anbei. Ich kümmere mich umgehend darum.\n\nHerzliche Grüße\nSabine Maaß",
      subjectEn: "Complaint {marke}", bodyEn: "Dear {name},\n\nwe have a complaint regarding the following {marke} delivery:\n\nOrder / delivery note: \nItem: \nIssue: \n\nPlease find photos attached. I would appreciate a quick solution.\n\nKind regards\nSabine Maaß" },
    { id: "frei",     title: "Leere E-Mail",            subject: "",                                          body: "", subjectEn: "", bodyEn: "" }
  ],

  /* Marken, deren Vorlagen immer auf Englisch sind */
  englishBrands: ["eichholtz"]
};
