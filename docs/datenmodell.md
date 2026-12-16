# Bierbuch: Datenmodell und Screens (Schritt 1)

## Entitäten

**Getränk** (`Drink`), ein erfasster Eintrag
| Feld | Typ | Hinweis |
|---|---|---|
| `id` | string | eindeutig |
| `name` | string | Pflicht |
| `category` | `Bier` \| `Wein` \| `Sekt` \| `Spirituose` \| `Cider` \| `Mischgetränk` | Pflicht |
| `brand` | string | Marke oder Brauerei |
| `style` | string | z. B. Pils, IPA, Stout |
| `abv` | number | % vol, 0 bis 80 |
| `ml` | number | aus Preset (0,33 l, 0,5 l, Glas, Shot) oder frei |
| `price` | number \| null | Euro |
| `place` | string | Ort, später Verweis auf Entität `Ort` |
| `at` | ISO-Zeitstempel | Zeitpunkt des Konsums |
| `rating` | 1–5 \| null | Sterne |
| `photo` | – | noch nicht umgesetzt |
| `note` | string | Freitext |

**Eigenes Getränk** (`Custom`), Vorlage zur Wiederverwendung
Enthält `name, category, brand, style, abv, ml`. Ohne `at`, `rating`, `price`, `note`.

**Abend** (`Session`), abgeleitet, nicht gespeichert
Alle Getränke, deren Abstand zueinander höchstens 6 Stunden beträgt. Enthält `start`, `end`, `drinks`, `places`, `totals`.
Später soll der Abend als eigene Entität gespeichert werden (für Bearbeiten, Zusammenführen und Gäste).

**Geplant, nicht im Prototyp**
- `Ort`: `{ id, name, lat?, lng? }`
- `Gast` (Abend-Zuordnung)
- `Wunsch`: `{ id, name, brand, style, note }`
- `Meilenstein` / `Abzeichen`: regelbasiert, aus Historie berechnet
- `Challenge`: `{ id, type: 'wochenlimit', limitStd, from, to }`

## Screens

1. **Erfassen**: Schnellwiederholung (letzte 4 verschiedenen Getränke, ein Tap), Formular, Eigene Getränke als Vorlage, Live-Vorschau der Standardgetränke.
2. **Übersicht**: Heute, Woche, Monat (Standardgetränke, Anzahl, Liter), Vergleich zum Vormonat im gleichen Zeitraum, Lieblingsstil, Lieblingsbrauerei, Ø Bewertung, Anzahl verschiedener Biere, Daten (Export, Import, Löschen).
3. **Abende**: chronologische Liste (neueste zuerst), Suche, Summen pro Abend, Eintrag löschen.
4. **Später**: Abend-Detail und -Bearbeitung, Zusammenführen, Eigene Getränke verwalten, Wunschliste, Orte, Meilensteine, Challenges, Einstellungen.

## Design-Richtung

- Papiertöne (Bierdeckel), Akzente aus dem Bier: Bernstein, Stout-Schwarz, Hopfengrün.
- Serif (Fraunces) für Überschriften, nüchterne Grotesk (Archivo) für Zahlen.
- Liniensymbole, keine Emojis, keine Verläufe.
- Hell- und Dunkelmodus, beide manuell ausgearbeitet.
