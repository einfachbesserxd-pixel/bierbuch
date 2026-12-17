import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../src/calc.js';

const near = (actual, expected, eps = 0.01) =>
  assert.ok(Math.abs(actual - expected) < eps, `erwartet ${expected}, erhalten ${actual}`);

const drink = (overrides = {}) => ({
  id: 'x',
  name: 'Helles',
  category: 'Bier',
  brand: 'Brauerei A',
  style: 'Helles',
  abv: 5,
  ml: 500,
  place: '',
  at: new Date(2026, 11, 10, 20, 0).toISOString(),
  rating: null,
  note: '',
  ...overrides,
});

test('reiner Alkohol: 500 ml à 5 % ≈ 19,7 g', () => {
  near(c.pureAlcoholGrams(500, 5), 19.725, 0.001);
});

test('0,5 l Bier mit 5 % ≈ 1,97 Standardgetränke', () => {
  near(c.standardDrinks(500, 5), 1.9725, 0.001);
});

test('Shot 2 cl mit 40 % ≈ 0,63 Standardgetränke', () => {
  near(c.standardDrinks(c.VOLUME_PRESETS.Shot, 40), 0.6312, 0.001);
});

test('alkoholfrei ergibt 0 Standardgetränke', () => {
  assert.equal(c.standardDrinks(500, 0), 0);
});

test('negative oder nicht endliche Werte werfen einen Fehler', () => {
  assert.throws(() => c.pureAlcoholGrams(-1, 5), RangeError);
  assert.throws(() => c.standardDrinks(500, NaN), RangeError);
});

test('totals summiert Anzahl, Milliliter und Standardgetränke', () => {
  const t = c.totals([drink({ ml: 500, abv: 5 }), drink({ ml: 330, abv: 5 })]);
  assert.equal(t.count, 2);
  assert.equal(t.ml, 830);
  near(t.standard, 1.9725 + 1.30185, 0.001);
});

test('validateDrink: gültiger Eintrag ohne Fehler', () => {
  assert.deepEqual(c.validateDrink(drink()), []);
});

test('validateDrink: meldet fehlende Name, Menge, Prozent, Sterne', () => {
  const errs = c.validateDrink(drink({ name: '  ', ml: 0, abv: 120, rating: 7 }));
  assert.equal(errs.length, 4);
});

test('validateDrink: NaN bei Prozent ist ungültig', () => {
  assert.ok(c.validateDrink(drink({ abv: NaN })).length > 0);
});

test('Woche beginnt am Montag', () => {
  const wed = new Date(2026, 11, 16, 12); // Mittwoch
  const { from, to } = c.periodBounds(wed, 'week');
  assert.equal(from, new Date(2026, 11, 14).getTime());
  assert.equal(to, new Date(2026, 11, 21).getTime());
});

test('Tageszeitraum endet um Mitternacht', () => {
  const { from, to } = c.periodBounds(new Date(2026, 11, 16, 12), 'today');
  assert.equal(from, new Date(2026, 11, 16).getTime());
  assert.equal(to, new Date(2026, 11, 17).getTime());
});

test('Monat: Vormonat wird bis zur gleichen Stelle verglichen', () => {
  const now = new Date(2026, 2, 10, 15); // 10. März
  const { from, to } = c.previousMonthComparable(now);
  assert.equal(from, new Date(2026, 1, 1).getTime());
  assert.equal(to, new Date(2026, 1, 10, 15).getTime());
});

test('Vormonatsvergleich wird am Monatsende auf den Vormonat begrenzt', () => {
  const now = new Date(2026, 2, 31, 12); // 31. März
  const { to } = c.previousMonthComparable(now);
  assert.equal(to, new Date(2026, 2, 1).getTime()); // Ende Februar
});

test('inRange ist untere Grenze inklusive, obere exklusive', () => {
  const from = new Date(2026, 11, 1).getTime();
  const to = new Date(2026, 11, 2).getTime();
  const list = [
    drink({ at: new Date(2026, 11, 1, 0, 0).toISOString() }),
    drink({ at: new Date(2026, 11, 2, 0, 0).toISOString() }),
  ];
  assert.equal(c.inRange(list, { from, to }).length, 1);
});

