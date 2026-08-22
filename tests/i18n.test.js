import test from 'node:test';
import assert from 'node:assert/strict';
import { t, normalizeLocale, supportedLocales } from '../src/i18n/index.js';

test('t() resolves a key in the requested language', () => {
  assert.equal(t('es', 'ping'), '¡Pong!');
});

test('t() interpolates variables into the template', () => {
  assert.equal(t('en', 'entriesLabel', { weight: 3 }), 'Entries: **3**');
});

test('t() falls back to English for an unsupported locale', () => {
  assert.equal(t('klingon', 'ping'), t('en', 'ping'));
});

test('normalizeLocale falls back to en for unknown codes', () => {
  assert.equal(normalizeLocale('xx'), 'en');
  assert.equal(normalizeLocale('fr'), 'fr');
});

test('all five supported languages have every key used by the giveaway embed and reroll flow', () => {
  const keys = ['winnersLabel', 'entriesFieldLabel', 'endsLabel', 'timeLeftLabel', 'joinPrompt', 'newWinnerReplaced', 'giveawayCreated'];
  for (const { code } of supportedLocales) {
    for (const key of keys) {
      assert.notEqual(t(code, key), key, `${code} is missing a translation for "${key}"`);
    }
  }
});
