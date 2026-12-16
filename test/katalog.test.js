import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KATALOG } from '../src/katalog.js';
import { CATEGORIES, validateDrink } from '../src/calc.js';

test('Katalog: jeder Eintrag hat eine bekannte Kategorie und gültige Werte', () => {
  for (const k of KATALOG) {
    assert.ok(CATEGORIES.includes(k.category), `Kategorie ${k.category}`);
    assert.ok(k.name && k.style, `Name/Stil fehlt bei ${k.name}`);
    assert.ok(k.abv >= 0 && k.abv <= 80, `Alkoholgehalt bei ${k.name}`);
    assert.ok(Number.isInteger(k.ml) && k.ml > 0, `Menge bei ${k.name}`);
    const errors = validateDrink({ ...k, at: new Date().toISOString(), rating: null });
    assert.deepEqual(errors, [], `${k.name}: ${errors.join(', ')}`);
  }
});

test('Katalog: Namen sind innerhalb einer Kategorie eindeutig', () => {
  const keys = KATALOG.map((k) => `${k.category}|${k.name}`);
  assert.equal(new Set(keys).size, keys.length);
});
