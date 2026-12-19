# Maaß Büro – Netlify-Fassung

App für Sabine Maaß Handelsagentur auf iPad/iPhone (Home-Bildschirm) mit Anmeldung und eigenem Posteingang.

- `web/` – die App (wird mit `node werkzeug/aktualisieren.mjs <App-Ordner>` aus der Hauptfassung übernommen)
- `netlify/edge-functions/anmeldung.js` – Anmeldefenster vor allem (kostenlos, ohne Netlify Pro)
- `netlify/functions/mail.mjs` – Mail-Brücke: iCloud + T-Online per IMAP/SMTP, gleiche Funktionen wie der Posteingang der Windows-App
- Konten liegen im Netlify-Blob-Speicher, die Passwörter dort zusätzlich verschlüsselt (AES-256-GCM)

## Einstellungen bei Netlify (Environment variables)

| Name | Inhalt |
|---|---|
| `MAASS_BENUTZER` | Benutzername fürs Anmeldefenster |
| `MAASS_PASSWORT` | Passwort fürs Anmeldefenster (mind. 10 Zeichen) |
| `MAASS_GEHEIMNIS` | zufälliger Schlüssel (mind. 16 Zeichen), nie ändern – sonst müssen die Mail-Konten neu verbunden werden |

Passwort ändern = alle Geräte werden abgemeldet. Nach jeder Änderung: Deploys → „Trigger deploy“.