test('summarize: Lieblingsstil, Brauerei, Ø Bewertung, verschiedene Biere', () => {
  const list = [
    drink({ name: 'Pils', style: 'Pils', brand: 'A', rating: 4 }),
    drink({ name: 'Pils', style: 'Pils', brand: 'A', rating: 5 }),
    drink({ name: 'Stout', style: 'Stout', brand: 'B', rating: null }),
    drink({ name: ' pils ', style: 'Pils', brand: 'a' }),
  ];
  const s = c.summarize(list);
  assert.equal(s.favoriteStyle.key, 'Pils');
  assert.equal(s.favoriteStyle.count, 3);
  assert.equal(s.favoriteBrewery.key, 'A');
  near(s.avgRating, 4.5, 0.0001);
  assert.equal(s.distinctBeers, 2);
});

test('summarize: Ø Bewertung ist null ohne Bewertungen', () => {
  assert.equal(c.summarize([drink()]).avgRating, null);
});

test('Abende: Lücke von mehr als 6 Stunden trennt zwei Abende', () => {
  const list = [
    drink({ at: new Date(2026, 11, 10, 20, 0).toISOString() }),
    drink({ at: new Date(2026, 11, 11, 1, 30).toISOString() }), // 5,5 h später, gleicher Abend
    drink({ at: new Date(2026, 11, 11, 14, 0).toISOString() }), // am nächsten Tag
  ];
  const sessions = c.groupSessions(list);
  assert.equal(sessions.length, 2);
  assert.equal(sessions[0].drinks.length, 2);
  assert.equal(sessions[1].drinks.length, 1);
});

test('Abende: Start, Ende und Orte je Abend', () => {
  const list = [
    drink({ at: new Date(2026, 11, 10, 20, 0).toISOString(), place: 'Kneipe' }),
    drink({ at: new Date(2026, 11, 10, 23, 0).toISOString(), place: 'Kneipe' }),
    drink({ at: new Date(2026, 11, 10, 23, 40).toISOString(), place: 'Garten' }),
  ];
  const [s] = c.groupSessions(list);
  assert.equal(s.start, Date.parse(list[0].at));
  assert.equal(s.end, Date.parse(list[2].at));
  assert.deepEqual(s.places, ['Kneipe', 'Garten']);
});

test('Abende: leere Liste ergibt keine Abende', () => {
  assert.deepEqual(c.groupSessions([]), []);
});

test('repeatDraft übernimmt Angaben, setzt neue Zeit, leert Bewertung und Notiz', () => {
  const src = drink({ id: 'a', rating: 5, note: 'top', price: 3.5 });
  const now = '2026-12-16T19:00:00.000Z';
  const draft = c.repeatDraft(src, now);
  assert.equal(draft.name, src.name);
  assert.equal(draft.price, 3.5);
  assert.equal(draft.at, now);
  assert.equal(draft.rating, null);
  assert.equal(draft.note, '');
  assert.equal('id' in draft, false);
});

test('recentDistinct: neueste zuerst, Duplikate entfernt, Limit beachtet', () => {
  const list = [
    drink({ id: '1', name: 'A', at: '2026-12-01T10:00:00Z' }),
    drink({ id: '2', name: 'B', at: '2026-12-02T10:00:00Z' }),
    drink({ id: '3', name: 'A', at: '2026-12-03T10:00:00Z' }),
    drink({ id: '4', name: 'C', at: '2026-12-04T10:00:00Z' }),
    drink({ id: '5', name: 'D', at: '2026-12-05T10:00:00Z' }),
  ];
  const names = c.recentDistinct(list, 3).map((d) => d.name);
  assert.deepEqual(names, ['D', 'C', 'A']);
});

test('activeSession: liefert den Abend, wenn der letzte Eintrag frisch ist', () => {
  const last = new Date(2026, 11, 10, 22, 0).getTime();
  const list = [drink({ at: new Date(last).toISOString() })];
  assert.ok(c.activeSession(list, last + 2 * 3600_000));
  assert.equal(c.activeSession(list, last + 7 * 3600_000), null);
  assert.equal(c.activeSession([], last), null);
});

test('minutesSinceLast: Minuten seit dem jüngsten Eintrag', () => {
  const last = new Date(2026, 11, 10, 22, 0).getTime();
  const list = [
    drink({ at: new Date(last - 3600_000).toISOString() }),
    drink({ at: new Date(last).toISOString() }),
  ];
  assert.equal(c.minutesSinceLast(list, last + 45 * 60_000), 45);
  assert.equal(c.minutesSinceLast([], last), null);
});

