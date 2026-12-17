// Reine Berechnungslogik für das Bierbuch. Keine DOM- oder Storage-Zugriffe.
// Zeiträume (heute, Woche, Monat) werden in Ortszeit berechnet.

export const ETHANOL_DENSITY_G_PER_ML = 0.789; // Dichte von Ethanol bei 20 °C
export const STANDARD_DRINK_GRAMS = 10;        // ein Standardgetränk = 10 g reiner Alkohol
export const SESSION_GAP_HOURS = 6;            // Pause, ab der ein neuer Abend beginnt
export const VOLUME_PRESETS = { '0.33 l': 330, '0.5 l': 500, Glas: 200, Shot: 20 };
export const CATEGORIES = ['Bier', 'Wein', 'Sekt', 'Spirituose', 'Cider', 'Mischgetränk'];

function assertNonNegative(value, name) {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} muss eine Zahl >= 0 sein`);
  }
}

/** Gramm reiner Alkohol. ml in Millilitern, abv in Prozent vol. */
export function pureAlcoholGrams(ml, abv) {
  assertNonNegative(ml, 'ml');
  assertNonNegative(abv, 'abv');
  return ml * (abv / 100) * ETHANOL_DENSITY_G_PER_ML;
}

/** Standardgetränke (Schätzung). */
export function standardDrinks(ml, abv) {
  return pureAlcoholGrams(ml, abv) / STANDARD_DRINK_GRAMS;
}

/** Summen über eine Liste von Getränken. */
export function totals(drinks) {
  return drinks.reduce(
    (acc, d) => ({
      count: acc.count + 1,
      ml: acc.ml + d.ml,
      standard: acc.standard + standardDrinks(d.ml, d.abv),
    }),
    { count: 0, ml: 0, standard: 0 },
  );
}

/** Gibt eine Liste von Fehlermeldungen zurück. Leer heißt gültig. */
export function validateDrink(d) {
  const errors = [];
  if (!d.name || !String(d.name).trim()) errors.push('Name fehlt');
  if (!CATEGORIES.includes(d.category)) errors.push('Kategorie unbekannt');
  if (!(d.ml > 0)) errors.push('Menge muss größer 0 sein');
  if (!(d.abv >= 0 && d.abv <= 80)) errors.push('Alkoholgehalt muss zwischen 0 und 80 % liegen');
  if (d.rating != null && !(Number.isInteger(d.rating) && d.rating >= 1 && d.rating <= 5)) {
    errors.push('Sterne müssen zwischen 1 und 5 liegen');
  }
  if (Number.isNaN(Date.parse(d.at))) errors.push('Zeitpunkt ungültig');
  return errors;
}

/** Zeitraum als [from, to) in Millisekunden. period: 'today' | 'week' (Montag) | 'month'. */
export function periodBounds(now, period) {
  const n = new Date(now);
  const y = n.getFullYear();
  const m = n.getMonth();
  const day = n.getDate();
  let from;
  let to;
  if (period === 'today') {
    from = new Date(y, m, day);
    to = new Date(y, m, day + 1);
  } else if (period === 'week') {
    const offset = (n.getDay() + 6) % 7; // Montag = 0
    from = new Date(y, m, day - offset);
    to = new Date(y, m, day - offset + 7);
  } else if (period === 'month') {
    from = new Date(y, m, 1);
    to = new Date(y, m + 1, 1);
  } else {
    throw new RangeError(`Unbekannter Zeitraum: ${period}`);
  }
  return { from: from.getTime(), to: to.getTime() };
}

/** Vormonat, aber nur bis zur gleichen Stelle wie jetzt (fairer Vergleich). */
export function previousMonthComparable(now) {
  const n = new Date(now);
  const y = n.getFullYear();
  const m = n.getMonth();
  const prevStart = new Date(y, m - 1, 1).getTime();
  const prevEnd = new Date(y, m, 1).getTime();
  const elapsed = n.getTime() - new Date(y, m, 1).getTime();
  return { from: prevStart, to: Math.min(prevStart + elapsed, prevEnd) };
}

export function inRange(drinks, { from, to }) {
  return drinks.filter((d) => {
    const t = Date.parse(d.at);
    return t >= from && t < to;
  });
}

const norm = (s) => String(s ?? '').trim().toLowerCase();

/** Häufigster nicht-leerer Wert. Bei Gleichstand gewinnt der zuerst gesehene. */
function topBy(items, keyFn) {
  const counts = new Map();
  for (const item of items) {
    const key = String(keyFn(item) ?? '').trim();
    if (!key) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best = null;
  for (const [key, count] of counts) {
    if (!best || count > best.count) best = { key, count };
  }
  return best;
}

/** Anzahl verschiedener Biere (Name + Marke, ohne Groß/Klein). */
export function distinctBeerCount(drinks) {
  const keys = drinks
    .filter((d) => d.category === 'Bier')
    .map((d) => `${norm(d.name)}|${norm(d.brand)}`);
  return new Set(keys).size;
}

/** Übersicht für eine Liste von Getränken. */
export function summarize(drinks) {
  const rated = drinks.filter((d) => typeof d.rating === 'number');
  return {
    ...totals(drinks),
    avgRating: rated.length ? rated.reduce((s, d) => s + d.rating, 0) / rated.length : null,
    distinctBeers: distinctBeerCount(drinks),
    favoriteStyle: topBy(drinks, (d) => d.style),
    favoriteBrewery: topBy(drinks, (d) => d.brand),
  };
}

/** Teilt Getränke in Abende. Ein neuer Abend beginnt nach mehr als gapHours Pause. */
export function groupSessions(drinks, gapHours = SESSION_GAP_HOURS) {
  const gap = gapHours * 3600_000;
  const sorted = [...drinks].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const groups = [];
  let current = null;
  let last = -Infinity;
  for (const d of sorted) {
    const t = Date.parse(d.at);
    if (!current || t - last > gap) {
      current = [];
      groups.push(current);
    }
    current.push(d);
    last = t;
  }
  return groups.map((list) => ({
    start: Date.parse(list[0].at),
    end: Date.parse(list[list.length - 1].at),
    drinks: list,
    places: [...new Set(list.map((d) => String(d.place ?? '').trim()).filter(Boolean))],
    totals: totals(list),
  }));
}

/** Entwurf für eine Wiederholung: gleiche Angaben, neuer Zeitpunkt, ohne Bewertung und Notiz. */
export function repeatDraft(drink, nowIso) {
  const { id, at, rating, note, ...rest } = drink;
  return { ...rest, at: nowIso, rating: null, note: '' };
}

/** Die zuletzt konsumierten verschiedenen Getränke (Name, Marke, Menge, % gleich). */
export function recentDistinct(drinks, limit = 4) {
  const seen = new Set();
  const out = [];
  const newestFirst = [...drinks].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  for (const d of newestFirst) {
    const key = [norm(d.name), norm(d.brand), d.ml, d.abv].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(d);
    if (out.length === limit) break;
  }
  return out;
}

/** Der laufende Abend, falls der letzte Eintrag höchstens gapHours zurückliegt, sonst null. */
export function activeSession(drinks, now, gapHours = SESSION_GAP_HOURS) {
  const sessions = groupSessions(drinks, gapHours);
  const last = sessions[sessions.length - 1];
  if (!last) return null;
  return now - last.end <= gapHours * 3600_000 ? last : null;
}

/** Minuten seit dem letzten Getränk, null ohne Einträge. */
export function minutesSinceLast(drinks, now) {
  if (!drinks.length) return null;
  const last = Math.max(...drinks.map((d) => Date.parse(d.at)));
  return Math.max(0, Math.round((now - last) / 60_000));
}

// ---- Version 2: Abend-IDs, Tagessummen, Wochenlimit, Abzeichen, CSV ----

const HOUR_MS = 3600_000;

/** Zusammenfassung einer Gruppe von Getränken, nach Zeit sortiert. */
function summarizeGroup(id, list) {
  const sorted = [...list].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return {
    id,
    start: Date.parse(sorted[0].at),
    end: Date.parse(sorted[sorted.length - 1].at),
    drinks: sorted,
    places: [...new Set(sorted.map((d) => String(d.place ?? '').trim()).filter(Boolean))],
    totals: totals(sorted),
  };
}

/** Gruppiert nach gespeicherter Abend-ID (Feld session). Älteste zuerst. */
export function groupBySession(drinks) {
  const map = new Map();
  for (const d of drinks) {
    const key = d.session ?? '—';
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(d);
  }
  return [...map].map(([id, list]) => summarizeGroup(id, list)).sort((a, b) => a.start - b.start);
}

/** Vergibt Abend-IDs an Getränke ohne ID, nach der Pausenregel. Gibt die Anzahl zurück. */
export function assignLegacySessions(drinks) {
  const missing = drinks.filter((d) => !d.session);
  for (const g of groupSessions(missing)) {
    const id = `s${g.start}`;
    for (const d of g.drinks) d.session = id;
  }
  return missing.length;
}

/** Der aktuelle Abend, wenn der letzte Eintrag höchstens gapHours zurückliegt, sonst null. */
export function currentSession(drinks, now, gapHours = SESSION_GAP_HOURS) {
  const groups = groupBySession(drinks);
  const last = groups[groups.length - 1];
  return last && now - last.end <= gapHours * HOUR_MS ? last : null;
}

/** Abend-ID für einen neuen Eintrag: passt atMs in einen bestehenden Abend (innerhalb der Pause), dessen ID, sonst newId. */
export function sessionIdForNew(drinks, atMs, newId, gapHours = SESSION_GAP_HOURS) {
  const gap = gapHours * HOUR_MS;
  const hit = groupBySession(drinks).find((g) => atMs >= g.start - gap && atMs <= g.end + gap);
  return hit ? hit.id : newId;
}

/** Standardgetränke je Tag, die letzten `days` Tage, ältester zuerst, heute zuletzt. */
export function dailyTotals(drinks, now, days = 7) {
  const base = new Date(now);
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const from = new Date(base.getFullYear(), base.getMonth(), base.getDate() - i).getTime();
    const to = new Date(base.getFullYear(), base.getMonth(), base.getDate() - i + 1).getTime();
    out.push({ from, ...totals(inRange(drinks, { from, to })) });
  }
  return out;
}

/** Fortschritt eines Wochenlimits in Standardgetränken (Woche ab Montag). */
export function weekLimitStatus(drinks, limitStd, now) {
  const used = totals(inRange(drinks, periodBounds(now, 'week'))).standard;
  const ratio = limitStd > 0 ? used / limitStd : 0;
  const level = ratio >= 1 ? 'over' : ratio >= 0.8 ? 'near' : 'ok';
  return { used, limit: limitStd, remaining: Math.max(0, limitStd - used), ratio, level };
}

export const BADGE_RULES = [
  { id: 'first', label: 'Erster Eintrag', hint: 'Der Anfang ist gemacht', metric: 'count', need: 1 },
  { id: 'variety', label: 'Vielfalt', hint: '10 verschiedene Biere', metric: 'distinctBeers', need: 10 },
  { id: 'regular', label: 'Stammgast', hint: '5 Abende erfasst', metric: 'evenings', need: 5 },
  { id: 'explorer', label: 'Entdecker', hint: '3 verschiedene Orte', metric: 'places', need: 3 },
  { id: 'critic', label: 'Kritiker', hint: '20 Bewertungen vergeben', metric: 'rated', need: 20 },
  { id: 'wishes', label: 'Wunscherfüller', hint: '3 Wünsche erledigt', metric: 'wishesDone', need: 3 },
];

export function badgeStats(drinks, wishesDone = 0) {
  return {
    count: drinks.length,
    distinctBeers: distinctBeerCount(drinks),
    evenings: groupSessions(drinks).length,
    places: new Set(drinks.map((d) => norm(d.place)).filter(Boolean)).size,
    rated: drinks.filter((d) => typeof d.rating === 'number').length,
    wishesDone,
  };
}

/** Alle Abzeichen mit Fortschritt. */
export function badges(drinks, wishesDone = 0) {
  const stats = badgeStats(drinks, wishesDone);
  return BADGE_RULES.map((r) => ({
    id: r.id,
    label: r.label,
    hint: r.hint,
    need: r.need,
    progress: Math.min(stats[r.metric], r.need),
    earned: stats[r.metric] >= r.need,
  }));
}

const CSV_COLUMNS = ['id', 'session', 'name', 'category', 'brand', 'style', 'abv', 'ml', 'price', 'place', 'at', 'rating', 'note'];

function csvCell(v) {
  const s = v == null ? '' : String(v);
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV mit Semikolon als Trenner (Excel-freundlich). */
export function toCsv(drinks) {
  const lines = [CSV_COLUMNS.join(';')];
  for (const d of drinks) lines.push(CSV_COLUMNS.map((k) => csvCell(d[k])).join(';'));
  return lines.join('\r\n');
}

/** Zerlegt CSV in Zeilen aus Zellen. Unterstützt Anführungszeichen und Zeilenumbrüche in Zellen. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ';') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}

/** Liest CSV aus toCsv in Getränke-Objekte. Ungeprüft: validateDrink muss danach laufen. */
export function fromCsv(text) {
  const rows = parseCsv(text.replace(/^\uFEFF/, ''));
  if (rows.length < 2) return [];
  const keys = rows[0].map((h) => h.trim());
  const num = (v) => (v === '' ? NaN : Number(v.replace(',', '.')));
  return rows.slice(1).map((r) => {
    const o = Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()]));
    return {
      id: o.id || undefined,
      session: o.session || undefined,
      name: o.name,
      category: o.category,
      brand: o.brand,
      style: o.style,
      abv: num(o.abv),
      ml: num(o.ml),
      price: o.price === '' ? null : num(o.price),
      place: o.place,
      at: o.at,
      rating: o.rating === '' ? null : Number(o.rating),
      note: o.note,
    };
  });
}

/** Häufigster nicht-leerer Schlüssel. Bei Gleichstand gewinnt der zuerst gesehene. */
function bestOf(items, keyFn) {
  const counts = new Map();
  for (const item of items) {
    const raw = keyFn(item);
    if (raw == null || raw === '') continue;
    counts.set(raw, (counts.get(raw) ?? 0) + 1);
  }
  let best = null;
  for (const [key, count] of counts) {
    if (!best || count > best.count) best = { key, count };
  }
  return best;
}

/**
 * Jahresrückblick für ein Kalenderjahr (Ortszeit).
 * Entdeckungen: Biere, die in diesem Jahr zum ersten Mal getrunken wurden.
 * Beste Bewertung: Stil mit mindestens zwei Bewertungen und höchstem Durchschnitt.
 */
export function yearSummary(drinks, year) {
  const yearOf = (d) => new Date(Date.parse(d.at)).getFullYear();
  const inYear = drinks.filter((d) => yearOf(d) === year);
  const base = summarize(inYear);

  let longest = null;
  for (const g of groupSessions(inYear)) {
    const durationMin = Math.round((g.end - g.start) / 60_000);
    const better =
      !longest || durationMin > longest.durationMin || (durationMin === longest.durationMin && g.drinks.length > longest.count);
    if (better) longest = { start: g.start, durationMin, count: g.drinks.length, places: g.places };
  }

  const firstSeen = new Map();
  for (const d of [...drinks].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    if (d.category !== 'Bier') continue;
    const key = `${norm(d.name)}|${norm(d.brand)}`;
    if (!firstSeen.has(key)) firstSeen.set(key, d);
  }
  const discoveries = [...firstSeen.values()].filter((d) => yearOf(d) === year);

  const byStyle = new Map();
  for (const d of inYear) {
    const style = String(d.style ?? '').trim();
    if (typeof d.rating !== 'number' || !style) continue;
    const e = byStyle.get(style) ?? { sum: 0, n: 0 };
    e.sum += d.rating;
    e.n += 1;
    byStyle.set(style, e);
  }
  let bestStyle = null;
  for (const [key, e] of byStyle) {
    if (e.n < 2) continue;
    const avg = e.sum / e.n;
    if (!bestStyle || avg > bestStyle.avg) bestStyle = { key, avg, n: e.n };
  }

  const busiest = bestOf(inYear, (d) => new Date(Date.parse(d.at)).getMonth());

  return {
    year,
    count: base.count,
    ml: base.ml,
    standard: base.standard,
    avgRating: base.avgRating,
    evenings: groupSessions(inYear).length,
    favoriteStyle: base.favoriteStyle?.key ?? null,
    favoriteBrewery: base.favoriteBrewery?.key ?? null,
    favoritePlace: bestOf(inYear, (d) => String(d.place ?? '').trim()),
    longestEvening: longest,
    discoveries: { count: discoveries.length, names: discoveries.map((d) => d.name) },
    bestStyle,
    busiestMonth: busiest ? { month: busiest.key, count: busiest.count } : null,
  };
}

/** Abend-Rückblick aus einer Abend-Gruppe (Ergebnis von groupBySession oder groupSessions). */
export function sessionRecap(group) {
  const durationMin = Math.round((group.end - group.start) / 60_000);
  const rated = group.drinks.filter((d) => typeof d.rating === 'number');
  const top = rated.reduce((b, d) => (!b || d.rating > b.rating ? d : b), null);
  const s = summarize(group.drinks);
  return {
    start: group.start,
    end: group.end,
    durationMin,
    count: group.totals.count,
    ml: group.totals.ml,
    standard: group.totals.standard,
    places: group.places,
    favoriteStyle: s.favoriteStyle?.key ?? null,
    favoriteBrewery: s.favoriteBrewery?.key ?? null,
    topRated: top ? { name: top.name, rating: top.rating } : null,
    avgRating: s.avgRating,
  };
}

/** Wochen-Rückblick für die Woche (Montag bis Sonntag), die refMs enthält, mit Vergleich zur Vorwoche. */
export function weekRecap(drinks, refMs) {
  const range = periodBounds(refMs, 'week');
  const previous = periodBounds(range.from - 86400_000, 'week');
  const list = inRange(drinks, range);
  const t = totals(list);
  const prevStandard = totals(inRange(drinks, previous)).standard;
  const s = summarize(list);
  const busiestDay = bestOf(list, (d) => new Date(Date.parse(d.at)).getDay());
  return {
    from: range.from,
    to: range.to,
    count: t.count,
    ml: t.ml,
    standard: t.standard,
    evenings: groupSessions(list).length,
    favoriteStyle: s.favoriteStyle?.key ?? null,
    favoriteBrewery: s.favoriteBrewery?.key ?? null,
    favoritePlace: bestOf(list, (d) => String(d.place ?? '').trim()),
    avgRating: s.avgRating,
    busiestDay: busiestDay ? { weekday: busiestDay.key, count: busiestDay.count } : null,
    previousStandard: prevStandard,
    diff: t.standard - prevStandard,
  };
}

/** Aufgaben des Abend-Bingos. Die Reihenfolge entspricht den Feldern von bingoCard. */
export const BINGO_TASKS = [
  'Neuer Stil',
  'Neue Brauerei',
  'Drei Stile',
  'Fünf Sterne',
  'Zwei Orte',
  'Wasser-Pause',
  'Foto gemacht',
  'Blindprobe',
  'Notiz geschrieben',
];

/**
 * Abend-Bingo: neun Aufgaben, die aus den Einträgen eines Abends abgeleitet werden.
 * "Neu" heißt: Stil oder Brauerei kam in früheren Abenden nicht vor.
 */
export function bingoCard(drinks, sessionId, water = 0) {
  const session = drinks.filter((d) => d.session === sessionId);
  const startMs = session.length ? Math.min(...session.map((d) => Date.parse(d.at))) : Infinity;
  const before = drinks.filter((d) => d.session !== sessionId && Date.parse(d.at) < startMs);

  const seenStyles = new Set(before.map((d) => norm(d.style)).filter(Boolean));
  const seenBrands = new Set(before.map((d) => norm(d.brand)).filter(Boolean));
  const styles = new Set(session.map((d) => norm(d.style)).filter(Boolean));
  const brands = new Set(session.map((d) => norm(d.brand)).filter(Boolean));
  const places = new Set(session.map((d) => norm(d.place)).filter(Boolean));

  const done = [
    [...styles].some((s) => !seenStyles.has(s)),
    [...brands].some((b) => !seenBrands.has(b)),
    styles.size >= 3,
    session.some((d) => d.rating === 5),
    places.size >= 2,
    water >= 1,
    session.some((d) => d.photo),
    session.some((d) => d.blind),
    session.some((d) => String(d.note ?? '').trim() !== ''),
  ];
  return BINGO_TASKS.map((label, i) => ({ label, done: done[i] }));
}

/** Abend mit den meisten Einträgen. Bei Gleichstand gewinnt der neuere. */
export function bestSession(sessions) {
  let best = null;
  for (const s of sessions) {
    if (!best || s.totals.count >= best.totals.count) best = s;
  }
  return best;
}

/**
 * Orte mit Zählung. Gespeicherte Orte ohne Einträge sind dabei (count 0).
 * Namen werden ohne Groß-/Kleinschreibung zusammengefasst. Mit Standort: lat/lon, sonst undefined.
 * Sortiert nach Anzahl Einträge, dann nach Name.
 */
export function placeStats(drinks, places) {
  const key = (s) => String(s ?? '').trim().toLowerCase();
  const map = new Map();
  const entry = (name) => {
    const k = key(name);
    if (!map.has(k)) map.set(k, { name: String(name).trim(), lat: undefined, lon: undefined, count: 0, standard: 0, sessions: new Set() });
    return map.get(k);
  };
  for (const p of places) {
    if (!key(p.name)) continue;
    const e = entry(p.name);
    if (Number.isFinite(p.lat) && Number.isFinite(p.lon)) { e.lat = p.lat; e.lon = p.lon; }
  }
  for (const d of drinks) {
    if (!key(d.place)) continue;
    const e = entry(d.place);
    e.count += 1;
    e.standard += standardDrinks(d.ml, d.abv);
    if (d.session) e.sessions.add(d.session);
  }
  return [...map.values()]
    .map((e) => ({ name: e.name, lat: e.lat, lon: e.lon, count: e.count, standard: e.standard, evenings: e.sessions.size }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'de'));
}

/**
 * Legt Orte mit Koordinaten auf ein Rechteck. Keine Kartenkacheln: nur Lage zueinander.
 * Breitengrad wird mit cos(Breite) gestreckt, damit Abstände stimmen. Norden liegt oben.
 * Orte ohne Koordinaten werden weggelassen. Eine Mindestspanne verhindert Riesen-Zoom bei einem Ort.
 */
export function projectPoints(points, width, height, pad = 40) {
  const valid = points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
  if (!valid.length) return [];
  const lat0 = valid.reduce((s, p) => s + p.lat, 0) / valid.length;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const xs = valid.map((p) => p.lon * k);
  const ys = valid.map((p) => -p.lat);
  const minX = Math.min(...xs), minY = Math.min(...ys);
  const dataX = Math.max(...xs) - minX, dataY = Math.max(...ys) - minY;
  const scale = Math.min(
    (width - 2 * pad) / Math.max(dataX, 0.004),
    (height - 2 * pad) / Math.max(dataY, 0.004),
  );
  const ox = (width - dataX * scale) / 2;
  const oy = (height - dataY * scale) / 2;
  return valid.map((p) => ({
    ...p,
    x: ox + (p.lon * k - minX) * scale,
    y: oy + (-p.lat - minY) * scale,
  }));
}

const hasPos = (p) => Number.isFinite(p.lat) && Number.isFinite(p.lon);
const pad2 = (n) => String(n).padStart(2, '0');

/** Lokales Datum eines Zeitpunkts als YYYY-MM-DD. */
export function localDay(iso) {
  const t = new Date(iso);
  return `${t.getFullYear()}-${pad2(t.getMonth() + 1)}-${pad2(t.getDate())}`;
}

/** Filter der Abend-Historie: Zeitraum (YYYY-MM-DD, beide Enden inklusive) und Mindestbewertung. Leere Werte filtern nicht. */
export function matchesDateRating(d, { from = '', to = '', minRating = 0 } = {}) {
  if (minRating > 0 && !(d.rating >= minRating)) return false;
  const day = localDay(d.at);
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

/**
 * Trennt einen Abend ab einem Zeitpunkt. Getränke ab `fromIso` bekommen `newId`.
 * Nichts passiert, wenn eine Seite leer bliebe. Gibt die neue Liste und die Anzahl verschobener Getränke zurück.
 */
export function splitSession(drinks, sessionId, fromIso, newId) {
  const from = Date.parse(fromIso);
  const own = drinks.filter((d) => d.session === sessionId);
  const moving = own.filter((d) => Date.parse(d.at) >= from);
  if (!moving.length || moving.length === own.length) return { drinks, moved: 0 };
  const ids = new Set(moving.map((d) => d.id));
  return { drinks: drinks.map((d) => (ids.has(d.id) ? { ...d, session: newId } : d)), moved: moving.length };
}

const TILE = 256;

/** Web-Mercator: Position in Pixeln der Weltkarte auf Zoomstufe z (Kacheln zu je 256 px). */
export function worldPixel(lat, lon, z) {
  const scale = TILE * 2 ** z;
  const x = ((lon + 180) / 360) * scale;
  const s = Math.sin((Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale;
  return { x, y };
}

/** Größte Zoomstufe, bei der alle Orte mit Rand ins Rechteck passen. Ein einzelner Ort: Stufe 15. */
export function fitZoom(points, width, height, pad = 40, maxZoom = 17) {
  const valid = points.filter(hasPos);
  if (!valid.length) return null;
  if (valid.length === 1) return 15;
  for (let z = maxZoom; z >= 2; z--) {
    const px = valid.map((p) => worldPixel(p.lat, p.lon, z));
    const w = Math.max(...px.map((p) => p.x)) - Math.min(...px.map((p) => p.x));
    const h = Math.max(...px.map((p) => p.y)) - Math.min(...px.map((p) => p.y));
    if (w <= width - 2 * pad && h <= height - 2 * pad) return z;
  }
  return 2;
}

/**
 * Straßenkarte: Zoomstufe, Kacheln, die das Rechteck füllen, und die Pins darauf (left/top in Pixeln).
 * Kachel-Koordinaten werden am Weltrand umlaufen (x) bzw. ausgelassen (y).
 */
export function mapView(points, width, height, pad = 40) {
  const valid = points.filter(hasPos);
  if (!valid.length) return null;
  const z = fitZoom(valid, width, height, pad);
  const px = valid.map((p) => ({ ...p, ...worldPixel(p.lat, p.lon, z) }));
  const xs = px.map((p) => p.x), ys = px.map((p) => p.y);
  const left = (Math.min(...xs) + Math.max(...xs)) / 2 - width / 2;
  const top = (Math.min(...ys) + Math.max(...ys)) / 2 - height / 2;
  const n = 2 ** z;
  const tiles = [];
  for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + height) / TILE); ty++) {
    if (ty < 0 || ty >= n) continue;
    for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + width) / TILE); tx++) {
      tiles.push({ z, x: ((tx % n) + n) % n, y: ty, left: tx * TILE - left, top: ty * TILE - top });
    }
  }
  const pins = px.map((p) => ({ ...p, left: p.x - left, top: p.y - top }));
  return { z, tiles, pins };
}

/** Playlist-Link: nur https, ohne Leerzeichen, höchstens 300 Zeichen. Alles andere wird verworfen. */
export function isSafePlaylist(url) {
  return typeof url === 'string' && url.length <= 300 && /^https:\/\/\S+$/.test(url);
}

/** Richtwert für das Bierglas auf der Heute-Seite, in Standardgetränken. Kein Ziel, nur Anzeige. */
export const GLASS_REF = 4;

/** Füllstand 0 bis 1 für das Glas. Ab dem Richtwert bleibt es voll und wird nicht größer. */
export function glassFill(standard, ref = GLASS_REF) {
  if (!(standard > 0) || !(ref > 0)) return 0;
  return Math.min(1, standard / ref);
}

/** Strichcode-Nummer (EAN-8, UPC-A/EAN-12, EAN-13, EAN-14) mit Prüfziffer. */
export function isValidEan(code) {
  if (!/^(\d{8}|\d{12,14})$/.test(String(code ?? ''))) return false;
  const digits = String(code).split('').map(Number);
  const check = digits.pop();
  let sum = 0;
  digits.reverse().forEach((d, i) => { sum += d * (i % 2 === 0 ? 3 : 1); });
  return (10 - (sum % 10)) % 10 === check;
}

/** Menge aus Text wie „0,5 l“, „0.33l“, „330 ml“ oder „50 cl“ in Milliliter. Mehrfachpacks ergeben null. */
export function parseQuantityMl(text) {
  const m = String(text ?? '').toLowerCase().replace(',', '.').match(/(\d+(?:\.\d+)?)\s*(ml|cl|l)\b/);
  if (!m) return null;
  const mult = m[2] === 'l' ? 1000 : m[2] === 'cl' ? 10 : 1;
  const ml = Math.round(Number(m[1]) * mult);
  return ml > 0 && ml <= 5000 ? ml : null;
}

/** Kategorie aus den Produkt-Tags der Datenbank. Unbekannt: null. */
export function categoryFromTags(tags = []) {
  const t = tags.map(String).join(' ').toLowerCase();
  if (/sparkling|champagne|sekt|cremant|crémant/.test(t)) return 'Sekt';
  if (/cider|cidre|apfelwein/.test(t)) return 'Cider';
  if (/wine|wein/.test(t)) return 'Wein';
  if (/whisk|gin|vodka|rum|spirit|brandy|tequila/.test(t)) return 'Spirituose';
  if (/beer|bier/.test(t)) return 'Bier';
  return null;
}

/** Vorschlag aus einem Produkt der Datenbank. Felder ohne sicheren Wert fehlen. */
export function parseOffProduct(p = {}) {
  const name = String(p.product_name ?? '').trim().slice(0, 80);
  const brand = String(p.brands ?? '').split(',')[0].trim().slice(0, 80);
  const out = { category: categoryFromTags(p.categories_tags ?? []) ?? undefined };
  if (name) out.name = name;
  if (brand) out.brand = brand;
  const ml = parseQuantityMl(p.quantity);
  if (ml) out.ml = ml;
  return out;
}

/**
 * Designs für das Bierbuch. Standard ist immer da, die übrigen werden durch Vielfalt freigeschaltet
 * (Orte, Biere, Abende, Bewertungen), nicht durch Mengen.
 */
export const DESIGNS = [
  { id: 'standard', name: 'Etikett Gold', swatch: '#c8922f', rule: null, hint: 'Von Anfang an dabei' },
  { id: 'weizen', name: 'Weizen-Abend', swatch: '#e7a25a', rule: { metric: 'drinks', need: 10 }, hint: '10 Getränke erfasst' },
  { id: 'hopfen', name: 'Hopfengrün', swatch: '#7aa93c', rule: { metric: 'drinks', need: 25 }, hint: '25 Getränke erfasst' },
  { id: 'stout', name: 'Stout', swatch: '#6b4a32', rule: { metric: 'drinks', need: 50 }, hint: '50 Getränke erfasst' },
  { id: 'nacht', name: 'Nachtlokal', swatch: '#2f6f74', rule: { metric: 'drinks', need: 100 }, hint: '100 Getränke erfasst' },
];

/** Status aller Designs: freigeschaltet, Fortschritt (gedeckelt) und Ziel. */
export function designStatus(drinks) {
  return DESIGNS.map((d) => {
    if (!d.rule) return { ...d, unlocked: true, value: 0, need: 0 };
    const raw = drinks.length;
    return { ...d, unlocked: raw >= d.rule.need, value: Math.min(raw, d.rule.need), need: d.rule.need };
  });
}

/**
 * Zutaten eines Mischgetränks: { name, ml, abv }. Ungültige Zeilen fallen weg,
 * Namen und Zahlen werden begrenzt. Gibt undefined zurück, wenn nichts übrig bleibt.
 */
export function cleanParts(parts) {
  if (!Array.isArray(parts)) return undefined;
  const out = parts
    .filter((p) => p && typeof p === 'object')
    .map((p) => ({
      name: String(p.name ?? '').trim().slice(0, 60),
      ml: Number(p.ml),
      abv: Number(p.abv),
      pct: p.pct === undefined ? undefined : Number(p.pct),
    }))
    .filter((p) => p.name && Number.isFinite(p.ml) && p.ml > 0 && Number.isFinite(p.abv) && p.abv >= 0 && p.abv <= 80)
    .map((p) => ({
      name: p.name,
      ml: Math.min(Math.round(p.ml), 5000),
      abv: Math.round(p.abv * 10) / 10,
      ...(Number.isFinite(p.pct) && p.pct > 0 && p.pct <= 100 ? { pct: Math.round(p.pct * 10) / 10 } : {}),
    }));
  return out.length ? out.slice(0, 20) : undefined;
}

/** Gesamtmenge, Alkoholgehalt (volumengewichtet) und Standardgetränke eines Mischs. */
export function mixTotals(parts) {
  const clean = cleanParts(parts) ?? [];
  const ml = clean.reduce((sum, p) => sum + p.ml, 0);
  const pure = clean.reduce((sum, p) => sum + (p.ml * p.abv) / 100, 0); // ml reiner Alkohol
  const abv = ml > 0 ? Math.round((pure / ml) * 1000) / 10 : 0;
  return { ml, abv, std: ml > 0 ? standardDrinks(ml, abv) : 0 };
}

/** Schlüssel, unter dem ein Getränk in der Bibliothek zusammengefasst wird. */
function libraryKey(x) {
  return [x.category, x.name, x.brand ?? '', x.style ?? '', x.ml, x.abv]
    .map((v) => String(v ?? '').trim().toLowerCase())
    .join('|');
}

/**
 * Bibliothek: alle je erfassten Getränke, gleiche zusammengefasst, plus Vorlagen und Mischgetränke,
 * die noch nie getrunken wurden (count 0).
 */
export function libraryItems(drinks, customs = [], mixes = []) {
  const items = new Map();
  for (const d of drinks) {
    const key = libraryKey(d);
    let it = items.get(key);
    if (!it) {
      it = {
        key, name: d.name, category: d.category, brand: d.brand ?? '', style: d.style ?? '',
        abv: d.abv, ml: d.ml, parts: d.parts, count: 0, lastAt: null, ratings: [], place: '',
      };
      items.set(key, it);
    }
    it.count += 1;
    if (!it.lastAt || Date.parse(d.at) > Date.parse(it.lastAt)) {
      it.lastAt = d.at;
      it.place = d.place ?? '';
    }
    if (d.rating) it.ratings.push(d.rating);
    if (!it.parts && d.parts) it.parts = d.parts;
  }
  const addTemplate = (x, extra = {}) => {
    const key = libraryKey(x);
    if (!items.has(key)) {
      items.set(key, {
        key, name: x.name, category: x.category, brand: x.brand ?? '', style: x.style ?? '',
        abv: x.abv, ml: x.ml, parts: x.parts, count: 0, lastAt: null, ratings: [], place: '', ...extra,
      });
    }
  };
  for (const x of customs) addTemplate(x);
  for (const m of mixes) {
    const t = mixTotals(m.parts);
    addTemplate({ name: m.name, category: 'Mischgetränk', brand: '', style: '', abv: t.abv, ml: t.ml, parts: m.parts }, { mixId: m.id });
  }
  return [...items.values()].map((it) => ({
    ...it,
    avgRating: it.ratings.length ? it.ratings.reduce((a, b) => a + b, 0) / it.ratings.length : null,
  }));
}

/** Sortiert die Bibliothek: zuletzt, häufig, name oder bewertung. */
export function sortLibrary(items, by = 'zuletzt') {
  const time = (x) => (x.lastAt ? Date.parse(x.lastAt) : 0);
  const cmp = {
    zuletzt: (a, b) => time(b) - time(a) || a.name.localeCompare(b.name, 'de'),
    haeufig: (a, b) => b.count - a.count || time(b) - time(a) || a.name.localeCompare(b.name, 'de'),
    name: (a, b) => a.name.localeCompare(b.name, 'de') || (a.brand ?? '').localeCompare(b.brand ?? '', 'de'),
    bewertung: (a, b) => (b.avgRating ?? -1) - (a.avgRating ?? -1) || b.count - a.count,
  }[by] ?? ((a, b) => time(b) - time(a));
  return [...items].sort(cmp);
}
