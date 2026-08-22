import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDuration } from '../src/utils/duration.js';

test('parseDuration supports common units', () => {
  assert.equal(parseDuration('30m'), 1_800_000);
  assert.equal(parseDuration('2h'), 7_200_000);
  assert.equal(parseDuration('1d'), 86_400_000);
});

test('parseDuration rejects invalid values', () => {
  assert.throws(() => parseDuration('abc'));
  assert.throws(() => parseDuration('10s'));
});