test('bestSession: Abend mit den meisten Einträgen, bei Gleichstand der neuere', () => {
  const list = [
    drink({ at: new Date(2026, 11, 10, 20).toISOString() }),
    drink({ at: new Date(2026, 11, 10, 21).toISOString() }),
    drink({ at: new Date(2026, 11, 12, 20).toISOString() }),
    drink({ at: new Date(2026, 11, 12, 21).toISOString() }),
  ];
  const best = c.bestSession(c.groupSessions(list));
  assert.equal(best.start, Date.parse(list[2].at));
  assert.equal(c.bestSession([]), null);
});

const at = (y, m, d, h = 20, min = 0) => new Date(y, m, d, h, min).toISOString();

test('dailyTotals: sieben Tage, heute zuletzt', () => {
  const now = new Date(2026, 11, 16, 12).getTime();
  const list = [drink({ at: at(2026, 11, 16, 20), ml: 500, abv: 5 }), drink({ at: at(2026, 11, 10, 20), ml: 500, abv: 5 })];
  const days = c.dailyTotals(list, now, 7);
  assert.equal(days.length, 7);
  near(days[6].standard, 1.9725, 0.001);
  near(days[0].standard, 1.9725, 0.001); // 10.12. liegt im Fenster (ältester Tag = 10.12.)
});

test('weekLimitStatus: Stufen ok, nah am Limit, überschritten', () => {
  const now = new Date(2026, 11, 16, 12).getTime(); // Mittwoch
  const list = [drink({ at: at(2026, 11, 15, 20), ml: 500, abv: 5 })]; // 1,97 Std.
  assert.equal(c.weekLimitStatus(list, 10, now).level, 'ok');
  assert.equal(c.weekLimitStatus(list, 2.2, now).level, 'near');
  assert.equal(c.weekLimitStatus(list, 1.5, now).level, 'over');
  assert.equal(c.weekLimitStatus(list, 1.5, now).remaining, 0);
});

test('badges: Erster Eintrag verdient, Vielfalt noch nicht', () => {
  const list = [drink({ name: 'A' }), drink({ name: 'B', brand: 'X' })];
  const b = Object.fromEntries(c.badges(list).map((x) => [x.id, x]));
  assert.equal(b.first.earned, true);
  assert.equal(b.variety.earned, false);
  assert.equal(b.variety.progress, 2);
});

test('groupBySession: Gruppierung nach gespeicherter Abend-ID', () => {
  const list = [
    drink({ session: 'b', at: at(2026, 11, 12, 20) }),
    drink({ session: 'a', at: at(2026, 11, 10, 20) }),
    drink({ session: 'a', at: at(2026, 11, 10, 21) }),
  ];
  const groups = c.groupBySession(list);
  assert.deepEqual(groups.map((g) => g.id), ['a', 'b']);
  assert.equal(groups[0].drinks.length, 2);
});

test('sessionIdForNew: nahe am Abend hängt er an, weit weg startet neu', () => {
  const list = [drink({ session: 'a', at: at(2026, 11, 10, 20) })];
  assert.equal(c.sessionIdForNew(list, Date.parse(at(2026, 11, 10, 23)), 'neu'), 'a');
  assert.equal(c.sessionIdForNew(list, Date.parse(at(2026, 11, 12, 20)), 'neu'), 'neu');
});

test('currentSession: nur wenn der letzte Eintrag frisch ist', () => {
  const list = [drink({ session: 'a', at: at(2026, 11, 10, 20) })];
  assert.ok(c.currentSession(list, Date.parse(at(2026, 11, 10, 21))));
  assert.equal(c.currentSession(list, Date.parse(at(2026, 11, 11, 20))), null);
});

test('assignLegacySessions: vergibt IDs nur an Einträge ohne ID', () => {
  const list = [
    drink({ at: at(2026, 11, 10, 20) }),
    drink({ at: at(2026, 11, 10, 21) }),
    drink({ at: at(2026, 11, 12, 20), session: 'fest' }),
  ];
  assert.equal(c.assignLegacySessions(list), 2);
  assert.equal(list[0].session, list[1].session);
  assert.equal(list[2].session, 'fest');
});

test('CSV: Hin- und Rückweg bleibt erhalten, auch mit Semikolon, Anführungszeichen und Zeilenumbruch', () => {
  const src = [drink({ id: '1', session: 's1', name: 'Pils; Spezial', note: 'Gut "kalt"\nzweite Zeile', rating: 4, price: 3.5, abv: 4.9 })];
  const back = c.fromCsv(c.toCsv(src));
  assert.equal(back.length, 1);
  assert.equal(back[0].name, 'Pils; Spezial');
  assert.equal(back[0].note, 'Gut "kalt"\nzweite Zeile');
  assert.equal(back[0].rating, 4);
  assert.equal(back[0].price, 3.5);
  assert.equal(back[0].abv, 4.9);
  assert.deepEqual(c.validateDrink(back[0]), []);
});

