import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Repository } from '../src/storage/repository.js';
import { GiveawayService } from '../src/services/giveaway-service.js';

function fakeMember(id, { roleIds = [], createdDaysAgo = 400, isBot = false } = {}) {
  return {
    id,
    user: { id, bot: isBot, createdTimestamp: Date.now() - createdDaysAgo * 86_400_000 },
    roles: { cache: new Map(roleIds.map((roleId) => [roleId, { id: roleId }])) },
  };
}

function fakeChannel() {
  const sent = [];
  return { isTextBased: () => true, send: async (payload) => { sent.push(payload); return { id: 'msg-1' }; }, sent };
}

function fakeGuild({ id = 'guild-1', members = new Map(), channel = fakeChannel() } = {}) {
  return {
    id,
    channels: { fetch: async () => channel },
    members: { fetch: async (userId) => members.get(userId) ?? null },
  };
}

function fakeClient({ guild, sentDMs = [] } = {}) {
  return {
    guilds: { fetch: async () => guild ?? null },
    users: { fetch: async (id) => ({ id, send: async (msg) => { sentDMs.push({ id, msg }); } }) },
  };
}

async function withRepository(run) {
  const dir = await mkdtemp(join(tmpdir(), 'luckydraw-test-'));
  try {
    const repository = new Repository(dir);
    await repository.init();
    return await run(repository);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function baseInput(overrides = {}) {
  return {
    guildId: 'guild-1',
    channelId: 'channel-1',
    creatorId: 'creator-1',
    prize: 'Nitro',
    description: '',
    winnersCount: 1,
    endAt: Date.now() + 3_600_000,
    ...overrides,
  };
}

// --- checkEligibility ---

test('checkEligibility rejects bots', async () => {
  await withRepository(async (repository) => {
    const service = new GiveawayService(repository, fakeClient(), { error() {}, warn() {} });
    const giveaway = await service.create(baseInput());
    const result = await service.checkEligibility(giveaway, fakeMember('u1', { isBot: true }));
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'bot');
  });
});

test('checkEligibility enforces a required role', async () => {
  await withRepository(async (repository) => {
    const service = new GiveawayService(repository, fakeClient(), { error() {}, warn() {} });
    const giveaway = await service.create(baseInput({ requiredRoleIds: ['vip'] }));
    const withoutRole = await service.checkEligibility(giveaway, fakeMember('u1'));
    const withRole = await service.checkEligibility(giveaway, fakeMember('u2', { roleIds: ['vip'] }));
    assert.equal(withoutRole.ok, false);
    assert.equal(withoutRole.reason, 'role');
    assert.equal(withRole.ok, true);
  });
});

test('checkEligibility enforces an excluded role', async () => {
  await withRepository(async (repository) => {
    const service = new GiveawayService(repository, fakeClient(), { error() {}, warn() {} });
    const giveaway = await service.create(baseInput({ excludedRoleIds: ['banned'] }));
    const excluded = await service.checkEligibility(giveaway, fakeMember('u1', { roleIds: ['banned'] }));
    const allowed = await service.checkEligibility(giveaway, fakeMember('u2'));
    assert.equal(excluded.ok, false);
    assert.equal(excluded.reason, 'excludedRole');
    assert.equal(allowed.ok, true);
  });
});

test('checkEligibility enforces minimum account age', async () => {
  await withRepository(async (repository) => {
    const service = new GiveawayService(repository, fakeClient(), { error() {}, warn() {} });
    const giveaway = await service.create(baseInput({ minAccountAgeDays: 30 }));
    const tooNew = await service.checkEligibility(giveaway, fakeMember('u1', { createdDaysAgo: 5 }));
    const oldEnough = await service.checkEligibility(giveaway, fakeMember('u2', { createdDaysAgo: 60 }));
    assert.equal(tooNew.ok, false);
    assert.equal(tooNew.reason, 'accountAge');
    assert.equal(oldEnough.ok, true);
  });
});

// --- calculateWeight ---

test('calculateWeight sums role weights on top of a base of 1', async () => {
  await withRepository(async (repository) => {
    const service = new GiveawayService(repository, fakeClient(), { error() {}, warn() {} });
    const giveaway = await service.create(baseInput());
    giveaway.roleWeights = { booster: 2, partner: 5 };
    const member = fakeMember('u1', { roleIds: ['booster', 'partner', 'unrelated'] });
    assert.equal(service.calculateWeight(giveaway, member), 8); // 1 base + 2 + 5
  });
});

test('calculateWeight never drops below 1', async () => {
  await withRepository(async (repository) => {
    const service = new GiveawayService(repository, fakeClient(), { error() {}, warn() {} });
    const giveaway = await service.create(baseInput());
    giveaway.roleWeights = { troll: -100 };
    const member = fakeMember('u1', { roleIds: ['troll'] });
    assert.equal(service.calculateWeight(giveaway, member), 1);
  });
});

// --- enter() ---

test('enter() accepts an eligible member and records their weight', async () => {
  await withRepository(async (repository) => {
    const service = new GiveawayService(repository, fakeClient(), { error() {}, warn() {} });
    const giveaway = await service.create(baseInput());
    const result = await service.enter(giveaway.id, fakeMember('u1'));
    assert.equal(result.ok, true);
    assert.equal(result.weight, 1);
  });
});

test('enter() rejects an ineligible member with the specific reason', async () => {
  await withRepository(async (repository) => {
    const service = new GiveawayService(repository, fakeClient(), { error() {}, warn() {} });
    const giveaway = await service.create(baseInput({ requiredRoleIds: ['vip'] }));
    const result = await service.enter(giveaway.id, fakeMember('u1'));
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'role');
  });
});

