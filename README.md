# Kungfu Gang Silvester 🐼🎆

Planungsseite für Silvester 2026/27 und die Tage danach (31.12. bis 03.01.):
Programmideen sammeln und abstimmen, Tagesplan, Essensplan mit Rezepten, Einkaufsliste und Kostenaufteilung.

- Läuft auf GitHub Pages: `https://lightcatcher-77.github.io/kungfu-silvester/`
- Zugang nur über den geheimen Gruppen-Link (`?g=<code>`)
- Daten in Firebase Firestore, Konfiguration in `js/firebase-config.js`, Regeln in `firestore.rules`
- Ohne Firebase-Konfiguration läuft die Seite im Demo-Modus (Daten nur im eigenen Browser)

Kein Build-Schritt: einfach HTML, CSS und JavaScript-Module. Lokal testen mit `python3 -m http.server`.

Alle Grafiken (Panda, Bambus) sind eigene Zeichnungen. Icons von [Lucide](https://lucide.dev) (ISC-Lizenz).

## Kalender-Abo (live)

`.github/workflows/kalender-abo.yml` erzeugt einmal am Tag aus Firestore die Kalenderdateien unter `ics/<geheimer-ordner>/` (eine pro Person plus `alle.ics`).
Einmalig einrichten: Repo → Settings → Secrets and variables → Actions → New repository secret, Name `KS_GROUP`, Wert = Gruppen-Code (der Teil hinter `?g=` im geheimen Link).
Der Ordnername ist ein Hash des Gruppen-Codes; die Dateien liegen im öffentlichen Repo und sind nur über diesen langen Link erreichbar.

## Cache

Vor jedem Commit `node scripts/cache-bust.mjs` ausführen. Es schreibt Inhalts-Hashes in die Import-Map von `index.html`, damit Handys Änderungen sofort sehen.
