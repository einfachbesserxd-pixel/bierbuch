# Bierbuch: Prototyp v2

Getränke erfassen, Standardgetränke (geschätzt) berechnen, Abende verwalten, Ziele setzen, Orte auf einer Karte zeigen und ein Widget anzeigen.
Alles läuft im Browser ohne Build-Schritt und ohne Abhängigkeiten. Die Daten liegen im localStorage dieses Geräts.

## Starten

```bash
npm test      # Berechnungslogik und Katalog, 65 Tests, Node 22
npm start     # statischer Server auf http://localhost:8080
```

- App: http://localhost:8080/index.html
- Widget: http://localhost:8080/widget.html?size=m (groß) oder `?size=s` (klein)

Über den Server öffnen, nicht per Doppelklick: ES-Module funktionieren über `file://` nicht.
Standortabfrage funktioniert nur über https oder localhost.

## Auf dem Handy nutzen

Die App läuft im Browser des Handys. Sie braucht keinen PC und keine Installation aus dem App Store.

Adresse nach der Veröffentlichung: **https://einfachbesserxd-pixel.github.io/bierbuch/**

1. **iPhone (Safari):** Adresse öffnen, unten auf das Teilen-Symbol tippen, dann „Zum Home-Bildschirm“.
2. **Android (Chrome):** Adresse öffnen, oben rechts auf die drei Punkte tippen, dann „Zum Startbildschirm hinzufügen“ oder „App installieren“.
3. Das Bierbuch-Symbol öffnet die App ab jetzt im Vollbild.

Deine Daten liegen auf dem Handy, nicht auf einem Server. Wer die App auf dem PC und auf dem Handy nutzt, hat dort zwei getrennte Datenbestände. Mit „Mehr → Daten → JSON exportieren“ und „JSON importieren“ kannst du sie übertragen.

Die Veröffentlichung: Das Repo muss öffentlich sein und GitHub Pages aktiviert, Quelle „Branch main, Ordner /(root)“. Unter Settings → General → Danger Zone → „Change visibility“ und unter Settings → Pages.

## Struktur

| Datei | Inhalt |
|---|---|
| `src/calc.js` | Reine Logik: Standardgetränke, Zeiträume, Abende, Tagessummen, Wochenlimit, Abzeichen, Bingo, Rückblicke, Orte und Projektion für die Karte, CSV |
| `src/katalog.js` | 19 Vorlagen für die Schnellauswahl (Bier, Wein, Sekt, Spirituosen, Cider, Mischgetränke) |
| `test/calc.test.js` | Tests für `calc.js` |
| `manifest.webmanifest`, `icon.svg` | Web-App-Manifest: App-Symbol auf dem Home-Bildschirm, Start im Vollbild |
| `test/katalog.test.js` | Prüft, dass jede Vorlage gültig ist und Namen je Kategorie eindeutig sind |
| `index.html`, `styles.css`, `app.js` | App: Heute, Abende, Auswertung, Ziele, Mehr |
| `widget.html` | Widget als eigene Seite, liest dieselben Daten |
| `docs/datenmodell.md` | Datenmodell der ersten Version (Version 2 steht unten) |

## Datenmodell (Version 2)

Gespeichert unter dem Schlüssel `bierbuch.v2`. Version-1-Daten (`bierbuch.v1`) werden beim ersten Start übernommen.

- **Getränk** `drinks[]`: `id, session, name, category, brand, style, abv, ml, price, place, at, rating, note, photo, blind`
- **Eigenes Getränk** `customs[]`: Vorlage mit `name, category, brand, style, abv, ml`
- **Ort** `places[]`: `id, name`, optional `lat, lon` (auf etwa 110 m gerundet, nur nach Klick auf „Standort setzen“)
- **Wunsch** `wishes[]`: `id, name, brand, style, done`
- **Abend-Einstellungen** `sessionMeta{ [sessionId]: { title, guests, motto, playlist, water, revealed } }`
- **Wochenlimit** `challenge`: `{ limitStd }` oder `null`

Ein Abend ist ein Wert `session` an jedem Getränk. Neue Einträge hängen sich an einen Abend an, wenn sie innerhalb von 6 Stunden vor oder nach ihm liegen. Sonst beginnt ein neuer Abend. Abende lassen sich zusammenführen, indem alle Einträge auf eine ID gesetzt werden.

## Berechnung