test('CSV: deutsches Komma und BOM werden gelesen', () => {
  const text = '\uFEFFid;name;category;brand;style;abv;ml;price;place;at;rating;note\r\n1;Helles;Bier;A;Helles;5,0;500;;Kneipe;2026-12-10T19:00:00.000Z;;\r\n';
  const [d] = c.fromCsv(text);
  assert.equal(d.abv, 5);
  assert.equal(d.price, null);
  assert.equal(d.rating, null);
});

test('yearSummary: nur Einträge des Jahres zählen', () => {
  const list = [
    drink({ at: at(2025, 5, 1, 20), ml: 500, abv: 5 }),
    drink({ at: at(2026, 2, 3, 20), ml: 500, abv: 5 }),
    drink({ at: at(2026, 2, 3, 21), ml: 500, abv: 5 }),
  ];
  const y = c.yearSummary(list, 2026);
  assert.equal(y.count, 2);
  near(y.standard, 2 * 1.9725, 0.001);
  assert.equal(y.evenings, 1);
});

test('yearSummary: längster Abend nach Dauer', () => {
  const list = [
    drink({ at: at(2026, 1, 1, 20), place: 'A' }),
    drink({ at: at(2026, 1, 1, 21), place: 'A' }),
    drink({ at: at(2026, 5, 9, 18), place: 'B' }),
    drink({ at: at(2026, 5, 9, 23, 30), place: 'B' }),
  ];
  const y = c.yearSummary(list, 2026);
  assert.equal(y.longestEvening.durationMin, 330);
  assert.equal(y.longestEvening.count, 2);
});

test('yearSummary: Entdeckungen zählen nur Biere, die erstmals in diesem Jahr kamen', () => {
  const list = [
    drink({ name: 'Pils', brand: 'A', at: at(2025, 3, 1, 20) }),
    drink({ name: 'Pils', brand: 'A', at: at(2026, 3, 1, 20) }),
    drink({ name: 'Stout', brand: 'B', at: at(2026, 4, 1, 20) }),
    drink({ name: 'Wein', brand: 'C', category: 'Wein', at: at(2026, 4, 2, 20) }),
  ];
  const y = c.yearSummary(list, 2026);
  assert.equal(y.discoveries.count, 1);
  assert.deepEqual(y.discoveries.names, ['Stout']);
});

test('yearSummary: beste Bewertung braucht mindestens zwei Bewertungen', () => {
  const list = [
    drink({ style: 'IPA', rating: 5, at: at(2026, 0, 1, 20) }),
    drink({ style: 'Pils', rating: 3, at: at(2026, 0, 2, 20) }),
    drink({ style: 'Pils', rating: 4, at: at(2026, 0, 3, 20) }),
  ];
  const y = c.yearSummary(list, 2026);
  assert.equal(y.bestStyle.key, 'Pils');
  near(y.bestStyle.avg, 3.5, 0.0001);
});

test('yearSummary: stärkster Monat und Lieblingsort', () => {
  const list = [
    drink({ place: 'Kneipe', at: at(2026, 6, 1, 20) }),
    drink({ place: 'Kneipe', at: at(2026, 6, 2, 20) }),
    drink({ place: 'Garten', at: at(2026, 2, 2, 20) }),
  ];
  const y = c.yearSummary(list, 2026);
  assert.equal(y.busiestMonth.month, 6);
  assert.equal(y.favoritePlace.key, 'Kneipe');
});

test('yearSummary: leeres Jahr', () => {
  const y = c.yearSummary([], 2026);
  assert.equal(y.count, 0);
  assert.equal(y.longestEvening, null);
  assert.equal(y.busiestMonth, null);
});

test('sessionRecap: Dauer, Summe und beste Bewertung', () => {
  const list = [
    drink({ name: 'Pils', rating: 3, at: at(2026, 11, 10, 20) }),
    drink({ name: 'Stout', rating: 5, at: at(2026, 11, 10, 23) }),
  ];
  const [g] = c.groupBySession(list.map((d) => ({ ...d, session: 'x' })));
  const r = c.sessionRecap(g);
  assert.equal(r.durationMin, 180);
  assert.equal(r.count, 2);
  assert.equal(r.topRated.name, 'Stout');
  near(r.standard, 2 * 1.9725, 0.001);
});

