# insta-user – Instagram-Userscripts

Drei Userscripts, die instagram.com im Browser angenehmer machen – am Computer, mit **Firefox auf Android** und mit **Safari auf iPad/iPhone**.

| Script | Was es macht | Installieren |
|---|---|---|
| **Instagram Vollbild-Feed** | Beiträge einzeln im Vollbild in größter Auflösung, TikTok-artig von Beitrag zu Beitrag scrollen oder wischen | [instagram-vollbild.user.js](https://raw.githubusercontent.com/Intertwined4/insta-user/main/instagram-vollbild.user.js) |
| **Instagram Original-Download** | Download-Knopf neben „Speichern“: aktuelles Bild oder alle Bilder eines Karussells in Originalgröße, Videos als .mp4, auch Stories | [instagram-original-download.user.js](https://raw.githubusercontent.com/Intertwined4/insta-user/main/instagram-original-download.user.js) |
| **Instagram Breit** | Nutzt breite Bildschirme besser: breiterer Feed, mehr Spalten im Profil-Raster, Vorschläge-Spalte weg | [instagram-breit.user.js](https://raw.githubusercontent.com/Intertwined4/insta-user/main/instagram-breit.user.js) |

## Installation

Du brauchst einen Userscript-Manager:

| Gerät | Manager |
|---|---|
| Computer (Chrome, Firefox, Edge, Safari) | Tampermonkey oder Violentmonkey |
| Firefox auf Android | Violentmonkey oder Tampermonkey (Firefox-Add-on) |
| Safari auf iPad/iPhone | App **Userscripts** (kostenlos) oder **Tampermonkey** (App Store) |

Dann den Installations-Link aus der Tabelle oben antippen:

- **Tampermonkey / Violentmonkey:** Der Manager öffnet von selbst eine Seite mit „Installieren“.
- **Safari mit „Userscripts“:** Link öffnen, dann in der Adressleiste das Erweiterungs-Symbol (Puzzleteil) → **Userscripts** antippen. Dort erscheint ein Hinweis zum Installieren.

Updates: Die Scripts enthalten Update-Adressen, Tampermonkey und Violentmonkey holen neue Versionen automatisch. In der Safari-App „Userscripts“ ist die automatische Update-Prüfung derzeit eingeschränkt – bei einer neuen Version den Link einfach noch einmal öffnen und neu installieren.

## Bedienung

### Vollbild-Feed
- Öffnen: Knopf **▶ Vollbild** (Computer: oben rechts, Handy: unten rechts) oder **Alt+V**.
- Bei einem bestimmten Beitrag starten: am Computer **Alt+Klick** auf eine Kachel, auf Touch-Geräten den kleinen **▶** oben links auf der Kachel antippen.
- **Computer:** Mausrad oder ↑ ↓ = Beitrag wechseln, ← → = Bilder im Karussell, M = Ton, D = herunterladen, O = auf Instagram öffnen, Esc = schließen.
- **Touch:** hoch/runter wischen = Beitrag wechseln, seitlich wischen = Karussell, Video antippen = Pause.
- Neue Beiträge werden automatisch nachgeladen, wenn du ans Ende kommst.

### Original-Download
- Jeder Beitrag – im Feed, im Popup und auf der Beitragsseite: **⬇** links neben „Speichern“ (Lesezeichen). Bei Karussells: „Dieses Bild“, „Alle“ oder einzeln per Nummer.
- Profil-/Explore-Raster: **⬇** oben rechts auf jeder Kachel (Computer: beim Überfahren, Touch: immer sichtbar).
- Stories: runder **⬇** unten rechts.
- **iPad/iPhone:** Nach dem Laden erscheint unten ein blauer Knopf **„tippen zum Sichern“**. Er öffnet das Teilen-Menü mit **Bild sichern / Video sichern** (landet in Fotos) oder **In Dateien sichern**.
- Dateinamen: `benutzer_JJJJ-MM-TT_kürzel_N.jpg` bzw. `.mp4`

### Breit
- Wirkt nur auf Bildschirmen ab 1000 px Breite (Computer, iPad quer). Auf dem Handy und dem iPad hochkant bleibt Instagram unverändert.
- Einstellungen: im Menü des Userscript-Managers – oder, wo es kein Menü gibt (Safari „Userscripts“) und auf Touch-Geräten, über den kleinen **⚙** unten links.
- Am Computer schaltet **Alt+W** alles an/aus.

## Gut zu wissen

- Die Scripts nutzen deine bestehende Instagram-Anmeldung und Instagrams eigene Web-Schnittstelle, um die größte Bildversion zu finden. Es werden keine Daten an Dritte geschickt.
- „Originalgröße“ heißt: die größte Version, die Instagram ausliefert (meist 1080 px, manchmal 1440 px Breite). Größere Originale speichert Instagram nicht.
- Instagram ändert seine Seite regelmäßig. Wenn etwas nicht mehr geht, bitte ein [Issue](https://github.com/Intertwined4/insta-user/issues) anlegen, am besten mit Screenshot und Gerät/Browser.
- Heruntergeladene Inhalte sind urheberrechtlich geschützt – für den privaten Gebrauch in Ordnung, zum Weiterveröffentlichen braucht es die Erlaubnis der Urheber.

## Entwicklung

Nach einer Änderung an einem Script die Versionsnummer (`@version`) erhöhen und die Update-Dateien neu erzeugen:

```
node tools/make-meta.js
```

Das schreibt zu jeder `*.user.js` eine `*.meta.js` mit dem Kopf des Scripts. Die Manager prüfen über diese kleine Datei, ob es eine neue Version gibt.

## Lizenz

MIT – siehe [LICENSE](LICENSE).