- Reiner Alkohol in Gramm: `ml × (% vol / 100) × 0,789 g/ml`. Ein Standardgetränk sind 10 g.
- Alle Werte sind Schätzungen und so gekennzeichnet.
- Woche beginnt am Montag, Zeiträume in Ortszeit.
- Vormonatsvergleich: gleicher Zeitraum im Vormonat, am Monatsende begrenzt.
- Wochenlimit-Stufen: unter 80 % (ok), ab 80 % (nah dran), ab 100 % (erreicht). Die App wertet nicht.
- Abzeichen: Erster Eintrag, Vielfalt (10 verschiedene Biere), Stammgast (5 Abende), Entdecker (3 Orte), Kritiker (20 Bewertungen), Wunscherfüller (3 Wünsche erledigt).
- Abend-Bingo: 9 Aufgaben, z. B. neuer Stil, neue Brauerei, Wasser-Pause, Blindprobe. „Neu“ heißt: nicht in früheren Abenden vorgekommen.
- Ortskarte: Punkte liegen mit cos(Breite) gestreckt auf einem Rechteck, Norden oben. Keine Kartenkacheln, also keine Daten an Dritte.

## Was die App kann

- **Heute:** Live-Block für den laufenden Abend mit Summe, Zeit seit dem letzten Getränk, Wasser-Zähler mit Hinweis nach 60 Minuten und dem Abend-Bingo. Wochenlimit-Fortschritt. Schnellwiederholung der letzten vier verschiedenen Getränke.
- **Erfassen (Plus-Knopf):** Schnellauswahl aus dem Katalog, dann Kategorie, Name, Marke, Stil, % vol, Menge, Preis, Ort, Zeitpunkt, Sterne, Notiz, Foto, Blindprobe, Abend-Zuordnung, Vorlage aus eigenen Getränken. Live-Vorschau der Standardgetränke.
- **Blindprobe:** Namen, Marke und Stil bleiben verborgen, bis der Abend aufgelöst wird.
- **Bearbeiten:** jeder Eintrag kann geändert oder gelöscht werden. Das Formular ist derselbe Dialog wie beim Erfassen.
- **Abende:** neueste zuerst, Suche und Ort-Filter, Filter nach Zeitraum (Von/Bis) und Mindestbewertung, Titel, Motto, Gäste und Playlist-Link (nur https), Zusammenführen mehrerer Abende, Abend trennen ab einem Getränk, Einträge bearbeiten und löschen. Rückblick je Abend als PNG.
- **Auswertung:** Heute, Woche, Monat. Balkendiagramm der letzten 7 Tage. Vergleich mit dem Vormonat, Abend mit den meisten Einträgen, Lieblingsstil, Lieblingsbrauerei, Ø Bewertung, Anzahl verschiedener Biere.
- **Ortskarte:** Orte mit Standort als Punkte, Größe nach Anzahl Getränke. Darunter eine Liste mit Getränken und Abenden je Ort. Standardmäßig eine Schemakarte ohne Fremdzugriff. Auf Klick lädt „Straßenkarte laden“ OpenStreetMap-Kacheln; dabei erfährt OpenStreetMap IP-Adresse und Ausschnitt, die Standorte werden nicht gesendet.
- **Wochen-Rückblick:** Woche von Montag bis Sonntag, Vergleich mit der Vorwoche, aktivster Tag, Abende, Lieblingsort. Als PNG speichern.
- **Jahresrückblick:** Kennzahlen pro Kalenderjahr mit Lieblingsstil, Lieblingsbrauerei und -ort, längstem Abend, neuen Bieren, bester Stil-Bewertung und stärkstem Monat. Als PNG (1080 × 1350) speichern. Der Ort ist im Bild nur mit Haken sichtbar.
- **Ziele:** Wochenlimit setzen, Wunschliste (erfassen, erledigt, löschen), Abzeichen mit Fortschritt.
- **Mehr:** Orte verwalten und einen Standort setzen, eigene Getränke verwalten, Export und Import (JSON komplett, CSV für Tabellen mit Semikolon), alles löschen.
- **Widget:** große Variante mit Abend, Wochenlimit und nächstem Abzeichen; kleine Variante nur mit Abend. Aktualisiert sich jede Minute und beim Zurückkehren in den Tab.
- **Als App installieren:** Über den Browser auf den Home-Bildschirm legen. Die App startet dann im Vollbild mit eigenem Symbol. Das ist kein Widget.
- **Mischgetränke:** Eigene Mischungen aus Zutaten, Angabe in ml oder in Anteil %, mit Gesamtmenge. Beim Eintragen lässt sich die Zusammensetzung für den Abend anpassen, Menge und Alkohol werden neu berechnet.
- **Bibliothek:** Alles, was du je getrunken hast, plus Vorlagen und Mischungen. Sortierbar nach Zuletzt, Häufigkeit, Name oder Bewertung, mit Suche und Kategorie. „Nochmal“ trägt ein Getränk mit Zutaten wieder ein.
- **Bierglas:** Auf Heute füllt sich ein Glas mit jedem Standardgetränk (Richtwert 4). Ein- und ausschaltbar unter Mehr → Darstellung.
- **Designs freischalten:** Unter Ziele wählbar. Standard ist frei. Freischaltung nach Anzahl erfasster Getränke: Weizen-Abend ab 10, Hopfengrün ab 25, Stout ab 50, Nachtlokal ab 100. Eine Freischaltung erscheint als Hinweis. Die Wahl bleibt gespeichert.
- **Flaschenscan:** Plus-Knopf → Scannen. Mit der Kamera liest die App einen EAN-Code. Wo der Browser BarcodeDetector kennt, wird das genutzt, sonst die mitgelieferte Erkennung unter `vendor/` (Quagga2, MIT). Ohne Kamera-Freigabe oder Scanner-Fehler bleibt die Nummer von Hand eingeben. Die Nummer geht an Open Food Facts, sonst nichts. Name, Marke, Kategorie und Menge werden übernommen. % vol bleibt leer und muss eingetragen werden, weil die Datenbank es nicht zuverlässig liefert.
- **Installierbar:** Web-App-Manifest, Symbol auf dem Home-Bildschirm.
- **Design:** Bieretikett-Karten mit innerer Linie, Serif für Zahlen und Titel, Gold als Akzent, Bottom-Navigation mit Plus-Knopf. Hell- und Dunkelmodus. Bottom-Sheets auf dem Handy, Animationen aus bei „reduzierte Bewegung“.