test('weekRecap: Woche Montag bis Sonntag, Vergleich zur Vorwoche, bester Wochentag', () => {
  const ref = new Date(2026, 11, 16, 12).getTime(); // Mittwoch
  const list = [
    drink({ at: at(2026, 11, 14, 20) }), // Montag
    drink({ at: at(2026, 11, 14, 21) }), // Montag
    drink({ at: at(2026, 11, 15, 20) }), // Dienstag
    drink({ at: at(2026, 11, 7, 20) }),  // Vorwoche
  ];
  const r = c.weekRecap(list, ref);
  assert.equal(r.count, 3);
  assert.equal(r.busiestDay.weekday, 1);
  assert.equal(r.busiestDay.count, 2);
  assert.equal(r.evenings, 2); // Montag 21:00 und Dienstag 20:00 liegen 23 h auseinander
  // diese Woche 3 Getränke, Vorwoche 1 Getränke, je 500 ml à 5 % = 1,9725 Std.
  near(r.previousStandard, 1.9725, 0.001);
  near(r.diff, 2 * 1.9725, 0.001);
});

test('weekRecap: leere Woche', () => {
  const r = c.weekRecap([], new Date(2026, 11, 16).getTime());
  assert.equal(r.count, 0);
  assert.equal(r.busiestDay, null);
});

test('bingoCard: neun Felder, neu sind Stil und Brauerei gegenüber früheren Abenden', () => {
  const before = [drink({ style: 'Pils', brand: 'A', at: at(2026, 5, 1, 20), session: 'alt' })];
  const now = [
    drink({ style: 'Pils', brand: 'A', at: at(2026, 6, 1, 20), session: 'neu', place: 'X', rating: 5 }),
    drink({ style: 'IPA', brand: 'B', at: at(2026, 6, 1, 21), session: 'neu', place: 'Y', note: 'Hi' }),
    drink({ style: 'Stout', brand: 'C', at: at(2026, 6, 1, 22), session: 'neu', blind: true, photo: 'data:x' }),
  ];
  const cells = c.bingoCard([...before, ...now], 'neu', 1);
  assert.equal(cells.length, 9);
  const d = Object.fromEntries(cells.map((x) => [x.label, x.done]));
  for (const k of ['Neuer Stil', 'Neue Brauerei', 'Drei Stile', 'Fünf Sterne', 'Zwei Orte', 'Wasser-Pause', 'Foto gemacht', 'Blindprobe', 'Notiz geschrieben']) {
    assert.equal(d[k], true, k);
  }
});

test('bingoCard: bekannter Stil zählt nicht als neu, leerer Abend hat keine Treffer', () => {
  const before = [drink({ style: 'Pils', brand: 'A', at: at(2026, 5, 1, 20), session: 'alt' })];
  const now = [drink({ style: 'Pils', brand: 'A', at: at(2026, 6, 1, 20), session: 'neu' })];
  const d = Object.fromEntries(c.bingoCard([...before, ...now], 'neu', 0).map((x) => [x.label, x.done]));
  assert.equal(d['Neuer Stil'], false);
  assert.equal(d['Neue Brauerei'], false);
  assert.ok(c.bingoCard([], 'x', 0).every((x) => !x.done));
});

test('placeStats zählt Einträge, Abende und Standardgetränke je Ort', () => {
  const drinks = [
    drink({ id: '1', place: 'Kneipe Eck', ml: 500, abv: 5, session: 'a' }),
    drink({ id: '2', place: 'kneipe eck', ml: 500, abv: 5, session: 'a' }),
    drink({ id: '3', place: 'Garten', ml: 330, abv: 4.8, session: 'b' }),
    drink({ id: '4', place: '', ml: 330, abv: 4.8, session: 'b' }),
  ];
  const places = [{ id: 'p', name: 'Kneipe Eck', lat: 52.5, lon: 13.4 }, { id: 'q', name: 'Park' }];
  const s = c.placeStats(drinks, places);
  assert.deepEqual(s.map((x) => x.name), ['Kneipe Eck', 'Garten', 'Park']);
  assert.equal(s[0].count, 2);
  assert.equal(s[0].evenings, 1);
  near(s[0].standard, 2 * 1.9725);
  assert.equal(s[0].lat, 52.5);
  assert.equal(s[2].count, 0);
  assert.equal(s[2].lat, undefined);
});

