// Bierbuch v2: Oberfläche. Verbindet die reine Logik aus src/calc.js mit dem DOM. Speicher: localStorage.
import * as c from './src/calc.js';
import { KATALOG } from './src/katalog.js';

const KEY = 'bierbuch.v2';
const OLD_KEY = 'bierbuch.v1';
const THEME_KEY = 'bierbuch.theme';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

const nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const fmtTime = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
const fmtDay = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtWeekday = new Intl.DateTimeFormat('de-DE', { weekday: 'short' });

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const uid = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
const parseNum = (raw) => {
  const s = String(raw ?? '').trim();
  return s === '' ? NaN : Number(s.replace(',', '.'));
};
const volumeLabel = (ml) => {
  const preset = Object.entries(c.VOLUME_PRESETS).find(([, v]) => v === ml);
  return preset ? preset[0].replace('.', ',') : `${nf0.format(ml)} ml`;
};
const localInputValue = (date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const isToday = (ms) => new Date(ms).toDateString() === new Date().toDateString();
const agoLabel = (min) => {
  if (min == null) return '';
  if (min < 1) return 'gerade eben';
  if (min < 60) return `vor ${min} Min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `vor ${h} Std${m ? ` ${m} Min` : ''}`;
};

// ---------- Speicher ----------

const emptyState = () => ({ drinks: [], customs: [], mixes: [], places: [], wishes: [], sessionMeta: {}, challenge: null, design: 'standard', unlockedDesigns: [] });
let recovered = false; // true, wenn beschädigte Daten gesichert wurden

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...emptyState(), ...JSON.parse(raw) };
    const old = localStorage.getItem(OLD_KEY); // Daten aus Version 1 übernehmen
    if (old) {
      const s = JSON.parse(old);
      return { ...emptyState(), drinks: s.drinks ?? [], customs: s.customs ?? [] };
    }
  } catch {
    // Beschädigte Daten: vor dem nächsten Speichern als Kopie sichern, sonst gehen sie verloren.
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        localStorage.setItem(`${KEY}.defekt-${Date.now()}`, raw);
        recovered = true;
      }
    } catch {
      /* kein Speicher verfügbar: nichts zu sichern */
    }
  }
  return emptyState();
}

const state = load();
if (recovered) {
  setTimeout(() => toast('Daten beschädigt', 'Die alten Daten sind als Kopie im Speicher gesichert.', false), 300);
}

// Speichern meldet Fehler (z. B. voller Speicher), statt sie zu verschlucken.
let lastSaveOk = true;
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    lastSaveOk = true;
  } catch {
    lastSaveOk = false;
    toast('Nicht gespeichert', 'Der Speicher dieses Geräts ist voll. Exportiere deine Daten und entferne Fotos.', false);
  }
}
const sessionTitle = (g) => state.sessionMeta[g.id]?.title || fmtDay.format(g.start);

// Aktueller Zustand des Formulars (Foto und Wunsch, die beim Speichern gebraucht werden)
const pending = { photo: '', wishId: null, parts: undefined };

// ---------- Theme ----------

const root = document.documentElement;
const storedTheme = localStorage.getItem(THEME_KEY);
if (storedTheme) root.dataset.theme = storedTheme;
applyDesign(); // gewähltes Design sofort setzen, nicht erst beim ersten Aktualisieren
$('#theme').addEventListener('click', () => {
  const systemDark = matchMedia('(prefers-color-scheme: dark)').matches;
  const current = root.dataset.theme ?? (systemDark ? 'dark' : 'light');
  root.dataset.theme = current === 'dark' ? 'light' : 'dark';
  localStorage.setItem(THEME_KEY, root.dataset.theme);
});

// ---------- Navigation ----------

const VIEWS = {
  heute: () => { renderHero(); renderBingo(); renderQuick(); renderLimitMini(); },
  abende: renderSessions,
  auswertung: () => { renderOverview(); renderMap(); renderWrapped(); renderWeek(); },
  ziele: () => { renderGoals(); renderDesigns(); },
  mehr: renderMore,
};
let currentView = 'heute';

function showView(name) {
  currentView = name;
  $$('[data-view]').forEach((v) => { v.hidden = v.dataset.view !== name; });
  $$('[data-tab]').forEach((b) => b.setAttribute('aria-current', String(b.dataset.tab === name)));
  VIEWS[name]();
  window.scrollTo({ top: 0 });
}

/** Alles neu zeichnen nach einer Datenänderung. */
function refresh() {
  checkDesigns();
  applyDesign();
  renderHero();
  renderQuick();
  renderLimitMini();
  renderLists();
  VIEWS[currentView]();
}

// ---------- Anstoßen: Toast und Konfetti ----------

const CHEERS = ['Prost!', 'Zum Wohl!', 'Auf den Abend!', 'Cheers!', 'Auf die Runde!', 'Schön, dass du da bist.'];
const CONFETTI_COLORS = ['#e9a23b', '#4a7a33', '#a86d16', '#f8f2e3', '#b5452a', '#1d1914'];
let toastTimer = 0;
let pulseNext = false;

function toast(phrase, detail, party = true) {
  const t = $('#toast');
  t.innerHTML = `<strong>${esc(phrase)}</strong><span>${esc(detail)}</span>`;
  t.hidden = false;
  t.style.animation = 'none';
  void t.offsetWidth;
  t.style.animation = '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, party ? 2600 : 4200);
  if (party) confetti();
}

function cheers(detail) {
  if (!lastSaveOk) return; // Fehlermeldung nicht durch Erfolgsmeldung überdecken
  toast(CHEERS[Math.floor(Math.random() * CHEERS.length)], detail, true);
}

function confetti(count = 34) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const host = $('#confetti');
  for (let i = 0; i < count; i++) {
    const p = document.createElement('i');
    p.style.left = `${40 + Math.random() * 20}%`;
    p.style.width = `${6 + Math.random() * 6}px`;
    p.style.height = `${9 + Math.random() * 9}px`;
    p.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
    p.style.setProperty('--dx', `${(Math.random() - 0.5) * 60}vw`);
    p.style.setProperty('--rot', `${(Math.random() - 0.5) * 900}deg`);
    p.style.animationDelay = `${Math.random() * 0.12}s`;
    host.appendChild(p);
  }
  setTimeout(() => host.replaceChildren(), 2200);
}

// ---------- Heute ----------

// Bierglas: füllt sich mit den Standardgetränken des Abends bis zum Richtwert. Reines Gimmick.
const GLASS_KEY = 'bierbuch.glass';
const GLASS_PATH = 'M16 10 H64 L58 104 Q57.5 108 53 108 H27 Q22.5 108 22 104 Z';
const glassOn = () => localStorage.getItem(GLASS_KEY) !== '0';

$('#glass-toggle').checked = glassOn();
$('#glass-toggle').addEventListener('change', (e) => {
  localStorage.setItem(GLASS_KEY, e.target.checked ? '1' : '0');
  refresh();
});

function glassMarkup(standard) {
  const fill = c.glassFill(standard);
  const note = fill >= 1 ? 'Richtwert erreicht. Pause und Wasser.' : `Richtwert ${c.GLASS_REF} Standardgetränke`;
  return `<div class="glass-wrap">
    <svg class="glass" viewBox="0 0 80 112" role="img" aria-label="${esc(note)}" style="--fill:${fill.toFixed(3)}">
      <defs><clipPath id="glass-clip"><path d="${GLASS_PATH}"/></clipPath></defs>
      <g clip-path="url(#glass-clip)"><g class="glass-fill"><rect class="glass-beer" x="0" y="10" width="80" height="98"/><rect class="glass-foam" x="0" y="10" width="80" height="7"/></g></g>
      <path class="glass-body" d="${GLASS_PATH}"/>
    </svg>
    <p class="glass-cap">${esc(note)}</p>
  </div>`;
}

function renderHero() {
  const now = Date.now();
  const hero = $('#hero');
  const live = c.currentSession(state.drinks, now);
  if (!live) {
    hero.innerHTML = `
      <span class="tag"><span class="dot"></span>Pause</span>
      <p class="hero-title">${state.drinks.length ? 'Noch kein Abend am Laufen.' : 'Willkommen im Bierbuch.'}</p>
      <p class="hero-sub">${state.drinks.length
        ? 'Der nächste Eintrag startet einen neuen Abend.'
        : 'Erfasse dein erstes Getränk. Eine Vorlage aus dem Katalog füllt Name, Stil und % vol für dich aus.'}</p>
      <button id="hero-start" class="btn primary" type="button">Erstes Getränk erfassen</button>`;
    pulseNext = false;
    return;
  }
  const since = c.minutesSinceLast(state.drinks, now);
  hero.innerHTML = `
    <span class="tag live"><span class="dot"></span>Läuft seit ${fmtTime.format(live.start)} Uhr</span>
    <p class="hero-title">${esc(sessionTitle(live))}</p>
    <div class="hero-row">
      <div>
        <p class="hero-num${pulseNext ? ' pulse' : ''}">${nf2.format(live.totals.standard)}</p>
        <p class="hero-unit">Standardgetränke <span class="est">Schätzung</span></p>
      </div>
      ${glassOn() ? glassMarkup(live.totals.standard) : ''}
    </div>
    <p class="hero-sub">${nf0.format(live.totals.count)} Getränke · zuletzt ${agoLabel(since)}${live.places.length ? ` · ${esc(live.places.join(', '))}` : ''}</p>
    ${since >= 60 ? '<p class="hint">Zeit für ein Glas Wasser.</p>' : ''}
    <div class="water-row">
      <span>Wasser: <strong>${state.sessionMeta[live.id]?.water ?? 0}</strong> ${(state.sessionMeta[live.id]?.water ?? 0) === 1 ? 'Glas' : 'Gläser'}</span>
      <button class="btn small" type="button" data-water="${esc(live.id)}">+ Glas Wasser</button>
    </div>`;
  pulseNext = false;
}

function limitMarkup(s) {
  const pct = Math.min(100, Math.round(s.ratio * 100));
  const text = s.level === 'over' ? 'Wochenlimit erreicht.' : `noch ${nf1.format(s.remaining)} übrig`;
  return `
    <div class="meter ${s.level}" role="meter" aria-valuemin="0" aria-valuemax="${s.limit}" aria-valuenow="${s.used.toFixed(2)}" aria-label="Wochenlimit"><div class="meter-bar" style="width:${pct}%"></div></div>
    <p class="meter-text"><strong>${nf1.format(s.used)}</strong> von ${nf1.format(s.limit)} Standardgetränken · ${text}</p>`;
}

function renderLimitMini() {
  const el = $('#limit-mini');
  if (!state.challenge) {
    el.innerHTML = '<p class="muted">Kein Wochenlimit gesetzt. Ein Limit zeigt dir den Stand der Woche.</p>';
    return;
  }
  el.innerHTML = limitMarkup(c.weekLimitStatus(state.drinks, state.challenge.limitStd, Date.now()));
}

function renderQuick() {
  const items = c.recentDistinct(state.drinks, 4);
  $('#quick').innerHTML = items.length
    ? items.map((d) => `
      <button type="button" class="quick-item" data-repeat="${esc(d.id)}">
        ${d.photo ? `<img class="quick-thumb" src="${esc(d.photo)}" alt="">` : ''}
        <span class="quick-name">${esc(d.name)}</span>
        <span class="quick-meta">${esc(d.brand || d.category)} · ${esc(volumeLabel(d.ml))} · ${nf1.format(d.abv)} % vol</span>
        <span class="quick-plus">Erneut erfassen</span>
      </button>`).join('')
    : '<p class="muted">Noch nichts erfasst. Was du einträgst, kannst du hier mit einem Tap wiederholen.</p>';
}

function repeatDrink(id) {
  const src = state.drinks.find((d) => d.id === id);
  if (!src) return;
  const now = new Date().toISOString();
  const draft = c.repeatDraft(src, now);
  draft.session = c.sessionIdForNew(state.drinks, Date.parse(now), uid());
  state.drinks.push({ id: uid(), ...draft });
  save();
  pulseNext = true;
  refresh();
  cheers(`Nochmal ${src.name}`);
}

// ---------- Erfassen: Sheet ----------

const sheet = $('#sheet');
const form = $('#form');
const radio = (name) => form.querySelector(`input[name="${name}"]:checked`)?.value;
const setRadio = (name, value) => {
  const el = form.querySelector(`input[name="${name}"][value="${CSS.escape(value)}"]`);
  if (el) el.checked = true;
};

function fillSessionSelect(selected) {
  const groups = c.groupBySession(state.drinks).reverse();
  $('#f-session').innerHTML = '<option value="">Automatisch zuordnen</option>' + groups
    .map((g) => `<option value="${esc(g.id)}">${esc(sessionTitle(g))} · ${fmtTime.format(g.start)}</option>`)
    .join('');
  $('#f-session').value = groups.some((g) => g.id === selected) ? selected : '';
}

function readDraft() {
  const volume = radio('volume');
  const ml = volume === 'frei' ? parseNum($('#f-free').value) : c.VOLUME_PRESETS[volume];
  const priceRaw = $('#f-price').value.trim();
  const atRaw = $('#f-at').value;
  const rating = Number(radio('rating'));
  return {
    name: $('#f-name').value.trim(),
    category: radio('category'),
    brand: $('#f-brand').value.trim(),
    style: $('#f-style').value.trim(),
    abv: parseNum($('#f-abv').value),
    ml,
    price: priceRaw === '' ? null : parseNum(priceRaw),
    place: $('#f-place').value.trim(),
    at: atRaw ? new Date(atRaw).toISOString() : new Date().toISOString(),
    rating: rating > 0 ? rating : null,
    note: $('#f-note').value.trim(),
    session: $('#f-session').value || null,
    photo: pending.photo || undefined,
    blind: $('#f-blind').checked,
  };
}

function updatePreview() {
  $('#f-free').disabled = radio('volume') !== 'frei';
  const d = readDraft();
  const out = $('#preview');
  if (Number.isFinite(d.ml) && d.ml > 0 && Number.isFinite(d.abv) && d.abv >= 0) {
    out.innerHTML = `≈ <strong>${nf2.format(c.standardDrinks(d.ml, d.abv))}</strong> Standardgetränke · ${nf1.format(c.pureAlcoholGrams(d.ml, d.abv))} g Alkohol (Schätzung)`;
  } else {
    out.textContent = 'Menge und % vol eingeben, dann siehst du die Standardgetränke.';
  }
}

function updatePhotoPreview() {
  const img = $('#photo-preview');
  img.hidden = !pending.photo;
  img.src = pending.photo || '';
  $('#f-photo-clear').hidden = !pending.photo;
}

function showMsg(text, isError = false) {
  const el = $('#msg');
  el.textContent = text;
  el.classList.toggle('error', isError);
}

/** Füllt Kategorie, Name, Marke, Stil, % vol, Menge und ggf. Zutaten aus einer Quelle (Drink, Vorlage, Mix). */
function applySource(src) {
  setRadio('category', src.category ?? 'Bier');
  $('#f-name').value = src.name ?? '';
  $('#f-brand').value = src.brand ?? '';
  $('#f-style').value = src.style ?? '';
  $('#f-abv').value = src.abv != null ? String(src.abv).replace('.', ',') : '';
  const preset = Object.entries(c.VOLUME_PRESETS).find(([, v]) => v === src.ml);
  if (src.ml == null) setRadio('volume', '0.5 l');
  else if (preset) setRadio('volume', preset[0]);
  else { setRadio('volume', 'frei'); $('#f-free').value = String(src.ml); }
  showParts(src.parts);
}

/** Vorlage eines Mischgetränks als Quelle fürs Formular. */
function mixSource(id) {
  const m = state.mixes.find((x) => x.id === id);
  if (!m) return null;
  const t = c.mixTotals(m.parts);
  return { name: m.name, category: 'Mischgetränk', brand: '', style: '', abv: t.abv, ml: t.ml, parts: m.parts };
}

/** Zutaten im Formular anzeigen oder ausblenden. */
function showParts(parts) {
  pending.parts = parts?.length ? parts : undefined;
  $('#parts-box').hidden = !pending.parts;
  sheetParts.set(pending.parts ?? []);
  if (pending.parts) $('#f-parts-total').textContent = mixSummary(c.mixTotals(pending.parts));
}

/** Wer Menge oder % vol von Hand ändert, passt nicht mehr zu den Zutaten: Zutaten fallen weg. */
function dropParts() {
  if (!pending.parts) return;
  pending.parts = undefined;
  $('#parts-box').hidden = true;
}

/** Öffnet das Formular: neu (mit Vorlage oder Wunsch) oder zum Bearbeiten. */
function openSheet({ drink = null, prefill = null, wishId = null } = {}) {
  form.reset();
  pending.photo = drink?.photo ?? '';
  pending.wishId = drink ? null : wishId;
  $('#f-id').value = drink?.id ?? '';
  $('#sheet-title').textContent = drink ? 'Eintrag bearbeiten' : 'Neues Getränk';
  $('#f-submit').textContent = drink ? 'Speichern' : 'Eintragen und anstoßen';
  fillSessionSelect(drink?.session ?? '');

  const src = drink ?? prefill ?? {};
  applySource(src);
  $('#f-price').value = src.price != null ? String(src.price).replace('.', ',') : '';
  $('#f-place').value = src.place ?? (drink ? '' : (state.drinks.at(-1)?.place ?? ''));
  $('#f-at').value = localInputValue(drink ? new Date(drink.at) : new Date());
  setRadio('rating', String(src.rating ?? 0));
  $('#f-note').value = src.note ?? '';
  $('#f-custom').checked = false;
  $('#f-blind').checked = !!src.blind;
  renderKatalog();
  showMsg('');
  updatePhotoPreview();
  updatePreview();
  sheet.showModal();
}

function closeSheet() {
  sheet.close();
  pending.wishId = null;
}

function saveCustom(d) {
  const exists = state.customs.some((x) => x.name === d.name && x.brand === d.brand && x.ml === d.ml && x.abv === d.abv);
  if (exists) return;
  state.customs.push({ id: uid(), name: d.name, category: d.category, brand: d.brand, style: d.style, abv: d.abv, ml: d.ml });
}

function fileToThumb(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, 480 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Bild nicht lesbar')); };
    img.src = url;
  });
}

form.addEventListener('change', (e) => {
  if (e.target.name === 'category') renderKatalog();
  if (e.target.name === 'volume') dropParts();
  updatePreview();
});
form.addEventListener('input', (e) => {
  // Eingaben in der Zutatenliste selbst ändern die Zutaten, nicht die Menge von Hand.
  if (!e.target.closest('#parts-box') && (e.target.id === 'f-abv' || e.target.id === 'f-free')) dropParts();
  updatePreview();
});

$('#f-photo').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    pending.photo = await fileToThumb(file);
    updatePhotoPreview();
  } catch {
    showMsg('Das Foto konnte nicht gelesen werden.', true);
  }
});
$('#f-photo-clear').addEventListener('click', () => {
  pending.photo = '';
  updatePhotoPreview();
});

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const d = readDraft();
  const errors = c.validateDrink(d);
  if (d.price !== null && !(d.price >= 0)) errors.push('Preis ungültig');
  if (errors.length) {
    showMsg(errors.join(' · '), true);
    return;
  }

  const editId = $('#f-id').value;
  if (editId) {
    const i = state.drinks.findIndex((x) => x.id === editId);
    if (i >= 0) {
      const old = state.drinks[i];
      state.drinks[i] = { ...old, ...d, id: editId, session: d.session ?? old.session, parts: pending.parts };
    }
    save();
    closeSheet();
    refresh();
    toast('Gespeichert', d.name, false);
    return;
  }

  const session = d.session ?? c.sessionIdForNew(state.drinks, Date.parse(d.at), uid());
  state.drinks.push({ id: uid(), ...d, session, parts: pending.parts });
  if ($('#f-custom').checked) saveCustom(d);
  if (d.place && !state.places.some((p) => p.name.toLowerCase() === d.place.toLowerCase())) {
    state.places.push({ id: uid(), name: d.place });
  }
  if (pending.wishId) {
    const w = state.wishes.find((x) => x.id === pending.wishId);
    if (w) w.done = true;
  }
  save();
  closeSheet();
  pulseNext = true;
  refresh();
  cheers(`${d.name}, ${nf2.format(c.standardDrinks(d.ml, d.abv))} Standardgetränke`);
});

// ---------- Abende ----------

const selectedSessions = new Set();

function renderSessions() {
  const q = $('#search').value.trim().toLowerCase();
  const place = $('#place-filter').value;
  const range = { from: $('#date-from').value, to: $('#date-to').value, minRating: Number($('#min-rating').value) };
  const match = (d) =>
    (!place || (d.place ?? '').trim() === place) &&
    c.matchesDateRating(d, range) &&
    (!q || [d.name, d.brand, d.style, d.place, d.note].some((x) => String(x ?? '').toLowerCase().includes(q)));

  const groups = c.groupBySession(state.drinks).reverse();
  const shown = groups.filter((g) => g.drinks.some(match));
  for (const id of [...selectedSessions]) if (!groups.some((g) => g.id === id)) selectedSessions.delete(id);

  $('#sessions').innerHTML = shown.length
    ? shown.map((g, i) => sessionCard(g, i, match)).join('')
    : `<p class="empty">${state.drinks.length ? 'Keine Treffer.' : 'Noch keine Abende. Der erste Eintrag legt automatisch einen an.'}</p>`;
  updateMergeBar();
}

const PENCIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>';
const CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

function drinkRow(d) {
  const meta = blinded(d)
    ? volumeLabel(d.ml)
    : [d.brand, d.style, volumeLabel(d.ml), `${nf1.format(d.abv)} % vol`].filter(Boolean).join(' · ');
  return `
    <li>
      <span class="dtime">${fmtTime.format(Date.parse(d.at))}</span>
      ${d.photo ? `<img class="thumb" src="${esc(d.photo)}" alt="">` : ''}
      <span class="dinfo">
        <span class="dname">${esc(shownName(d))}${d.blind ? ' <span class="blind">Blind</span>' : ''}</span>
        <span class="dmeta">${esc(meta)}</span>
        ${d.place ? `<span class="dmeta">${esc(d.place)}</span>` : ''}
        ${d.note ? `<span class="dmeta note">${esc(d.note)}</span>` : ''}
      </span>
      <span class="dright">
        <span class="dstars" aria-label="${d.rating ? `${d.rating} von 5 Sternen` : 'ohne Bewertung'}">${d.rating ? '★'.repeat(d.rating) : ''}</span>
        <span class="dstd">${nf2.format(c.standardDrinks(d.ml, d.abv))}</span>
        <span class="row-actions">
          <button class="mini" type="button" data-edit="${esc(d.id)}" aria-label="${esc(d.name)} bearbeiten">${PENCIL}</button>
          <button class="mini danger" type="button" data-delete="${esc(d.id)}" aria-label="${esc(d.name)} löschen">${CROSS}</button>
        </span>
      </span>
    </li>`;
}

function sessionCard(g, i, match) {
  const m = state.sessionMeta[g.id] ?? {};
  const rows = g.drinks.filter(match).map(drinkRow).join('');
  return `
    <article class="session t${i % 3}">
      <header>
        <label class="pick-session"><input type="checkbox" data-select="${esc(g.id)}" ${selectedSessions.has(g.id) ? 'checked' : ''}><span class="sr">Abend für das Zusammenführen auswählen</span></label>
        <div>
          <h3 class="s-title">${esc(sessionTitle(g))}${isToday(g.start) ? '<span class="sticker">Heute</span>' : ''}</h3>
          <p class="s-meta">${fmtTime.format(g.start)}–${fmtTime.format(g.end)} Uhr${g.places.length ? ` · ${esc(g.places.join(', '))}` : ''}${m.guests ? ` · Gäste: ${esc(m.guests)}` : ''}</p>
          <p class="s-tags">${m.motto ? `<span class="motto">${esc(m.motto)}</span>` : ''}${c.isSafePlaylist(m.playlist) ? ` <a class="link" href="${esc(m.playlist)}" target="_blank" rel="noopener">Playlist öffnen</a>` : ''}</p>
        </div>
        <div class="s-actions">
          <button class="btn small ghost" type="button" data-edit-session="${esc(g.id)}">Titel &amp; Gäste</button>
          ${g.drinks.some((d) => d.blind) && !m.revealed ? `<button class="btn small ghost" type="button" data-reveal="${esc(g.id)}">Blindprobe auflösen</button>` : ''}
          <button class="btn small" type="button" data-recap="${esc(g.id)}">Rückblick</button>
        </div>
      </header>
      <ol class="drinks">${rows}</ol>
      <footer>
        <span>${nf0.format(g.totals.count)} Getränke · ${nf1.format(g.totals.ml / 1000)} l</span>
        <span><strong>${nf1.format(g.totals.standard)}</strong> Standardgetränke (Schätzung)</span>
      </footer>
    </article>`;
}

function updateMergeBar() {
  const n = selectedSessions.size;
  $('#merge').hidden = n < 2;
  $('#merge-count').textContent = String(n);
}

function mergeSelected() {
  const ids = [...selectedSessions];
  if (ids.length < 2) return;
  const groups = c.groupBySession(state.drinks).filter((g) => ids.includes(g.id));
  const target = groups[0].id;
  if (!confirm(`${ids.length} Abende zu einem zusammenführen?`)) return;
  for (const d of state.drinks) if (ids.includes(d.session)) d.session = target;
  const guests = new Set(
    ids.flatMap((id) => (state.sessionMeta[id]?.guests ?? '').split(',').map((s) => s.trim()).filter(Boolean)),
  );
  const keep = state.sessionMeta[target] ?? {};
  state.sessionMeta[target] = { ...keep, guests: [...guests].join(', ') };
  for (const id of ids) if (id !== target) delete state.sessionMeta[id];
  selectedSessions.clear();
  save();
  refresh();
  toast('Zusammengeführt', `${ids.length} Abende sind jetzt einer.`, true);
}

function openSessionDialog(id) {
  const g = c.groupBySession(state.drinks).find((x) => x.id === id);
  const m = state.sessionMeta[id] ?? {};
  $('#sd-id').value = id;
  $('#sd-title').value = m.title ?? '';
  $('#sd-guests').value = m.guests ?? '';
  $('#sd-motto').value = m.motto ?? '';
  $('#sd-playlist').value = m.playlist ?? '';
  const later = g ? [...g.drinks].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(1) : [];
  $('#sd-split').innerHTML = '<option value="">Nicht trennen</option>'
    + later.map((d) => `<option value="${esc(d.at)}">${fmtTime.format(Date.parse(d.at))} · ${esc(d.name)}</option>`).join('');
  $('#sd-split').value = '';
  $('#sd-hint').textContent = g ? `${fmtDay.format(g.start)} · ${g.drinks.length} Einträge` : '';
  $('#session-dialog').showModal();
}

$('#session-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const id = $('#sd-id').value;
  const playlist = $('#sd-playlist').value.trim();
  if (playlist && !/^https:\/\/\S+$/.test(playlist)) {
    toast('Hinweis', 'Der Playlist-Link muss mit https:// beginnen.', false);
    return;
  }
  state.sessionMeta[id] = {
    ...(state.sessionMeta[id] ?? {}),
    title: $('#sd-title').value.trim(),
    guests: $('#sd-guests').value.trim(),
    motto: $('#sd-motto').value,
    playlist,
  };
  const splitAt = $('#sd-split').value;
  if (splitAt) {
    const r = c.splitSession(state.drinks, id, splitAt, uid());
    if (r.moved) {
      state.drinks = r.drinks;
      toast('Abend getrennt', `${r.moved} ${r.moved === 1 ? 'Eintrag bildet' : 'Einträge bilden'} jetzt einen neuen Abend.`, false);
    } else {
      toast('Nicht getrennt', 'Ab diesem Zeitpunkt bleibt vor dem Schnitt nichts übrig. Die Uhrzeiten sind minutengenau.', false);
    }
  }
  save();
  $('#session-dialog').close();
  refresh();
});

function deleteDrink(id) {
  const d = state.drinks.find((x) => x.id === id);
  if (!d) return;
  const index = state.drinks.indexOf(d);
  state.drinks.splice(index, 1);
  save();
  refresh();
  undoToast(`„${d.name}“ gelöscht`, () => {
    state.drinks.splice(Math.min(index, state.drinks.length), 0, d);
    save();
    refresh();
  });
}

// Kurze Meldung mit „Rückgängig“. Ersetzt die Bestätigungsabfrage beim Löschen.
let undoTimer;
function undoToast(text, onUndo) {
  const box = $('#undo');
  $('#undo-text').textContent = text;
  $('#undo-btn').onclick = () => {
    box.hidden = true;
    clearTimeout(undoTimer);
    onUndo();
  };
  box.hidden = false;
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => { box.hidden = true; }, 6000);
}

$('#search').addEventListener('input', renderSessions);
$('#place-filter').addEventListener('change', renderSessions);
['#date-from', '#date-to', '#min-rating'].forEach((sel) => $(sel).addEventListener('change', renderSessions));
$('#sessions').addEventListener('change', (e) => {
  const box = e.target.closest('[data-select]');
  if (!box) return;
  if (box.checked) selectedSessions.add(box.dataset.select);
  else selectedSessions.delete(box.dataset.select);
  updateMergeBar();
});

// ---------- Auswertung ----------

function renderOverview() {
  const now = Date.now();
  const card = (label, period) => {
    const t = c.totals(c.inRange(state.drinks, c.periodBounds(now, period)));
    return `
      <article class="stat">
        <h3>${label}</h3>
        <p class="big">${nf1.format(t.standard)}</p>
        <p class="unit">Standardgetränke <span class="est">Schätzung</span></p>
        <p class="sub">${nf0.format(t.count)} Getränke · ${nf1.format(t.ml / 1000)} l</p>
      </article>`;
  };
  $('#stats').innerHTML = card('Heute', 'today') + card('Woche', 'week') + card('Monat', 'month');

  const days = c.dailyTotals(state.drinks, now, 7);
  const max = Math.max(1, ...days.map((d) => d.standard));
  const W = 320;
  const H = 150;
  const pad = 20;
  const bw = (W - pad * 2) / 7;
  const bars = days.map((d, i) => {
    const h = d.standard > 0 ? Math.max(4, (d.standard / max) * (H - pad - 22)) : 0;
    const x = pad + i * bw + bw * 0.2;
    const y = H - pad - h;
    const label = fmtWeekday.format(d.from).replace('.', '');
    return `
      <rect class="${i === 6 ? 'bar today' : 'bar'}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(bw * 0.6).toFixed(1)}" height="${h.toFixed(1)}" rx="3"/>
      ${d.standard > 0 ? `<text class="val" x="${(x + bw * 0.3).toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle">${nf1.format(d.standard)}</text>` : ''}
      <text class="axis" x="${(x + bw * 0.3).toFixed(1)}" y="${H - 4}" text-anchor="middle">${label}</text>`;
  }).join('');
  $('#chart').innerHTML = `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Standardgetränke der letzten sieben Tage">
    <line class="grid" x1="${pad}" x2="${W - pad}" y1="${H - pad}" y2="${H - pad}"/>${bars}</svg></div>`;

  const cur = c.totals(c.inRange(state.drinks, c.periodBounds(now, 'month')));
  const prev = c.totals(c.inRange(state.drinks, c.previousMonthComparable(now)));
  const diff = cur.standard - prev.standard;
  const sign = diff > 0.05 ? '+' : diff < -0.05 ? '−' : '±';
  $('#compare').innerHTML = `
    <p class="delta">${sign}${nf1.format(Math.abs(diff))} Standardgetränke</p>
    <p class="compare-sub">Dieser Monat ${nf1.format(cur.standard)} (${nf0.format(cur.count)} Getränke). Vormonat bis zum gleichen Tag ${nf1.format(prev.standard)} (${nf0.format(prev.count)} Getränke).</p>`;

  const best = c.bestSession(c.groupBySession(state.drinks));
  $('#best').innerHTML = best
    ? `<span class="kicker">Abend mit den meisten Einträgen</span>
       <h3>${esc(sessionTitle(best))}</h3>
       <p class="best-num">${nf0.format(best.totals.count)} <small>Getränke</small></p>
       <p class="muted">${fmtTime.format(best.start)}–${fmtTime.format(best.end)} Uhr${best.places.length ? ` · ${esc(best.places.join(', '))}` : ''} · ${nf1.format(best.totals.standard)} Standardgetränke (Schätzung)</p>`
    : '<span class="kicker">Abende</span><p class="muted">Sobald der erste Abend da ist, steht er hier.</p>';

  const s = c.summarize(state.drinks);
  const fav = (x) => (x ? `${esc(x.key)} <small>${nf0.format(x.count)}×</small>` : '–');
  $('#favs').innerHTML = `
    <dt>Lieblingsstil</dt><dd>${fav(s.favoriteStyle)}</dd>
    <dt>Lieblingsbrauerei</dt><dd>${fav(s.favoriteBrewery)}</dd>
    <dt>Ø Bewertung</dt><dd>${s.avgRating == null ? '–' : `${nf1.format(s.avgRating)} <small>von 5</small>`}</dd>
    <dt>Verschiedene Biere</dt><dd>${nf0.format(s.distinctBeers)}</dd>
    <dt>Abende</dt><dd>${nf0.format(c.groupBySession(state.drinks).length)}</dd>`;
}

// ---------- Jahresrückblick ----------

const MONTHS = Array.from({ length: 12 }, (_, m) =>
  new Intl.DateTimeFormat('de-DE', { month: 'long' }).format(new Date(2026, m, 1)));

function wrappedYears() {
  const years = [...new Set(state.drinks.map((d) => new Date(Date.parse(d.at)).getFullYear()))].sort((a, b) => b - a);
  return years.length ? years : [new Date().getFullYear()];
}

/** Zeilen des Rückblicks als Liste aus [Beschriftung, Wert, optionaler Zusatz]. */
function wrappedRows(w, withPlace = true) {
  const rows = [['Abende', nf0.format(w.evenings)]];
  rows.push(['Lieblingsstil', w.favoriteStyle ?? '–']);
  rows.push(['Lieblingsbrauerei', w.favoriteBrewery ?? '–']);
  if (withPlace) rows.push(['Lieblingsort', w.favoritePlace ? w.favoritePlace.key : '–']);
  if (w.longestEvening) {
    const h = Math.floor(w.longestEvening.durationMin / 60);
    const m = w.longestEvening.durationMin % 60;
    rows.push(['Längster Abend', `${h} Std ${m} Min`, `${nf0.format(w.longestEvening.count)} Getränke`]);
  }
  rows.push(['Neue Biere', nf0.format(w.discoveries.count), w.discoveries.names.slice(0, 4).join(', ')]);
  if (w.bestStyle) rows.push(['Beste Bewertung', w.bestStyle.key, `Ø ${nf1.format(w.bestStyle.avg)} von 5`]);
  if (w.busiestMonth) rows.push(['Stärkster Monat', MONTHS[w.busiestMonth.month], `${nf0.format(w.busiestMonth.count)} Getränke`]);
  return rows;
}

function renderWrapped() {
  const sel = $('#wr-year');
  const years = wrappedYears();
  const current = Number(sel.value);
  sel.innerHTML = years.map((y) => `<option value="${y}">${y}</option>`).join('');
  sel.value = String(years.includes(current) ? current : years[0]);
  const w = c.yearSummary(state.drinks, Number(sel.value));

  if (!w.count) {
    $('#wr-body').innerHTML = '<p class="muted">Für dieses Jahr gibt es noch keine Einträge.</p>';
    return;
  }
  const rows = wrappedRows(w)
    .map(([label, value, extra]) => `<div class="wr-row"><span>${esc(label)}</span><strong>${esc(value)}${extra ? `<small>${esc(extra)}</small>` : ''}</strong></div>`)
    .join('');
  $('#wr-body').innerHTML = `
    <div class="wr-hero">
      <p class="wr-kicker">${w.year} in Zahlen</p>
      <p class="wr-big">${nf1.format(w.standard)}</p>
      <p class="wr-unit">Standardgetränke (Schätzung) in ${nf0.format(w.count)} Getränken</p>
    </div>
    ${rows}`;
}

/** Bild im Etikett-Stil, 1080 × 1350 px, zum Teilen. */
function drawWrapped(w, withPlace) {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const x = canvas.getContext('2d');
  const clip = (s, n = 30) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s));

  x.fillStyle = '#efe6d2';
  x.fillRect(0, 0, W, H);
  x.strokeStyle = '#1d1914';
  x.lineWidth = 6;
  x.strokeRect(40, 40, W - 80, H - 80);
  x.lineWidth = 2;
  x.strokeRect(62, 62, W - 124, H - 124);

  x.fillStyle = '#d9962b';
  x.fillRect(40, 40, W - 80, 340);
  x.fillStyle = '#1d1914';
  x.font = '800 40px Archivo, Arial, sans-serif';
  x.fillText('BIERBUCH · JAHRESRÜCKBLICK', 100, 120);
  x.font = '800 170px Fraunces, Georgia, serif';
  x.fillText(String(w.year), 96, 280);

  x.font = '800 230px Fraunces, Georgia, serif';
  x.fillText(nf1.format(w.standard), 96, 640);
  x.font = '700 44px Archivo, Arial, sans-serif';
  x.fillText('Standardgetränke (Schätzung)', 100, 712);

  let y = 800;
  for (const [label, value, extra] of wrappedRows(w, withPlace).slice(0, 7)) {
    x.textAlign = 'left';
    x.fillStyle = '#6e5f4b';
    x.font = '500 38px Archivo, Arial, sans-serif';
    x.fillText(label, 100, y);
    x.textAlign = 'right';
    x.fillStyle = '#1d1914';
    x.font = '800 42px Fraunces, Georgia, serif';
    x.fillText(clip(value, 26), W - 100, y);
    if (extra) {
      x.font = '500 26px Archivo, Arial, sans-serif';
      x.fillStyle = '#6e5f4b';
      x.fillText(clip(extra, 40), W - 100, y + 30);
    }
    x.textAlign = 'left';
    y += 82;
  }

  x.textAlign = 'left';
  x.fillStyle = '#6e5f4b';
  x.font = '500 24px Archivo, Arial, sans-serif';
  x.fillText('Standardgetränke sind Schätzungen (10 g reiner Alkohol). Keine medizinische Aussage.', 100, H - 110);
  return canvas;
}

$('#wr-year').addEventListener('change', renderWrapped);

$('#wr-save').addEventListener('click', async () => {
  const year = Number($('#wr-year').value);
  const w = c.yearSummary(state.drinks, year);
  if (!w.count) {
    toast('Hinweis', 'Für dieses Jahr gibt es nichts zu zeigen.', false);
    return;
  }
  await document.fonts?.ready;
  drawWrapped(w, $('#wr-places').checked).toBlob((blob) => {
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: `bierbuch-${year}.png` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/png');
});

// ---------- Abend- und Wochen-Rückblick ----------

const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const PLACE_LABELS = ['Orte', 'Lieblingsort'];
const shortDate = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' });
let weekOffset = 0; // 0 = diese Woche, -1 = letzte Woche, …
let recapCurrent = null; // { model, file, placesId }

/** Einheitliches Modell für Bild und Anzeige: kicker, title, big, unit, rows, footer. */
function recapRows(model, showPlaces) {
  return model.rows.filter(([label]) => showPlaces || !PLACE_LABELS.includes(label));
}

function recapMarkup(model) {
  // Die Anzeige zeigt alle Zeilen. Der Haken „Orte im Bild zeigen“ wirkt nur auf das Bild.
  const rows = model.rows
    .map(([l, v, x]) => `<div class="wr-row"><span>${esc(l)}</span><strong>${esc(v)}${x ? `<small>${esc(x)}</small>` : ''}</strong></div>`)
    .join('');
  return `
    <div class="wr-hero">
      <p class="wr-kicker">${esc(model.kicker)}</p>
      <p class="recap-title">${esc(model.title)}</p>
      <p class="wr-big">${esc(model.big)}</p>
      <p class="wr-unit">${esc(model.unit)}</p>
    </div>
    ${rows}`;
}

function sessionRecapModel(g) {
  const r = c.sessionRecap(g);
  const rows = [
    ['Dauer', `${Math.floor(r.durationMin / 60)} Std ${r.durationMin % 60} Min`, `${nf0.format(r.count)} Getränke`],
    ['Lieblingsstil', r.favoriteStyle ?? '–'],
    ['Lieblingsbrauerei', r.favoriteBrewery ?? '–'],
    ['Orte', g.places.join(', ') || '–'],
  ];
  if (r.topRated) rows.push(['Beste Bewertung', r.topRated.name, `${r.topRated.rating} von 5 Sternen`]);
  const meta = state.sessionMeta[g.id] ?? {};
  if (meta.motto) rows.push(['Motto', meta.motto]);
  if (meta.water) rows.push(['Wasser', `${meta.water} ${meta.water === 1 ? 'Glas' : 'Gläser'}`]);
  return {
    kicker: `${fmtDay.format(r.start)} · ${fmtTime.format(r.start)}–${fmtTime.format(r.end)} Uhr`,
    title: sessionTitle(g),
    big: nf1.format(r.standard),
    unit: `Standardgetränke (Schätzung) · ${nf1.format(r.ml / 1000)} l`,
    rows,
    file: `bierbuch-abend-${new Date(r.start).toISOString().slice(0, 10)}.png`,
  };
}

function openSessionRecap(id) {
  const g = c.groupBySession(state.drinks).find((x) => x.id === id);
  if (!g) return;
  recapCurrent = { model: sessionRecapModel(g), file: sessionRecapModel(g).file };
  $('#recap-body').innerHTML = recapMarkup(recapCurrent.model);
  $('#recap-dialog').showModal();
}

$('#recap-places').addEventListener('change', () => {
  if (!recapCurrent) return;
  $('#recap-body').innerHTML = recapMarkup(recapCurrent.model);
});

function weekRecapModel() {
  const ref = Date.now() + weekOffset * 7 * 86400_000;
  const r = c.weekRecap(state.drinks, ref);
  const to = new Date(r.to - 1);
  const from = new Date(r.from);
  const rows = [['Abende', nf0.format(r.evenings)]];
  if (r.count) {
    rows.push(['Lieblingsstil', r.favoriteStyle ?? '–']);
    rows.push(['Lieblingsbrauerei', r.favoriteBrewery ?? '–']);
    rows.push(['Orte', r.favoritePlace?.key ?? '–']);
    if (r.busiestDay) rows.push(['Stärkster Tag', WEEKDAYS[r.busiestDay.weekday], `${nf0.format(r.busiestDay.count)} Getränke`]);
    if (r.avgRating != null) rows.push(['Ø Bewertung', `${nf1.format(r.avgRating)} von 5`]);
  }
  const sign = r.diff > 0.05 ? '+' : r.diff < -0.05 ? '−' : '±';
  rows.push(['Vorwoche', `${sign}${nf1.format(Math.abs(r.diff))} Std`, `Vorwoche ${nf1.format(r.previousStandard)} Standardgetränke`]);
  return {
    kicker: `${shortDate.format(from)} – ${shortDate.format(to)}`,
    title: weekOffset === 0 ? 'Diese Woche' : weekOffset === -1 ? 'Letzte Woche' : `vor ${-weekOffset} Wochen`,
    big: nf1.format(r.standard),
    unit: `Standardgetränke (Schätzung) in ${nf0.format(r.count)} Getränken`,
    rows,
    file: `bierbuch-woche-${from.toISOString().slice(0, 10)}.png`,
    empty: r.count === 0,
  };
}

function renderWeek() {
  const m = weekRecapModel();
  $('#wk-label').textContent = m.kicker;
  $('#wk-next').disabled = weekOffset >= 0;
  $('#wk-body').innerHTML = m.empty
    ? '<p class="muted">In dieser Woche gibt es noch keine Einträge.</p>'
    : recapMarkup(m);
  recapCurrent = { model: m, file: m.file, weekly: true };
}

$('#wk-places').addEventListener('change', renderWeek);

/** Bild im Etikett-Stil zum Teilen. Die Rückblick-Modelle bringen ihre Zeilen mit. */
function drawRecap(model, showPlaces) {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const x = canvas.getContext('2d');
  const clip = (s, n) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s));

  x.fillStyle = '#efe6d2';
  x.fillRect(0, 0, W, H);
  x.strokeStyle = '#1d1914';
  x.lineWidth = 6;
  x.strokeRect(40, 40, W - 80, H - 80);
  x.lineWidth = 2;
  x.strokeRect(62, 62, W - 124, H - 124);

  x.fillStyle = '#d9962b';
  x.fillRect(40, 40, W - 80, 340);
  x.fillStyle = '#1d1914';
  x.font = '800 36px Archivo, Arial, sans-serif';
  x.fillText(clip(model.kicker.toUpperCase(), 44), 100, 120);
  x.font = '800 104px Fraunces, Georgia, serif';
  x.fillText(clip(model.title, 22), 96, 250);
  x.font = '700 110px Fraunces, Georgia, serif';
  x.fillText(model.big, 96, 420);
  x.font = '700 40px Archivo, Arial, sans-serif';
  x.fillText(clip(model.unit, 46), 100, 480);

  let y = 580;
  for (const [label, value, extra] of recapRows(model, showPlaces).slice(0, 8)) {
    x.textAlign = 'left';
    x.fillStyle = '#6e5f4b';
    x.font = '500 36px Archivo, Arial, sans-serif';
    x.fillText(label, 100, y);
    x.textAlign = 'right';
    x.fillStyle = '#1d1914';
    x.font = '800 40px Fraunces, Georgia, serif';
    x.fillText(clip(value, 26), W - 100, y);
    if (extra) {
      x.font = '500 25px Archivo, Arial, sans-serif';
      x.fillStyle = '#6e5f4b';
      x.fillText(clip(extra, 44), W - 100, y + 28);
    }
    x.textAlign = 'left';
    y += 90;
  }

  x.fillStyle = '#6e5f4b';
  x.font = '500 24px Archivo, Arial, sans-serif';
  x.fillText('Standardgetränke sind Schätzungen (10 g reiner Alkohol). Keine medizinische Aussage.', 100, H - 110);
  return canvas;
}

function saveRecap() {
  if (!recapCurrent || recapCurrent.model.empty) {
    toast('Hinweis', 'Nichts zum Speichern.', false);
    return;
  }
  const showPlaces = recapCurrent.weekly ? $('#wk-places').checked : $('#recap-places').checked;
  const { model, file } = recapCurrent;
  document.fonts?.ready.then(() => {
    drawRecap(model, showPlaces).toBlob((blob) => {
      const url = URL.createObjectURL(blob);
      const a = Object.assign(document.createElement('a'), { href: url, download: file });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  });
}

$('#recap-save').addEventListener('click', () => { recapCurrent = { ...recapCurrent, weekly: false }; saveRecap(); });
$('#wk-save').addEventListener('click', () => { recapCurrent = { model: weekRecapModel(), file: weekRecapModel().file, weekly: true }; saveRecap(); });

// ---------- Schnellauswahl, Bingo, Party ----------

/** Katalog-Chips passend zur gewählten Kategorie. */
function renderKatalog() {
  const cat = radio('category');
  $('#katalog').innerHTML = KATALOG
    .map((k, i) => ({ k, i }))
    .filter(({ k }) => k.category === cat)
    .map(({ k, i }) => `<button type="button" class="kat-chip" data-kat="${i}">${esc(k.name)}<small>${nf1.format(k.abv)} % · ${k.ml} ml</small></button>`)
    .join('');
}

function applyKatalog(i) {
  const k = KATALOG[i];
  if (!k) return;
  setRadio('category', k.category);
  $('#f-name').value = k.name;
  $('#f-style').value = k.style;
  $('#f-abv').value = k.abv.toFixed(1).replace('.', ',');
  const preset = Object.entries(c.VOLUME_PRESETS).find(([, v]) => v === k.ml);
  if (preset) setRadio('volume', preset[0]);
  else { setRadio('volume', 'frei'); $('#f-free').value = String(k.ml); }
  updatePreview();
}

/** Blindprobe: Name und Marke sind verborgen, solange der Abend nicht aufgelöst ist. */
const blinded = (d) => Boolean(d.blind) && !state.sessionMeta[d.session]?.revealed;
const shownName = (d) => (blinded(d) ? 'Blindprobe' : d.name);

function revealSession(id) {
  const m = state.sessionMeta[id] ?? {};
  state.sessionMeta[id] = { ...m, revealed: true };
  save();
  refresh();
  toast('Aufgelöst', 'Die Blindproben sind jetzt sichtbar.', true);
}

function addWater(id) {
  const m = state.sessionMeta[id] ?? {};
  state.sessionMeta[id] = { ...m, water: (m.water ?? 0) + 1 };
  save();
  refresh();
  toast('Gut gemacht', 'Wasser hält den Abend angenehm.', false);
}

/** Bingo für den laufenden Abend, sonst für den letzten. */
function renderBingo() {
  const el = $('#bingo');
  const live = c.currentSession(state.drinks, Date.now()) ?? c.groupBySession(state.drinks).at(-1);
  if (!live) {
    el.innerHTML = '<p class="muted">Der erste Eintrag startet einen Abend und damit das Bingo.</p>';
    return;
  }
  const cells = c.bingoCard(state.drinks, live.id, state.sessionMeta[live.id]?.water ?? 0);
  const done = cells.filter((x) => x.done).length;
  el.innerHTML = `
    <p class="muted">${esc(sessionTitle(live))} · <strong>${done}</strong> von 9</p>
    <div class="bingo">${cells.map((x) => `<div class="bingo-cell ${x.done ? 'done' : ''}">
      ${x.done ? '<span class="bingo-mark" aria-hidden="true">✓</span>' : ''}
      <span class="sr">${x.done ? 'erledigt: ' : 'offen: '}</span>${esc(x.label)}</div>`).join('')}</div>`;
}

// ---------- Ziele ----------

function renderGoals() {
  const ch = state.challenge;
  $('#limit-input').value = ch ? String(ch.limitStd).replace('.', ',') : '';
  $('#limit-status').innerHTML = ch
    ? limitMarkup(c.weekLimitStatus(state.drinks, ch.limitStd, Date.now()))
    : '<p class="muted">Lege ein Wochenlimit in Standardgetränken fest. Die App zeigt den Stand, ohne zu urteilen.</p>';

  $('#wishes').innerHTML = state.wishes.length
    ? state.wishes.map((w) => `
      <li class="wish ${w.done ? 'done' : ''}">
        <div>
          <span class="wish-name">${esc(w.name)}</span>
          <span class="dmeta">${esc([w.brand, w.style].filter(Boolean).join(' · ') || ' ')}</span>
        </div>
        <div class="wish-actions">
          ${w.done ? '' : `<button class="btn small" type="button" data-wish-try="${esc(w.id)}">Erfassen</button>`}
          <button class="btn small ghost" type="button" data-wish-toggle="${esc(w.id)}">${w.done ? 'Zurück' : 'Erledigt'}</button>
          <button class="mini danger" type="button" data-wish-del="${esc(w.id)}" aria-label="Wunsch löschen">${CROSS}</button>
        </div>
      </li>`).join('')
    : '<li class="muted">Noch keine Wünsche. Was du mal probieren willst, kommt hierhin.</li>';

  const done = state.wishes.filter((w) => w.done).length;
  const list = c.badges(state.drinks, done);
  $('#badge-count').textContent = `${list.filter((b) => b.earned).length} von ${list.length}`;
  $('#badges').innerHTML = list.map((b) => `
    <div class="badge ${b.earned ? 'earned' : ''}">
      <strong>${esc(b.label)}</strong>
      <span class="dmeta">${esc(b.hint)}</span>
      <div class="meter slim"><div class="meter-bar" style="width:${Math.round((b.progress / b.need) * 100)}%"></div></div>
    </div>`).join('');
}

$('#limit-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const n = parseNum($('#limit-input').value);
  if (!(n > 0 && n <= 200)) {
    toast('Hinweis', 'Bitte ein Limit zwischen 0 und 200 eingeben.', false);
    return;
  }
  state.challenge = { limitStd: n };
  save();
  refresh();
});
$('#limit-clear').addEventListener('click', () => {
  state.challenge = null;
  save();
  refresh();
});

$('#wish-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('#wish-name').value.trim();
  if (!name) return;
  state.wishes.push({ id: uid(), name, brand: $('#wish-brand').value.trim(), style: '', done: false });
  save();
  $('#wish-form').reset();
  refresh();
});

function tryWish(id) {
  const w = state.wishes.find((x) => x.id === id);
  if (!w) return;
  openSheet({ prefill: { name: w.name, brand: w.brand, style: w.style }, wishId: id });
}

// ---------- Mehr: Orte, Vorlagen, Daten ----------

function renderLists() {
  const drinkPlaces = state.drinks.map((d) => d.place);
  const places = [...new Set([...state.places.map((p) => p.name), ...drinkPlaces].map((v) => String(v ?? '').trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'de'));
  const all = [...state.drinks, ...state.customs];
  const list = (values) => [...new Set(values.map((v) => String(v ?? '').trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'de'))
    .map((v) => `<option value="${esc(v)}">`).join('');
  $('#names-list').innerHTML = list(all.map((d) => d.name));
  $('#brands-list').innerHTML = list(all.map((d) => d.brand));
  $('#styles-list').innerHTML = list(all.map((d) => d.style));
  $('#places-list').innerHTML = list(places);

  const filter = $('#place-filter');
  const current = filter.value;
  filter.innerHTML = '<option value="">Alle Orte</option>' + places.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join('');
  filter.value = places.includes(current) ? current : '';

  $('#custom-pick').innerHTML = '<option value="">Aus eigenen Getränken …</option>' +
    state.customs.map((x) => `<option value="${esc(x.id)}">${esc(x.name)} · ${esc(x.brand)} · ${nf1.format(x.abv)} %</option>`).join('') +
    state.mixes.map((m) => {
      const t = c.mixTotals(m.parts);
      return `<option value="mix:${esc(m.id)}">Mix: ${esc(m.name)} · ${nf0.format(t.ml)} ml · ${nf1.format(t.abv)} %</option>`;
    }).join('');
}

function renderMore() {
  const counts = (name) => state.drinks.filter((d) => (d.place ?? '').trim() === name).length;
  $('#places').innerHTML = state.places.length
    ? state.places.map((p) => `
      <li><span><span class="dname">${esc(p.name)}</span> <span class="dmeta">${counts(p.name)} Einträge${Number.isFinite(p.lat) ? ' · Standort gesetzt' : ''}</span></span>
        <span class="row-actions">
          <button class="btn small ghost" type="button" data-place-geo="${esc(p.id)}">${Number.isFinite(p.lat) ? 'Standort ändern' : 'Standort setzen'}</button>
          <button class="mini danger" type="button" data-place-del="${esc(p.id)}" aria-label="${esc(p.name)} entfernen">${CROSS}</button>
        </span></li>`).join('')
    : '<li class="muted">Noch keine gespeicherten Orte. Orte aus Einträgen erscheinen automatisch in der Auswahl.</li>';
  $('#customs').innerHTML = state.customs.length
    ? state.customs.map((x) => `
      <li><span><span class="dname">${esc(x.name)}</span> <span class="dmeta">${esc([x.brand, x.style, volumeLabel(x.ml), `${nf1.format(x.abv)} % vol`].filter(Boolean).join(' · '))}</span></span>
        <button class="mini danger" type="button" data-custom-del="${esc(x.id)}" aria-label="${esc(x.name)} entfernen">${CROSS}</button></li>`).join('')
    : '<li class="muted">Noch keine eigenen Getränke. Beim Erfassen kannst du eins als Vorlage speichern.</li>';
  $('#mixes').innerHTML = state.mixes.length
    ? state.mixes.map((m) => {
      const t = c.mixTotals(m.parts);
      const parts = (m.parts ?? []).map((p) => `${p.name} ${nf0.format(p.ml)} ml`).join(' · ');
      return `
      <li><span><span class="dname">${esc(m.name)}</span> <span class="dmeta">${esc(parts)}</span><br><span class="dmeta">${nf0.format(t.ml)} ml · ${nf1.format(t.abv)} % vol · ≈ ${nf2.format(t.std)} Standardgetränke</span></span>
        <span class="row-actions">
          <button class="btn small ghost" type="button" data-mix-log="${esc(m.id)}">Eintragen</button>
          <button class="btn small ghost" type="button" data-mix-edit="${esc(m.id)}">Ändern</button>
          <button class="mini danger" type="button" data-mix-del="${esc(m.id)}" aria-label="${esc(m.name)} entfernen">${CROSS}</button>
        </span></li>`;
    }).join('')
    : '<li class="muted">Noch keine Mischgetränke. Lege z. B. Radler oder Hugo mit Zutaten an.</li>';
}

let mapMode = 'schematic';

/** Ortskarte: Schemakarte ohne Kacheln, oder auf Wunsch Straßenkarte mit OpenStreetMap-Kacheln. */
function renderMap() {
  const stats = c.placeStats(state.drinks, state.places);
  const W = 640, H = 400;
  const tiles = mapMode === 'tiles';
  $('#map-mode').textContent = tiles ? 'Schemakarte anzeigen' : 'Straßenkarte laden';
  $('#map-note').textContent = tiles
    ? 'Die Kacheln kommen von OpenStreetMap. Dabei erfährt der Dienst deine IP-Adresse und welcher Ausschnitt angezeigt wird. Die Standorte selbst werden nicht gesendet.'
    : 'Standorte bleiben auf diesem Gerät. Die Schemakarte lädt nichts von außen.';
  $('#map').innerHTML = tiles ? tileMarkup(stats, W, H) : schematicMarkup(stats, W, H);
  $('#map-list').innerHTML = stats.length
    ? stats.map((s) => `<li><span><span class="dname">${esc(s.name)}</span> <span class="dmeta">${nf0.format(s.count)} Getränke · ${nf0.format(s.evenings)} ${s.evenings === 1 ? 'Abend' : 'Abende'}${Number.isFinite(s.lat) ? '' : ' · ohne Standort'}</span></span></li>`).join('')
    : '<li class="muted">Noch keine Orte.</li>';
}

function schematicMarkup(stats, W, H) {
  const pts = c.projectPoints(stats, W, H);
  const max = Math.max(1, ...pts.map((p) => p.count));
  return pts.length
    ? `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Schemakarte mit ${pts.length} ${pts.length === 1 ? 'Ort' : 'Orten'}">
        ${pts.map((p) => {
          const r = 9 + 20 * Math.sqrt(p.count / max);
          const x = p.x.toFixed(1), y = p.y.toFixed(1);
          const anchor = p.x > W * 0.75 ? 'end' : p.x < W * 0.25 ? 'start' : 'middle';
          return `<g class="pin">
            <circle class="pin-halo" cx="${x}" cy="${y}" r="${r.toFixed(1)}"/>
            <circle class="pin-dot" cx="${x}" cy="${y}" r="5"/>
            <text x="${x}" y="${(p.y + r + 15 > H - 4 ? p.y - r - 8 : p.y + r + 15).toFixed(1)}" text-anchor="${anchor}">${esc(p.name)} · ${nf0.format(p.count)}</text>
            <title>${esc(p.name)}: ${nf0.format(p.count)} Getränke an ${nf0.format(p.evenings)} Abenden</title>
          </g>`;
        }).join('')}
      </svg>`
    : '<p class="empty">Noch kein Ort mit Standort. Unter Mehr → Orte kannst du einem Ort den aktuellen Standort geben.</p>';
}

function tileMarkup(stats, W, H) {
  const view = c.mapView(stats, W, H);
  if (!view) return '<p class="empty">Noch kein Ort mit Standort.</p>';
  const pct = (v, total) => `${((v / total) * 100).toFixed(3)}%`;
  return `<div class="tile-map" role="img" aria-label="Straßenkarte mit ${view.pins.length} ${view.pins.length === 1 ? 'Ort' : 'Orten'}">
    ${view.tiles.map((t) => `<img alt="" loading="lazy" src="https://tile.openstreetmap.org/${t.z}/${t.x}/${t.y}.png" style="left:${pct(t.left, W)};top:${pct(t.top, H)};width:${pct(256, W)};height:${pct(256, H)}">`).join('')}
    ${view.pins.map((p) => `<span class="tile-pin" style="left:${pct(p.left, W)};top:${pct(p.top, H)}"><b></b><i>${esc(p.name)} · ${nf0.format(p.count)}</i></span>`).join('')}
    <span class="tile-credit">© OpenStreetMap-Mitwirkende</span>
  </div>`;
}

$('#map-mode').addEventListener('click', () => {
  mapMode = mapMode === 'schematic' ? 'tiles' : 'schematic';
  renderMap();
});

/** Standort per Browser abfragen. Nur auf Klick, auf etwa 110 m gerundet gespeichert. */
function setPlaceLocation(id) {
  const place = state.places.find((x) => x.id === id);
  if (!place) return;
  if (!navigator.geolocation) {
    toast('Kein Standort', 'Dieser Browser kann den Standort nicht abfragen.', false);
    return;
  }
  toast('Standort wird abgefragt', 'Bitte erlaube den Zugriff, wenn der Browser fragt.', false);
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      place.lat = Math.round(pos.coords.latitude * 1000) / 1000;
      place.lon = Math.round(pos.coords.longitude * 1000) / 1000;
      save();
      refresh();
      toast('Standort gespeichert', place.name, false);
    },
    () => toast('Kein Standort', 'Zugriff abgelehnt oder nicht verfügbar.', false),
    { enableHighAccuracy: false, timeout: 15000, maximumAge: 0 },
  );
}

$('#place-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('#place-input').value.trim();
  if (!name || state.places.some((p) => p.name.toLowerCase() === name.toLowerCase())) return;
  state.places.push({ id: uid(), name });
  save();
  $('#place-form').reset();
  refresh();
});

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const stamp = () => new Date().toISOString().slice(0, 10);
const dataMsg = (text, isError = false) => {
  const el = $('#data-msg');
  el.textContent = text;
  el.classList.toggle('error', isError);
};

/** Fügt Getränke hinzu, überspringt vorhandene IDs und ungültige Einträge. */
function importDrinks(list) {
  const ids = new Set(state.drinks.map((d) => d.id));
  let added = 0;
  let skipped = 0;
  for (const raw of list) {
    const d = { ...raw, id: raw.id || uid() };
    if (d.photo !== undefined && !/^data:image\/(jpeg|png|webp|gif);base64,/.test(String(d.photo))) delete d.photo;
    if (d.parts !== undefined) {
      const parts = c.cleanParts(d.parts);
      if (parts) d.parts = parts;
      else delete d.parts;
    }
    if (ids.has(d.id) || c.validateDrink(d).length) {
      skipped++;
      continue;
    }
    state.drinks.push(d);
    ids.add(d.id);
    added++;
  }
  c.assignLegacySessions(state.drinks);
  return { added, skipped };
}

function mergeById(target, list) {
  const ids = new Set(target.map((x) => x.id));
  for (const x of list ?? []) {
    if (x && !ids.has(x.id)) {
      target.push(x);
      ids.add(x.id);
    }
  }
}

$('#export-json').addEventListener('click', () => {
  download(`bierbuch-${stamp()}.json`, JSON.stringify({ format: 'bierbuch', version: 2, exportedAt: new Date().toISOString(), ...state }, null, 2), 'application/json');
  dataMsg(`${state.drinks.length} Einträge exportiert.`);
});

$('#export-csv').addEventListener('click', () => {
  download(`bierbuch-${stamp()}.csv`, '\uFEFF' + c.toCsv(state.drinks), 'text/csv;charset=utf-8');
  dataMsg(`${state.drinks.length} Zeilen als CSV exportiert.`);
});

$('#import-json').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.drinks)) throw new Error('keine Liste „drinks“ gefunden');
    const r = importDrinks(data.drinks);
    mergeById(state.customs, data.customs);
    mergeById(state.mixes, (data.mixes ?? [])
      .filter((m) => m && typeof m.name === 'string' && c.cleanParts(m.parts))
      .map((m) => ({ ...m, name: m.name.slice(0, 60), parts: c.cleanParts(m.parts) })));
    mergeById(state.places, data.places);
    mergeById(state.wishes, data.wishes);
    for (const [k, v] of Object.entries(data.sessionMeta ?? {})) {
      const meta = { ...v };
      if (meta.playlist !== undefined && !c.isSafePlaylist(meta.playlist)) delete meta.playlist;
      state.sessionMeta[k] ??= meta;
    }
    state.challenge ??= data.challenge ?? null;
    save();
    refresh();
    dataMsg(`${r.added} Einträge importiert, ${r.skipped} übersprungen.`);
  } catch (err) {
    dataMsg(`Import fehlgeschlagen: ${err.message}`, true);
  }
});

$('#import-csv').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const r = importDrinks(c.fromCsv(await file.text()));
    save();
    refresh();
    dataMsg(`${r.added} Zeilen importiert, ${r.skipped} übersprungen (doppelt oder ungültig).`);
  } catch (err) {
    dataMsg(`CSV-Import fehlgeschlagen: ${err.message}`, true);
  }
});

$('#wipe').addEventListener('click', () => {
  if (!confirm('Alle Daten auf diesem Gerät löschen? Das lässt sich nicht rückgängig machen.')) return;
  Object.assign(state, emptyState());
  save();
  refresh();
  dataMsg('Alles gelöscht.');
});

// ---------- Klicks (delegiert) ----------

document.addEventListener('click', (e) => {
  const hit = (sel) => e.target.closest(sel);
  let el;
  if ((el = hit('[data-go]'))) return showView(el.dataset.go);
  if ((el = hit('[data-tab]'))) return showView(el.dataset.tab);
  if (hit('#fab') || hit('#hero-start')) return openSheet();
  if (hit('#sheet-close')) return closeSheet();
  if (hit('#session-cancel')) return $('#session-dialog').close();
  if (hit('#merge')) return mergeSelected();
  if ((el = hit('[data-repeat]'))) return repeatDrink(el.dataset.repeat);
  if ((el = hit('[data-edit]'))) {
    const d = state.drinks.find((x) => x.id === el.dataset.edit);
    if (d) openSheet({ drink: d });
    return undefined;
  }
  if ((el = hit('[data-delete]'))) return deleteDrink(el.dataset.delete);
  if ((el = hit('[data-edit-session]'))) return openSessionDialog(el.dataset.editSession);
  if ((el = hit('[data-kat]'))) return applyKatalog(Number(el.dataset.kat));
  if ((el = hit('[data-water]'))) return addWater(el.dataset.water);
  if ((el = hit('[data-reveal]'))) return revealSession(el.dataset.reveal);
  if ((el = hit('[data-recap]'))) return openSessionRecap(el.dataset.recap);
  if (hit('#recap-close')) return $('#recap-dialog').close();
  if (hit('#wk-prev')) { weekOffset -= 1; return renderWeek(); }
  if (hit('#wk-next') && weekOffset < 0) { weekOffset += 1; return renderWeek(); }
  if ((el = hit('[data-wish-try]'))) return tryWish(el.dataset.wishTry);
  if ((el = hit('[data-wish-toggle]'))) {
    const w = state.wishes.find((x) => x.id === el.dataset.wishToggle);
    if (w) { w.done = !w.done; save(); refresh(); }
    return undefined;
  }
  if ((el = hit('[data-wish-del]'))) {
    state.wishes = state.wishes.filter((x) => x.id !== el.dataset.wishDel);
    save();
    refresh();
    return undefined;
  }
  if ((el = hit('[data-design]'))) {
    if (el.disabled) return undefined;
    state.design = el.dataset.design;
    save();
    applyDesign();
    renderDesigns();
    return undefined;
  }
  if ((el = hit('[data-place-geo]'))) {
    setPlaceLocation(el.dataset.placeGeo);
    return undefined;
  }
  if ((el = hit('[data-place-del]'))) {
    state.places = state.places.filter((x) => x.id !== el.dataset.placeDel);
    save();
    refresh();
    return undefined;
  }
  if ((el = hit('[data-custom-del]'))) {
    state.customs = state.customs.filter((x) => x.id !== el.dataset.customDel);
    save();
    refresh();
  }
  return undefined;
});

// Eigenes Getränk oder Mischgetränk im Formular auswählen: füllt die Felder
$('#custom-pick').addEventListener('change', (e) => {
  const value = e.target.value;
  e.target.value = '';
  if (!value) return;
  const src = value.startsWith('mix:')
    ? mixSource(value.slice(4))
    : state.customs.find((item) => item.id === value);
  if (!src) return;
  applySource(src);
  updatePreview();
});

// ---------- Zutaten, Mischgetränke, Bibliothek ----------

const mixSummary = (t) => `Gesamt ${nf0.format(t.ml)} ml · ${nf1.format(t.abv)} % vol · ≈ ${nf2.format(t.std)} Standardgetränke`;

/**
 * Editor für Zutatenzeilen (Name, ml, % vol). onChange bekommt die bereinigten Zutaten
 * oder undefined, wenn keine gültige Zeile da ist. set() ruft onChange nicht auf.
 */
function partsEditor(container, onChange, opts = {}) {
  let rows = [];
  let unit = 'ml'; // 'ml' oder '%': bei % wird die Menge aus dem Anteil und der Gesamtmenge berechnet
  const total = () => (opts.total ? opts.total() : 0);
  const draw = () => {
    container.innerHTML = rows.map((r, i) => `
      <div class="part-row">
        <input type="text" data-k="name" data-i="${i}" value="${esc(r.name)}" maxlength="60" placeholder="Zutat" aria-label="Zutat ${i + 1}">
        <input type="text" inputmode="numeric" data-k="ml" data-i="${i}" value="${esc(r.ml)}" placeholder="${unit === '%' ? '%' : 'ml'}" aria-label="Menge ${i + 1} in ${unit === '%' ? 'Prozent' : 'ml'}">
        <input type="text" inputmode="decimal" data-k="abv" data-i="${i}" value="${esc(r.abv)}" placeholder="% vol" aria-label="Alkohol ${i + 1} in Prozent">
        <button type="button" class="mini danger" data-rm="${i}" aria-label="Zutat ${i + 1} entfernen">${CROSS}</button>
      </div>`).join('') + '<button type="button" class="btn small ghost" data-add>+ Zutat</button>';
  };
  const current = () => c.cleanParts(rows.map((r) => {
    const v = parseNum(r.ml);
    if (unit === '%') return { name: r.name, pct: v, ml: (total() * v) / 100, abv: parseNum(r.abv) };
    return { name: r.name, ml: v, abv: parseNum(r.abv) };
  }));
  container.addEventListener('input', (e) => {
    const i = Number(e.target.dataset.i);
    if (!e.target.dataset.k || !rows[i]) return;
    rows[i][e.target.dataset.k] = e.target.value;
    onChange(current());
  });
  container.addEventListener('click', (e) => {
    const rm = e.target.closest('[data-rm]');
    if (rm) rows.splice(Number(rm.dataset.rm), 1);
    else if (e.target.closest('[data-add]')) rows.push({ name: '', ml: '', abv: '' });
    else return;
    draw();
    onChange(current());
  });
  return {
    set(parts = [], u = unit) {
      unit = u;
      rows = parts.map((p) => ({
        name: p.name,
        ml: unit === '%' ? String(p.pct ?? '') : String(p.ml),
        abv: String(p.abv).replace('.', ','),
      }));
      draw();
    },
    setUnit(u) {
      unit = u;
      draw();
      onChange(current());
    },
    get: current,
    sumPct: () => rows.reduce((sum, r) => sum + (parseNum(r.ml) || 0), 0),
  };
}

/** Zutaten im Erfassen-Formular: Änderungen wirken sofort auf Menge und % vol. */
const sheetParts = partsEditor($('#f-parts'), (parts) => {
  pending.parts = parts;
  if (parts) {
    const t = c.mixTotals(parts);
    $('#f-parts-total').textContent = mixSummary(t);
    setRadio('volume', 'frei');
    $('#f-free').value = String(t.ml);
    $('#f-abv').value = String(t.abv).replace('.', ',');
  } else {
    $('#f-parts-total').textContent = 'Mindestens eine Zutat mit Name, Menge und % vol angeben.';
  }
  updatePreview();
});

/** Mischgetränk anlegen oder ändern. */
const mixTotalMl = () => parseNum($('#mix-total-ml').value) || 0;
const mixEditor = partsEditor($('#mix-parts'), (parts) => showMixTotal(parts), { total: mixTotalMl });
function showMixTotal(parts) {
  if (!parts) {
    $('#mix-total').textContent = $('#mix-unit').value === '%' && !mixTotalMl()
      ? 'Gesamtmenge in ml angeben.'
      : 'Mindestens eine Zutat mit Name, Menge und % vol angeben.';
    return;
  }
  let text = mixSummary(c.mixTotals(parts));
  if ($('#mix-unit').value === '%') {
    const sum = mixEditor.sumPct();
    if (Math.abs(sum - 100) > 0.5) text += ` · Anteile ergeben ${nf1.format(sum)} % (sollten 100 % sein)`;
  }
  $('#mix-total').textContent = text;
}

function openMix(mix = null) {
  const unit = mix?.total ? '%' : 'ml';
  $('#mix-id').value = mix?.id ?? '';
  $('#mix-heading').textContent = mix ? 'Mischgetränk ändern' : 'Neues Mischgetränk';
  $('#mix-name').value = mix?.name ?? '';
  $('#mix-unit').value = unit;
  $('#mix-total-field').hidden = unit !== '%';
  $('#mix-total-ml').value = mix?.total ? String(mix.total) : '';
  $('#mix-msg').textContent = '';
  mixEditor.set(mix?.parts ?? [{ name: '', ml: '', abv: '' }], unit);
  showMixTotal(mixEditor.get());
  $('#mix-dialog').showModal();
}

$('#mix-new').addEventListener('click', () => openMix());
$('#mix-close').addEventListener('click', () => $('#mix-dialog').close());
$('#mix-unit').addEventListener('change', () => {
  const unit = $('#mix-unit').value;
  $('#mix-total-field').hidden = unit !== '%';
  mixEditor.setUnit(unit);
});
$('#mix-total-ml').addEventListener('input', () => showMixTotal(mixEditor.get()));
$('#mix-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('#mix-name').value.trim().slice(0, 60);
  const percent = $('#mix-unit').value === '%';
  const parts = mixEditor.get();
  if (!name) { $('#mix-msg').textContent = 'Name fehlt.'; return; }
  if (percent && !mixTotalMl()) { $('#mix-msg').textContent = 'Gesamtmenge in ml angeben.'; return; }
  if (!parts) { $('#mix-msg').textContent = 'Mindestens eine Zutat mit Name, Menge und % vol angeben.'; return; }
  const total = percent ? mixTotalMl() : undefined;
  const id = $('#mix-id').value;
  const mix = id ? state.mixes.find((x) => x.id === id) : null;
  if (mix) Object.assign(mix, { name, parts, total });
  else state.mixes.push({ id: uid(), name, parts, total });
  save();
  $('#mix-dialog').close();
  refresh();
  toast('Mischgetränk gespeichert', name, false);
});

$('#mixes').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  const id = btn.dataset.mixLog ?? btn.dataset.mixEdit ?? btn.dataset.mixDel;
  const mix = state.mixes.find((x) => x.id === id);
  if (!mix) return;
  if (btn.dataset.mixLog !== undefined) {
    openSheet({ prefill: mixSource(mix.id) });
  } else if (btn.dataset.mixEdit !== undefined) {
    openMix(mix);
  } else {
    const removed = mix;
    state.mixes = state.mixes.filter((x) => x.id !== mix.id);
    save();
    refresh();
    undoToast(`${removed.name} entfernt`, () => {
      state.mixes.push(removed);
      save();
      refresh();
    });
  }
});

// Bibliothek: alle je erfassten Getränke, sortiert und durchsuchbar
const libraryDialog = $('#library-dialog');
let libItems = new Map();

function renderLibrary() {
  const q = $('#lib-search').value.trim().toLowerCase();
  const cat = $('#lib-cat').value;
  const all = c.libraryItems(state.drinks, state.customs, state.mixes);
  const shown = all.filter((x) => (!cat || x.category === cat)
    && (!q || [x.name, x.brand, x.style].join(' ').toLowerCase().includes(q)));
  const items = c.sortLibrary(shown, $('#lib-sort').value);
  libItems = new Map(items.map((x) => [x.key, x]));
  $('#library-list').innerHTML = items.length
    ? items.map((x) => {
      const meta = [x.category, x.brand, x.style, volumeLabel(x.ml), `${nf1.format(x.abv)} % vol`, x.avgRating ? `★ ${nf1.format(x.avgRating)}` : '']
        .filter(Boolean).join(' · ');
      const hist = x.count
        ? `${nf0.format(x.count)}× getrunken · zuletzt ${fmtDay.format(new Date(x.lastAt))}`
        : 'noch nie getrunken';
      return `<li><span><span class="dname">${esc(x.name)}</span> <span class="dmeta">${esc(meta)}</span><br><span class="dmeta">${esc(hist)}</span></span><button class="btn small" type="button" data-lib-again="${esc(x.key)}">Nochmal</button></li>`;
    }).join('')
    : '<li class="muted">Nichts gefunden. Erfasse ein Getränk, dann erscheint es hier.</li>';
}

function openLibrary() {
  renderLibrary();
  libraryDialog.showModal();
}

['#lib-search', '#lib-sort', '#lib-cat'].forEach((sel) => $(sel).addEventListener('input', renderLibrary));
$('#lib-close').addEventListener('click', () => libraryDialog.close());
$('#library-list').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-lib-again]');
  const item = btn && libItems.get(btn.dataset.libAgain);
  if (!item) return;
  libraryDialog.close();
  openSheet({ prefill: item });
});
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-open-lib]')) openLibrary();
});

// ---------- Start ----------

if (c.assignLegacySessions(state.drinks)) save();
renderLists();
showView('heute');
setInterval(() => { if (currentView === 'heute') renderHero(); }, 30_000);

// ---------- Designs: durch Vielfalt freischalten ----------

function applyDesign() {
  const d = state.design;
  if (d && d !== 'standard') root.dataset.design = d;
  else delete root.dataset.design;
}

function checkDesigns() {
  const fresh = c.designStatus(state.drinks)
    .filter((d) => d.rule && d.unlocked && !state.unlockedDesigns.includes(d.id));
  if (!fresh.length) return;
  state.unlockedDesigns.push(...fresh.map((d) => d.id));
  save();
  toast('Neues Design freigeschaltet', fresh.map((d) => d.name).join(', '), true);
}

function renderDesigns() {
  const active = state.design || 'standard';
  $('#designs').innerHTML = c.designStatus(state.drinks).map((d) => {
    const pct = d.need ? Math.round((d.value / d.need) * 100) : 100;
    const status = d.unlocked
      ? `<span class="dmeta">${d.id === active ? 'Aktiv' : 'Tippen zum Wählen'}</span>`
      : `<span class="meter slim"><span class="meter-bar" style="width:${pct}%"></span></span>
         <span class="dmeta">${esc(d.hint)}: ${nf0.format(d.value)} von ${nf0.format(d.need)}</span>`;
    return `<button type="button" class="design" data-design="${esc(d.id)}" aria-pressed="${d.id === active}" ${d.unlocked ? '' : 'disabled'}>
      <span class="swatch" style="background:${d.swatch}"></span>
      <strong>${esc(d.name)}</strong>
      ${status}
    </button>`;
  }).join('');
}

// ---------- Flasche scannen ----------

let scanStream = null;
let scanTimer = null;
let scanMode = null; // 'native' (BarcodeDetector) oder 'quagga' (lokale Erkennung)
let quaggaHandler = null;

const setScanStatus = (text) => { $('#scan-status').textContent = text; };

function stopScan() {
  clearInterval(scanTimer);
  scanTimer = null;
  scanStream?.getTracks().forEach((t) => t.stop());
  scanStream = null;
  $('#scan-video').srcObject = null;
  if (scanMode === 'quagga' && window.Quagga) {
    try {
      if (quaggaHandler) window.Quagga.offDetected(quaggaHandler);
      window.Quagga.stop();
    } catch {
      /* Quagga war noch nicht gestartet */
    }
  }
  quaggaHandler = null;
  scanMode = null;
  $('#scan-view').innerHTML = '';
  $('#scan-view').hidden = true;
}

/** Kamera-Fehler verständlich erklären; die Nummer-Eingabe bleibt immer der Ausweg. */
function cameraError(err) {
  stopScan();
  const denied = err?.name === 'NotAllowedError' || err?.name === 'SecurityError' || err?.name === 'PermissionDeniedError';
  setScanStatus(denied
    ? 'Die Kamera ist nicht erlaubt. Erlaube sie in den Einstellungen des Browsers für diese Seite, oder gib die Nummer unter dem Strichcode ein.'
    : 'Die Kamera konnte nicht gestartet werden. Gib die Nummer unter dem Strichcode ein.');
}

/** Lokale Erkennung (Quagga2), mitgeliefert unter vendor/, kein Fremdserver. */
function loadQuagga() {
  if (window.Quagga) return Promise.resolve(window.Quagga);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'vendor/quagga.min.js';
    script.onload = () => (window.Quagga ? resolve(window.Quagga) : reject(new Error('leer')));
    script.onerror = () => reject(new Error('nicht geladen'));
    document.head.append(script);
  });
}

async function startNativeScan() {
  scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
  const video = $('#scan-video');
  video.srcObject = scanStream;
  video.hidden = false;
  await video.play();
  const detector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
  scanMode = 'native';
  setScanStatus('Halte den Strichcode ruhig ins Bild.');
  scanTimer = setInterval(async () => {
    if (video.readyState < 2) return;
    try {
      const found = await detector.detect(video);
      const code = found.map((f) => f.rawValue).find((v) => c.isValidEan(v));
      if (code) {
        stopScan();
        lookupCode(code);
      }
    } catch {
      /* einzelner Erkennungsfehler: weiter suchen */
    }
  }, 400);
}

async function startQuaggaScan() {
  setScanStatus('Scanner wird geladen …');
  let Q;
  try {
    Q = await loadQuagga();
  } catch {
    setScanStatus('Der Scanner konnte nicht geladen werden. Gib die Nummer unter dem Strichcode ein.');
    return;
  }
  $('#scan-view').hidden = false;
  setScanStatus('Kamera wird gestartet …');
  Q.init({
    inputStream: { type: 'LiveStream', target: $('#scan-view'), constraints: { facingMode: 'environment' } },
    decoder: { readers: ['ean_reader', 'ean_8_reader', 'upc_reader', 'upc_e_reader'] },
    locate: true,
    numOfWorkers: 0,
  }, (err) => {
    if (err) {
      cameraError(err);
      return;
    }
    scanMode = 'quagga';
    quaggaHandler = (res) => {
      const code = res?.codeResult?.code;
      if (!c.isValidEan(code)) return;
      stopScan();
      lookupCode(code);
    };
    Q.onDetected(quaggaHandler);
    Q.start();
    setScanStatus('Halte den Strichcode ruhig ins Bild.');
  });
}

async function startScan() {
  const dlg = $('#scan-dialog');
  $('#scan-code').value = '';
  setScanStatus('');
  $('#scan-video').hidden = true;
  $('#scan-view').hidden = true;
  if (!dlg.open) dlg.showModal();
  if (!navigator.mediaDevices?.getUserMedia) {
    setScanStatus('Dieser Browser hat keinen Kamera-Zugriff. Gib die Nummer unter dem Strichcode ein.');
    return;
  }
  if ('BarcodeDetector' in window) {
    try {
      await startNativeScan();
      return;
    } catch (err) {
      if (err?.name) { cameraError(err); return; }
      stopScan();
    }
  }
  try {
    // Kamera-Freigabe vorab, damit eine Ablehnung klar gemeldet wird
    const probe = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    probe.getTracks().forEach((t) => t.stop());
  } catch (err) {
    cameraError(err);
    return;
  }
  await startQuaggaScan();
}

async function lookupCode(code) {
  setScanStatus('Suche Produkt …');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    // Nur die Strichcode-Nummer wird gesendet, sonst nichts.
    const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,brands,categories_tags,quantity`, { signal: ctrl.signal });
    const data = await res.json();
    if (data.status !== 1 || !data.product) {
      setScanStatus('Produkt nicht gefunden. Du kannst die Angaben von Hand eintragen.');
      return;
    }
    applyScan(c.parseOffProduct(data.product));
    $('#scan-dialog').close();
  } catch {
    setScanStatus('Keine Verbindung zur Produktdatenbank. Trage die Angaben von Hand ein.');
  } finally {
    clearTimeout(timer);
  }
}

function applyScan(p) {
  if (p.name) $('#f-name').value = p.name;
  if (p.brand) $('#f-brand').value = p.brand;
  if (p.category) setRadio('category', p.category);
  if (p.ml) {
    const preset = Object.entries(c.VOLUME_PRESETS).find(([, v]) => v === p.ml);
    if (preset) setRadio('volume', preset[0]);
    else { setRadio('volume', 'frei'); $('#f-free').value = String(p.ml); }
  }
  updatePreview();
  toast('Produkt übernommen', 'Prüfe Stil und % vol. Die Datenbank kennt den Alkoholgehalt oft nicht.', false);
}

$('#scan-open').addEventListener('click', startScan);
$('#scan-close').addEventListener('click', () => $('#scan-dialog').close());
$('#scan-dialog').addEventListener('close', stopScan);
$('#scan-lookup').addEventListener('click', () => {
  const code = $('#scan-code').value.replace(/\s/g, '');
  if (!c.isValidEan(code)) {
    setScanStatus('Die Nummer muss 8, 12, 13 oder 14 Ziffern haben, und die Prüfziffer muss stimmen.');
    return;
  }
  stopScan();
  lookupCode(code);
});