test('enter() rejects a duplicate entry', async () => {
  await withRepository(async (repository) => {
    const service = new GiveawayService(repository, fakeClient(), { error() {}, warn() {} });
    const giveaway = await service.create(baseInput());
    await service.enter(giveaway.id, fakeMember('u1'));
    const second = await service.enter(giveaway.id, fakeMember('u1'));
    assert.equal(second.ok, false);
    assert.equal(second.reason, 'alreadyEntered');
  });
});

test('enter() called concurrently for the same member only ever creates one entry', async () => {
  await withRepository(async (repository) => {
    const service = new GiveawayService(repository, fakeClient(), { error() {}, warn() {} });
    const giveaway = await service.create(baseInput());
    const member = fakeMember('u1');
    const results = await Promise.all(Array.from({ length: 10 }, () => service.enter(giveaway.id, member)));
    const successes = results.filter((r) => r.ok);
    assert.equal(successes.length, 1);
    const stored = await service.get(giveaway.id);
    assert.equal(Object.keys(stored.entries).length, 1);
  });
});

// --- finish() (winner selection) ---

test('finish() only draws winners from members who are still eligible and in the guild', async () => {
  await withRepository(async (repository) => {
    const members = new Map([
      ['staying', fakeMember('staying')],
      // 'left' entered but is no longer fetchable from the guild (as if they left/were kicked).
    ]);
    const guild = fakeGuild({ members });
    const service = new GiveawayService(repository, fakeClient({ guild }), { error() {}, warn() {} });

    const giveaway = await service.create(baseInput({ winnersCount: 1 }));
    await service.enter(giveaway.id, fakeMember('staying'));
    await repository.updateGiveaway(giveaway.id, (g) => {
      g.entries.left = { userId: 'left', enteredAt: Date.now(), weight: 1 };
    });

    const result = await service.finish(giveaway.id);
    assert.deepEqual(result.winners, ['staying']);

    const stored = await service.get(giveaway.id);
    assert.equal(stored.status, 'ended');
  });
});

test('finish() DMs winners when dmWinners is enabled', async () => {
  await withRepository(async (repository) => {
    const members = new Map([['u1', fakeMember('u1')]]);
    const guild = fakeGuild({ members });
    const sentDMs = [];
    const service = new GiveawayService(repository, fakeClient({ guild, sentDMs }), { error() {}, warn() {} });

    const giveaway = await service.create(baseInput({ dmWinners: true }));
    await service.enter(giveaway.id, fakeMember('u1'));
    await service.finish(giveaway.id);

    assert.equal(sentDMs.length, 1);
    assert.equal(sentDMs[0].id, 'u1');
  });
});

// --- cancel() ---

test('cancel() marks an active giveaway cancelled and rejects cancelling it twice', async () => {
  await withRepository(async (repository) => {
    const service = new GiveawayService(repository, fakeClient(), { error() {}, warn() {} });
    const giveaway = await service.create(baseInput());
    assert.equal(await service.cancel(giveaway.id), true);
    assert.equal(await service.cancel(giveaway.id), false);
  });
});

// --- reroll() ---