test('projectPoints legt Norden nach oben und Osten nach rechts', () => {
  const pts = c.projectPoints(
    [{ name: 'Nord', lat: 52.6, lon: 13.4 }, { name: 'Süd', lat: 52.4, lon: 13.4 }, { name: 'Ost', lat: 52.5, lon: 13.6 }, { name: 'ohne' }],
    600, 400,
  );
  assert.equal(pts.length, 3);
  const by = Object.fromEntries(pts.map((p) => [p.name, p]));
  assert.ok(by['Nord'].y < by['Süd'].y);
  assert.ok(by['Ost'].x > by['Nord'].x);
  for (const p of pts) {
    assert.ok(p.x >= 0 && p.x <= 600 && p.y >= 0 && p.y <= 400, `${p.name} liegt außerhalb`);
  }
});

test('projectPoints mit einem Ort liegt in der Mitte und ohne Orte leer', () => {
  const [p] = c.projectPoints([{ name: 'Allein', lat: 48.1, lon: 11.5 }], 600, 400);
  near(p.x, 300, 0.5);
  near(p.y, 200, 0.5);
  assert.deepEqual(c.projectPoints([{ name: 'ohne' }], 600, 400), []);
});

test('matchesDateRating filtert nach Zeitraum und Bewertung', () => {
  const d = drink({ at: '2026-12-10T20:00:00', rating: 4 });
  assert.equal(c.matchesDateRating(d), true);
  assert.equal(c.matchesDateRating(d, { from: '2026-12-10', to: '2026-12-10' }), true);
  assert.equal(c.matchesDateRating(d, { from: '2026-12-11' }), false);
  assert.equal(c.matchesDateRating(d, { to: '2026-12-09' }), false);
  assert.equal(c.matchesDateRating(d, { minRating: 5 }), false);
  assert.equal(c.matchesDateRating(d, { minRating: 4 }), true);
  const ohne = drink({ at: '2026-12-10T20:00:00', rating: 0 });
  assert.equal(c.matchesDateRating(ohne, { minRating: 1 }), false);
  assert.equal(c.matchesDateRating(ohne), true);
});

test('splitSession trennt ab einem Zeitpunkt und lässt Abende mit nur einer Seite unverändert', () => {
  const list = [
    drink({ id: 'a', session: 's1', at: '2026-12-10T20:00:00' }),
    drink({ id: 'b', session: 's1', at: '2026-12-10T21:00:00' }),
    drink({ id: 'c', session: 's1', at: '2026-12-10T22:30:00' }),
    drink({ id: 'x', session: 's2', at: '2026-12-11T10:00:00' }),
  ];
  const r = c.splitSession(list, 's1', '2026-12-10T21:30:00', 'neu');
  assert.equal(r.moved, 1);
  assert.equal(r.drinks.find((d) => d.id === 'c').session, 'neu');
  assert.equal(r.drinks.find((d) => d.id === 'b').session, 's1');
  assert.equal(r.drinks.find((d) => d.id === 'x').session, 's2');
  assert.equal(c.splitSession(list, 's1', '2026-12-10T20:00:00', 'neu').moved, 0);
  assert.equal(c.splitSession(list, 's1', '2026-12-10T23:00:00', 'neu').moved, 0);
  assert.equal(list[2].session, 's1');
});

test('worldPixel: Nullpunkt liegt in der Mitte der Weltkarte', () => {
  const p = c.worldPixel(0, 0, 0);
  near(p.x, 128, 0.001);
  near(p.y, 128, 0.001);
  assert.ok(c.worldPixel(52.5, 13.4, 10).y < c.worldPixel(50, 13.4, 10).y, 'Norden liegt oben');
});

test('mapView liefert Kacheln und Pins im Rechteck, fitZoom zoomt sinnvoll', () => {
  assert.equal(c.fitZoom([{ lat: 52.5, lon: 13.4 }], 640, 400), 15);
  assert.equal(c.fitZoom([], 640, 400), null);
  const pts = [{ name: 'A', count: 1, lat: 52.52, lon: 13.405 }, { name: 'B', count: 2, lat: 52.531, lon: 13.424 }];
  const v = c.mapView(pts, 640, 400);
  assert.ok(v.z >= 2 && v.z <= 17);
  const n = 2 ** v.z;
  assert.ok(v.tiles.length >= 2);
  for (const t of v.tiles) {
    assert.ok(t.x >= 0 && t.x < n && t.y >= 0 && t.y < n, 'Kachel im Weltbereich');
  }
  for (const p of v.pins) {
    assert.ok(p.left >= 0 && p.left <= 640 && p.top >= 0 && p.top <= 400, `${p.name} im Rechteck`);
  }
  assert.equal(c.mapView([{ name: 'ohne' }], 640, 400), null);
});

