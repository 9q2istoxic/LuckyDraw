import test from 'node:test';
import assert from 'node:assert/strict';
import { weightedSample } from '../src/utils/random.js';

test('weightedSample returns at most requested unique winners', () => {
  const items = [{ id: 'a', weight: 1 }, { id: 'b', weight: 2 }, { id: 'c', weight: 3 }];
  const winners = weightedSample(items, (item) => item.weight, 2);
  assert.equal(winners.length, 2);
  assert.equal(new Set(winners.map((x) => x.id)).size, 2);
});

test('weightedSample handles zero total weight', () => {
  const items = ['a', 'b', 'c'];
  const winners = weightedSample(items, () => 0, 5);
  assert.equal(winners.length, 3);
});
