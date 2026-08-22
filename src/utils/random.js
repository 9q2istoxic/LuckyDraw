import crypto from 'node:crypto';

export function randomIndex(length) {
  if (!Number.isInteger(length) || length < 1) throw new RangeError('length must be positive');
  return crypto.randomInt(0, length);
}

export function weightedSample(items, weightOf, count) {
  const pool = items.map((item) => ({ item, weight: Math.max(0, Number(weightOf(item)) || 0) }));
  const winners = [];
  const target = Math.min(Math.max(0, count | 0), pool.length);

  while (winners.length < target) {
    const total = pool.reduce((sum, entry) => sum + entry.weight, 0);
    if (total <= 0) {
      winners.push(pool.splice(randomIndex(pool.length), 1)[0].item);
      continue;
    }

    let pick = crypto.randomInt(0, 1_000_000_000) / 1_000_000_000 * total;
    let selected = pool.length - 1;
    for (let index = 0; index < pool.length; index += 1) {
      pick -= pool[index].weight;
      if (pick < 0) {
        selected = index;
        break;
      }
    }
    winners.push(pool.splice(selected, 1)[0].item);
  }

  return winners;
}
