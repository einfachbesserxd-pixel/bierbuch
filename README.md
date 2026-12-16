# Bierbuch: Prototyp v2

Getränke erfassen, Standardgetränke (geschätzt) berechnen, Abende verwalten, Ziele setzen und ein Widget anzeigen.
Alles läuft im Browser ohne Build-Schritt. Die Daten liegen im localStorage dieses Geräts.

## Starten

```bash
npm test      # Berechnungslogik, 33 Tests, Node 22, keine Abhängigkeiten
npm start     # statischer Server auf http://localhost:8080
```

- App: http://localhost:8080/index.html
- Widget: http://localhost:8080/widget.html?size=m (groß) oder `?size=s` (klein)

Über den Server öffnen, nicht per Doppelklick: ES-Module funktionieren über `file://` nicht.

## Struktur

| Datei | Inhalt |
|---|---|
| `src/calc.js` | Reine Logik: Standardgetränke, Zeiträume, Abende (IDs), Tagessummen, Wochenlimit, Abzeichen, CSV |
| `test/calc.test.js` | 33 Tests für `calc.js` |
| `index.html`, `styles.css`, `app.js` | App: Heute, Abende, Auswertung, Ziele, Mehr |
| `widget.html` | Widget als eigene Seite, liest dieselben Daten |
| `docs/datenmodell.md` | Datenmodell der ersten Version (Version 2 ist unten beschrieben) |

## Datenmodell (Version 2)

Gespeichert unter dem Schlüssel `bierbuch.v2`. Version-1-Daten (`bierbuch.v1`) werden beim ersten Start übernommen.

- **Getränk** `drinks[]`: `id, session, name, category, brand, style, abv, ml, price, place, at, rating, note, photo`
- **Eigenes Getränk** `customs[]`: Vorlage mit `name, category, brand, style, abv, ml`
- **Ort** `places[]`: `id, name`
- **Wunsch** `wishes[]`: `id, name, brand, style, done`
- **Abend-Titel und Gäste** `sessionMeta{ [sessionId]: { title, guests } }`
- **Wochenlimit** `challenge`: `{ limitStd }` oder `null`

Ein Abend ist ein Wert `session` an jedem Getränk. Neue Einträge hängen sich an einen Abend an, wenn sie innerhalb von 6 Stunden vor oder nach ihm liegen. Sonst beginnt ein neuer Abend. Abende lassen sich zusammenführen, indem alle Einträge auf eine ID gesetzt werden.

## Berechnung

- Reiner Alkohol in Gramm: `ml × (% vol / 100) × 0,789 g/ml`. Ein Standardgetränk sind 10 g.
- Alle Werte sind Schätzungen und so gekennzeichnet.
- Woche beginnt am Montag, Zeiträume in Ortszeit.
- Vormonatsvergleich: gleicher Zeitraum im Vormonat, am Monatsende begrenzt.
- Wochenlimit-Stufen: unter 80 % (ok), ab 80 % (nah dran), ab 100 % (erreicht). Die App wertet nicht.
- Abzeichen: Erster Eintrag, Vielfalt (10 verschiedene Biere), Stammgast (5 Abende), Entdecker (3 Orte), Kritiker (20 Bewertungen), Wunscherfüller (3 Wünsche erledigt).

## Was die App kann