test('isSafePlaylist lässt nur https-Links zu', () => {
  assert.equal(c.isSafePlaylist('https://open.spotify.com/playlist/abc'), true);
  assert.equal(c.isSafePlaylist('javascript:alert(1)'), false);
  assert.equal(c.isSafePlaylist('http://example.org'), false);
  assert.equal(c.isSafePlaylist('https://ex ample.org'), false);
  assert.equal(c.isSafePlaylist(''), false);
  assert.equal(c.isSafePlaylist(undefined), false);
  assert.equal(c.isSafePlaylist('https://' + 'a'.repeat(300)), false);
});

test('glassFill steigt linear bis zum Richtwert und bleibt dann voll', () => {
  assert.equal(c.glassFill(0), 0);
  assert.equal(c.glassFill(-1), 0);
  assert.equal(c.glassFill(NaN), 0);
  near(c.glassFill(2), 0.5);
  assert.equal(c.glassFill(c.GLASS_REF), 1);
  assert.equal(c.glassFill(10), 1);
  near(c.glassFill(3, 6), 0.5);
});

test('isValidEan prüft Länge und Prüfziffer', () => {
  assert.equal(c.isValidEan('4006381333931'), true);
  assert.equal(c.isValidEan('4006381333932'), false);
  assert.equal(c.isValidEan('123'), false);
  assert.equal(c.isValidEan('40063813339X1'), false);
  assert.equal(c.isValidEan(''), false);
});

test('parseQuantityMl liest gängige Mengenangaben', () => {
  assert.equal(c.parseQuantityMl('0,5 l'), 500);
  assert.equal(c.parseQuantityMl('0.33l'), 330);
  assert.equal(c.parseQuantityMl('330 ml'), 330);
  assert.equal(c.parseQuantityMl('50 cl'), 500);
  assert.equal(c.parseQuantityMl('6 x 0,33 l'), 330);
  assert.equal(c.parseQuantityMl(''), null);
  assert.equal(c.parseQuantityMl(undefined), null);
});

test('categoryFromTags ordnet Produkt-Tags den Kategorien zu', () => {
  assert.equal(c.categoryFromTags(['en:beers', 'en:pilsners']), 'Bier');
  assert.equal(c.categoryFromTags(['en:wines', 'en:red-wines']), 'Wein');
  assert.equal(c.categoryFromTags(['en:sparkling-wines']), 'Sekt');
  assert.equal(c.categoryFromTags(['en:ciders']), 'Cider');
  assert.equal(c.categoryFromTags(['en:whiskies']), 'Spirituose');
  assert.equal(c.categoryFromTags(['en:snacks']), null);
  assert.equal(c.categoryFromTags(), null);
});

test('parseOffProduct liefert nur sichere Felder', () => {
  const r = c.parseOffProduct({ product_name: 'Helles', brands: 'Brauerei A, Brauerei B', categories_tags: ['en:beers'], quantity: '0,5 l' });
  assert.deepEqual(r, { category: 'Bier', name: 'Helles', brand: 'Brauerei A', ml: 500 });
  const leer = c.parseOffProduct({});
  assert.equal(leer.name, undefined);
  assert.equal(leer.ml, undefined);
});

test('designStatus: Standard ist frei, andere schalten sich nach Anzahl Getränke frei', () => {
  const s0 = c.designStatus([]);
  assert.equal(s0.find((d) => d.id === 'standard').unlocked, true);
  assert.equal(s0.find((d) => d.id === 'weizen').unlocked, false);
  const neun = Array.from({ length: 9 }, (_, i) => drink({ id: `n${i}`, name: `Bier ${i}` }));
  assert.equal(c.designStatus(neun).find((d) => d.id === 'weizen').unlocked, false);
  const zehn = [...neun, drink({ id: 'n9', name: 'Bier 9' })];
  const s1 = c.designStatus(zehn);
  assert.equal(s1.find((d) => d.id === 'weizen').unlocked, true);
  assert.equal(s1.find((d) => d.id === 'hopfen').value, 10);
  assert.equal(s1.find((d) => d.id === 'hopfen').need, 25);
  assert.equal(s1.find((d) => d.id === 'nacht').unlocked, false);
});