test('reroll() excludes every current winner from the redraw, not just the one being replaced', async () => {
  await withRepository(async (repository) => {
    const members = new Map([
      ['winner1', fakeMember('winner1')],
      ['winner2', fakeMember('winner2')],
      ['challenger', fakeMember('challenger')],
    ]);
    const guild = fakeGuild({ members });
    const service = new GiveawayService(repository, fakeClient({ guild }), { error() {}, warn() {} });

    const giveaway = await service.create(baseInput({ winnersCount: 2 }));
    for (const memberId of ['winner1', 'winner2', 'challenger']) {
      await service.enter(giveaway.id, fakeMember(memberId));
    }
    await repository.updateGiveaway(giveaway.id, (g) => {
      g.status = 'ended';
      g.winnerIds = ['winner1', 'winner2'];
    });

    const result = await service.reroll(giveaway.id, 'winner1');
    assert.equal(result.ok, true);
    assert.equal(result.previousWinnerId, 'winner1');
    assert.equal(result.winnerId, 'challenger'); // the only non-winner entrant

    const stored = await service.get(giveaway.id);
    assert.deepEqual(stored.winnerIds.sort(), ['challenger', 'winner2'].sort());
    assert.equal(stored.winnerIds.includes('winner1'), false);
  });
});

test('reroll() defaults to replacing the most recently recorded winner when no target is given', async () => {
  await withRepository(async (repository) => {
    const members = new Map([
      ['winner1', fakeMember('winner1')],
      ['challenger', fakeMember('challenger')],
    ]);
    const guild = fakeGuild({ members });
    const service = new GiveawayService(repository, fakeClient({ guild }), { error() {}, warn() {} });

    const giveaway = await service.create(baseInput());
    await service.enter(giveaway.id, fakeMember('winner1'));
    await service.enter(giveaway.id, fakeMember('challenger'));
    await repository.updateGiveaway(giveaway.id, (g) => {
      g.status = 'ended';
      g.winnerIds = ['winner1'];
    });

    const result = await service.reroll(giveaway.id);
    assert.equal(result.previousWinnerId, 'winner1');
    assert.equal(result.winnerId, 'challenger');
  });
});

test('reroll() rejects a target who is not currently a winner', async () => {
  await withRepository(async (repository) => {
    const service = new GiveawayService(repository, fakeClient(), { error() {}, warn() {} });
    const giveaway = await service.create(baseInput());
    await repository.updateGiveaway(giveaway.id, (g) => {
      g.status = 'ended';
      g.winnerIds = ['winner1'];
    });

    const result = await service.reroll(giveaway.id, 'someone-else');
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'notAWinner');
  });
});

test('reroll() reports noParticipants when nobody else is eligible', async () => {
  await withRepository(async (repository) => {
    const members = new Map([['winner1', fakeMember('winner1')]]);
    const guild = fakeGuild({ members });
    const service = new GiveawayService(repository, fakeClient({ guild }), { error() {}, warn() {} });

    const giveaway = await service.create(baseInput());
    await service.enter(giveaway.id, fakeMember('winner1'));
    await repository.updateGiveaway(giveaway.id, (g) => {
      g.status = 'ended';
      g.winnerIds = ['winner1'];
    });

    const result = await service.reroll(giveaway.id);
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'noParticipants');
  });
});

// --- expiration / scheduling reconstruction ---

test('start() reconstructs a timer for a giveaway persisted with a past endAt, and it finishes on its own', async () => {
  await withRepository(async (repository) => {
    const members = new Map([['u1', fakeMember('u1')]]);
    const guild = fakeGuild({ members });
    const service = new GiveawayService(repository, fakeClient({ guild }), { error() {}, warn() {} });

    // Simulate a restart: a giveaway is on disk with status "active" and an
    // endAt already in the past (as if the bot was down past its end time).
    const giveaway = await service.create(baseInput({ endAt: Date.now() - 5000 }));
    await service.enter(giveaway.id, fakeMember('u1'));

    // A fresh service instance, as if the process restarted.
    const restarted = new GiveawayService(repository, fakeClient({ guild }), { error() {}, warn() {} });
    await restarted.start();

    await new Promise((resolve) => setTimeout(resolve, 50));

    const stored = await repository.getGiveaway(giveaway.id);
    assert.equal(stored.status, 'ended');
    restarted.stop();
  });
});

// --- Repository.updateGiveaway concurrency ---

test('updateGiveaway does not lose an update when two callers race on the same giveaway', async () => {
  await withRepository(async (repository) => {
    const giveaway = { id: 'gw_race', requirements: { requiredRoleIds: [], excludedRoleIds: [], minAccountAgeDays: 0 }, roleWeights: {} };
    await repository.saveGiveaway(giveaway);

    await Promise.all([
      repository.updateGiveaway('gw_race', (g) => { g.requirements.requiredRoleIds.push('role-a'); }),
      repository.updateGiveaway('gw_race', (g) => { g.requirements.excludedRoleIds.push('role-b'); }),
    ]);

    const stored = await repository.getGiveaway('gw_race');
    assert.deepEqual(stored.requirements.requiredRoleIds, ['role-a']);
    assert.deepEqual(stored.requirements.excludedRoleIds, ['role-b']);
  });
});