- **Heute:** Live-Block für den laufenden Abend mit Summe, Zeit seit dem letzten Getränk und Wasser-Erinnerung nach 60 Minuten. Wochenlimit-Fortschritt. Schnellwiederholung der letzten vier verschiedenen Getränke.
- **Erfassen (Plus-Knopf):** Kategorie, Name, Marke, Stil, % vol, Menge, Preis, Ort, Zeitpunkt, Sterne, Notiz, Foto, Abend-Zuordnung, Vorlage aus eigenen Getränken. Live-Vorschau der Standardgetränke.
- **Bearbeiten:** jeder Eintrag kann geändert oder gelöscht werden. Das Formular ist derselbe Dialog wie beim Erfassen.
- **Abende:** neueste zuerst, Suche und Ort-Filter, Titel und Gäste, Zusammenführen mehrerer Abende, Einträge bearbeiten und löschen.
- **Auswertung:** Heute, Woche, Monat. Balkendiagramm der letzten 7 Tage. Vergleich mit dem Vormonat, Abend mit den meisten Einträgen, Lieblingsstil, Lieblingsbrauerei, Ø Bewertung, Anzahl verschiedener Biere.
- **Jahresrückblick** (in Auswertung): Kennzahlen pro Kalenderjahr mit Lieblingsstil, Lieblingsbrauerei und -ort, längstem Abend, neuen Bieren, bester Stil-Bewertung und stärkstem Monat. Als PNG (1080 × 1350) speichern. Der Ort ist im Bild nur mit Haken sichtbar.
- **Ziele:** Wochenlimit setzen, Wunschliste (erfassen, erledigt, löschen), Abzeichen mit Fortschritt.
- **Mehr:** Orte verwalten, eigene Getränke verwalten, Export und Import (JSON komplett, CSV für Tabellen mit Semikolon), alles löschen.
- **Widget:** große Variante mit Abend, Wochenlimit und nächstem Abzeichen; kleine Variante nur mit Abend. Aktualisiert sich jede Minute und beim Zurückkehren in den Tab.
- **Design:** Bieretikett-Karten mit innerer Linie, Serif für Zahlen und Titel, Malz- und Hopfenfarben, Bottom-Navigation mit Plus-Knopf, Hell- und Dunkelmodus, Animationen aus bei „reduzierte Bewegung“.

## Geprüft

- 33 Unit-Tests für die Berechnung, grün.
- Ende-zu-Ende im Browser (Chromium, mobile Breite): Erfassen, Abend über drei Tage, Zusammenführen, Bearbeiten, Titel und Gäste, Limit, Wunsch bis Erfassen, Foto, Diagramm, Ort, Widget groß und klein. Keine Fehler in der Konsole.

## Was fehlt

- **Echtes Home-Bildschirm-Widget** (iOS und Android) braucht eine native App. Das Widget hier ist eine Webseite. Sie lässt sich als Lesezeichen oder über den Browser auf den Startbildschirm legen, ist aber keine OS-Kachel.
- **Synchronisation** über mehrere Geräte. Derzeit nur localStorage. Fotos verbrauchen Speicher (verkleinert auf 480 px, etwa 40 bis 60 KB je Foto); bei vielen Fotos wird das Limit des Browsers erreicht.
- **Gäste-Liste als Personen:** Gäste sind Freitext pro Abend, nicht verknüpfbar.
- **Orte mit Standort** (Karte, Geo-Daten) fehlen.
- **Filter** in der Abend-Historie nach Datum und Bewertung fehlen; derzeit Textsuche und Ort.
- **Abend trennen** ist nicht umgesetzt (nur zusammenführen).
- **Challenges** außer dem Wochenlimit (z. B. Wasser-Ziele, Anzahl alkoholfreier Tage) fehlen.
- **Datenschutz-Schalter** und Freigabe-Optionen fehlen; alles bleibt lokal.
- **Barrierefreiheit** nur grob geprüft (Labels, Fokus, Kontraste). Kein Screenreader-Test.
- **Weitere Plattformen:** kein Installationspaket, kein Service Worker für Offline-Betrieb.

## Nächste Schritte

1. Datenhaltung entscheiden: lokal bleiben oder Konto mit Synchronisation. Bevor es Konten gibt, das Datenmodell mit Migrationen absichern.
2. Fotos in IndexedDB statt localStorage auslagern, damit das Speicherlimit nicht eng wird.
3. Abend trennen und Gäste als wiederverwendbare Personen anlegen.
4. Native Widgets (iOS, Android) planen, sobald es eine native App gibt. Die Logik in `src/calc.js` ist dafür ohne DOM geschrieben und lässt sich übernehmen.
5. Barrierefreiheit mit einem Screenreader prüfen, dann Feinschliff auf kleinen Geräten.