test('cleanParts: wirft ungültige Zeilen weg und rundet', () => {
  const p = c.cleanParts([
    { name: ' Sekt ', ml: 100, abv: 11.04 },
    { name: '', ml: 50, abv: 10 },
    { name: 'Saft', ml: 0, abv: 0 },
    { name: 'Aperol', ml: 60, abv: 'x' },
    null,
  ]);
  assert.deepEqual(p, [{ name: 'Sekt', ml: 100, abv: 11 }]);
  assert.equal(c.cleanParts([]), undefined);
  assert.equal(c.cleanParts('kaputt'), undefined);
});

test('mixTotals: Menge, volumengewichteter Alkohol und Standardgetränke', () => {
  const t = c.mixTotals([{ name: 'Sekt', ml: 100, abv: 11 }, { name: 'Aperol', ml: 60, abv: 11 }, { name: 'Soda', ml: 40, abv: 0 }]);
  assert.equal(t.ml, 200);
  near(t.abv, (100 * 11 + 60 * 11) / 200);
  near(t.std, c.standardDrinks(200, t.abv), 0.001);
  assert.deepEqual(c.mixTotals(undefined), { ml: 0, abv: 0, std: 0 });
});

test('libraryItems: fasst gleiche Getränke zusammen und nimmt Vorlagen dazu', () => {
  const drinks = [
    drink({ id: 'a', name: 'Pils', brand: 'X', at: new Date(2026, 11, 1, 20).toISOString(), rating: 4 }),
    drink({ id: 'b', name: 'Pils', brand: 'X', at: new Date(2026, 11, 5, 20).toISOString(), rating: 2 }),
    drink({ id: 'c', name: 'Helles', brand: 'Y', at: new Date(2026, 11, 3, 20).toISOString() }),
  ];
  const customs = [{ id: 'k', name: 'Weißwein', category: 'Wein', brand: '', style: '', abv: 12, ml: 200 }];
  const mixes = [{ id: 'm', name: 'Radler', parts: [{ name: 'Bier', ml: 250, abv: 5 }, { name: 'Limo', ml: 250, abv: 0 }] }];
  const lib = c.libraryItems(drinks, customs, mixes);
  const pils = lib.find((x) => x.name === 'Pils');
  assert.equal(pils.count, 2);
  assert.equal(pils.avgRating, 3);
  assert.equal(pils.lastAt, drinks[1].at);
  assert.equal(lib.find((x) => x.name === 'Weißwein').count, 0);
  const radler = lib.find((x) => x.name === 'Radler');
  assert.equal(radler.ml, 500);
  assert.equal(radler.category, 'Mischgetränk');
  assert.equal(radler.mixId, 'm');
  assert.equal(lib.length, 4, 'Pils, Helles, Weißwein, Radler');
});

test('sortLibrary: zuletzt, häufig, Name und Bewertung', () => {
  const items = [
    { name: 'Zeta', count: 1, lastAt: '2026-12-01T20:00:00Z', avgRating: 5, brand: '' },
    { name: 'Alpha', count: 3, lastAt: '2026-12-02T20:00:00Z', avgRating: 2, brand: '' },
    { name: 'Mitte', count: 0, lastAt: null, avgRating: null, brand: '' },
  ];
  assert.deepEqual(c.sortLibrary(items, 'zuletzt').map((x) => x.name), ['Alpha', 'Zeta', 'Mitte']);
  assert.deepEqual(c.sortLibrary(items, 'haeufig').map((x) => x.name), ['Alpha', 'Zeta', 'Mitte']);
  assert.deepEqual(c.sortLibrary(items, 'name').map((x) => x.name), ['Alpha', 'Mitte', 'Zeta']);
  assert.deepEqual(c.sortLibrary(items, 'bewertung').map((x) => x.name), ['Zeta', 'Alpha', 'Mitte']);
});

test('cleanParts: behält den Anteil in % bei', () => {
  const p = c.cleanParts([{ name: 'Saft', ml: 150, abv: 0, pct: 50 }, { name: 'Wodka', ml: 90, abv: 40, pct: 30.04 }]);
  assert.equal(p[0].pct, 50);
  assert.equal(p[1].pct, 30);
  assert.equal(c.cleanParts([{ name: 'a', ml: 10, abv: 5 }])[0].pct, undefined);
});