## Geprüft

- 65 Unit-Tests für Berechnung, Katalog, EAN-Prüfziffer und Produktdaten, grün.
- Ende-zu-Ende im Browser (Chromium): Erfassen über die Schnellauswahl, Abende, Blindprobe, Wasser-Zähler, Bingo, Motto und Playlist, Rückblicke, Ortskarte mit simuliertem Standort, Widget groß und klein.
- Handy-Breite 360 und 390 px: kein horizontales Überlaufen, keine Fehler in der Konsole.
- Dunkelmodus: Heute, Abend-Karte und Auswertung gesichtet.

## Was fehlt

- **Echtes Home-Bildschirm-Widget** (iOS und Android) braucht eine native App. Das Widget hier ist eine Webseite. Sie lässt sich als Lesezeichen oder über den Browser auf den Startbildschirm legen, ist aber keine OS-Kachel.
- **Synchronisation** über mehrere Geräte. Derzeit nur localStorage. Fotos verbrauchen Speicher (verkleinert auf 480 px, etwa 40 bis 60 KB je Foto); bei vielen Fotos wird das Limit des Browsers erreicht.
- **Straßenkarte ungeprüft gegen Live-Kacheln:** Die Kacheln sind eingebunden, aber in der Testumgebung nicht erreichbar. Ich habe nur das DOM geprüft, nicht das Bild.
- **Standort auf dem Gerät nicht geprüft:** die Abfrage ist mit simuliertem Standort getestet, nicht mit echtem GPS.
- **Gäste als Personen:** Gäste sind Freitext pro Abend, nicht verknüpfbar.
- **Party-Funktionen** wie gemeinsamer Abend mit Code, Anwesenheit der Gäste und Runden-Zähler sind nur als Ideen beschrieben.
- **Challenges** außer dem Wochenlimit (z. B. Wasser-Ziele, Anzahl alkoholfreier Tage) fehlen.
- **Flaschenscan** ist nur mit Test-Stubs geprüft. Die Kamera und die Open-Food-Facts-Antwort im echten Betrieb sind nicht getestet.
- **Datenschutz-Schalter** und Freigabe-Optionen fehlen; alles bleibt lokal.
- **Barrierefreiheit** nur grob geprüft (Labels, Fokus, Kontraste). Kein Screenreader-Test.
- **Home-Bildschirm-Widget** ist mit Web-Technik nicht möglich. Die App lässt sich als Symbol installieren, ein Widget braucht eine native App.
- **Offline-Betrieb:** kein Service Worker, die App braucht eine Verbindung zum Server, außer die Seite ist schon geladen.
- **Abend trennen** arbeitet minutengenau. Getränke mit derselben Uhrzeit bleiben zusammen.

## Nächste Schritte

1. Datenhaltung entscheiden: lokal bleiben oder Konto mit Synchronisation. Bevor es Konten gibt, das Datenmodell mit Migrationen absichern.
2. Fotos in IndexedDB statt localStorage auslagern, damit das Speicherlimit nicht eng wird.
3. Abend trennen und Gäste als wiederverwendbare Personen anlegen.
4. Native Widgets (iOS, Android) planen, sobald es eine native App gibt. Die Logik in `src/calc.js` ist dafür ohne DOM geschrieben und lässt sich übernehmen.
5. Barrierefreiheit mit einem Screenreader prüfen, dann Feinschliff auf kleinen Geräten.
6. Standort auf einem echten Handy prüfen.
