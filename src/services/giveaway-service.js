import { weightedSample } from '../utils/random.js';
import { id } from '../utils/ids.js';
import { parseDuration } from '../utils/duration.js';

export class GiveawayService {
  constructor(repository, client, logger = console) {
    this.repository = repository;
    this.client = client;
    this.logger = logger;
    this.timers = new Map();
  }

  async start() {
    const active = await this.repository.listGiveaways((g) => ['scheduled', 'active'].includes(g.status));
    for (const giveaway of active) this.schedule(giveaway);
  }

  stop() {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }

  schedule(giveaway) {
    if (this.timers.has(giveaway.id)) clearTimeout(this.timers.get(giveaway.id));
    const delay = Math.max(0, giveaway.endAt - Date.now());
    const timer = setTimeout(() => this.finish(giveaway.id).catch((error) => this.logger.error(error)), delay);
    // unref() so a giveaway timer (which can be hours or days out) never by
    // itself keeps the Node process alive or blocks a clean test-run exit —
    // the bot's actual gateway connection is what should keep the process
    // running, not an accounting timer for when to close a giveaway.
    timer.unref?.();
    this.timers.set(giveaway.id, timer);
  }

  async create(input) {
    const giveaway = {
      id: id('gw'),
      guildId: input.guildId,
      channelId: input.channelId,
      messageId: null,
      creatorId: input.creatorId,
      prize: input.prize,
      description: input.description ?? '',
      winnersCount: Math.max(1, Math.min(50, input.winnersCount)),
      createdAt: Date.now(),
      endAt: input.endAt,
      status: 'active',
      entries: {},
      winnerIds: [],
      // Requirements/options are accepted here, at creation time, rather than
      // being applied via a second saveGiveaway() call afterwards. A second
      // call would re-save the *whole* giveaway object from an in-memory
      // copy, which is exactly the read-modify-write pattern that can lose
      // a concurrent write (see Repository#updateGiveaway for the general
      // fix). Accepting everything up front means there's only ever one
      // save for a brand-new giveaway.
      requirements: {
        requiredRoleIds: input.requiredRoleIds ?? [],
        excludedRoleIds: input.excludedRoleIds ?? [],
        minAccountAgeDays: input.minAccountAgeDays ?? 0,
        minMessages: 0,
      },
      roleWeights: {},
      options: {
        dmWinners: input.dmWinners ?? true,
        mentionWinners: true,
        color: 0x5865f2,
        image: null,
      },
    };
    await this.repository.saveGiveaway(giveaway);
    this.schedule(giveaway);
    return giveaway;
  }

  async get(idValue) {
    return this.repository.getGiveaway(idValue);
  }

  async enter(giveawayId, member, messageCountProvider) {
    const giveaway = await this.get(giveawayId);
    if (!giveaway) return { ok: false, reason: 'unknown' };
    if (giveaway.status !== 'active') return { ok: false, reason: giveaway.status };
    if (giveaway.entries[member.id]) return { ok: false, reason: 'alreadyEntered', giveaway };

    const eligibility = await this.checkEligibility(giveaway, member, messageCountProvider);
    if (!eligibility.ok) return { ok: false, reason: eligibility.reason, giveaway };

    const weight = this.calculateWeight(giveaway, member);

    // The atomic update below re-checks `current.entries[member.id]` and
    // silently no-ops if a concurrent call already inserted it — that part
    // was already correct and is exactly what prevents a duplicate entry
    // from ever being *persisted*. But the method used to unconditionally
    // return `{ ok: true }` regardless of whether *this* call's mutation
    // actually ran, so N members clicking "Enter" on the same tick could
    // each be told they succeeded even though only one entry was saved —
    // the button would report success while doing nothing for N-1 clicks.
    // `inserted` tracks whether this call's own mutation took effect.
    let inserted = false;
    await this.repository.update((state) => {
      const current = state.giveaways[giveawayId];
      if (!current || current.status !== 'active' || current.entries[member.id]) return state;
      current.entries[member.id] = { userId: member.id, enteredAt: Date.now(), weight };
      inserted = true;
      return state;
    });

    if (!inserted) return { ok: false, reason: 'alreadyEntered', giveaway };
    return { ok: true, weight };
  }

  async leave(giveawayId, userId) {
    const giveaway = await this.get(giveawayId);
    if (!giveaway) return { ok: false, reason: 'unknown' };
    if (giveaway.status !== 'active') return { ok: false, reason: giveaway.status };
    if (!giveaway.entries[userId]) return { ok: false, reason: 'missing' };
    await this.repository.update((state) => {
      delete state.giveaways[giveawayId]?.entries[userId];
      return state;
    });
    return { ok: true };
  }

  calculateWeight(giveaway, member) {
    let weight = 1;
    for (const role of member.roles.cache.values()) weight += Number(giveaway.roleWeights[role.id] ?? 0);
    return Math.max(1, weight);
  }

  async checkEligibility(giveaway, member, messageCountProvider) {
    if (member.user.bot) return { ok: false, reason: 'bot' };
    const { requiredRoleIds, excludedRoleIds, minAccountAgeDays, minMessages } = giveaway.requirements;

    if (requiredRoleIds.some((roleId) => !member.roles.cache.has(roleId))) return { ok: false, reason: 'role' };
    if (excludedRoleIds.some((roleId) => member.roles.cache.has(roleId))) return { ok: false, reason: 'excludedRole' };

    if (minAccountAgeDays > 0) {
      const accountAge = Date.now() - member.user.createdTimestamp;
      if (accountAge < minAccountAgeDays * 86_400_000) return { ok: false, reason: 'accountAge' };
    }

    if (minMessages > 0) {
      const count = await messageCountProvider?.(member.guild.id, member.id);
      if (Number(count ?? 0) < minMessages) return { ok: false, reason: 'messages' };
    }

    return { ok: true };
  }

  async finish(giveawayId) {
    const giveaway = await this.get(giveawayId);
    if (!giveaway || !['active', 'scheduled'].includes(giveaway.status)) return null;

    const guild = await this.client.guilds.fetch(giveaway.guildId).catch(() => null);
    const channel = guild ? await guild.channels.fetch(giveaway.channelId).catch(() => null) : null;
    const eligible = [];
    if (guild) {
      for (const entry of Object.values(giveaway.entries)) {
        const member = await guild.members.fetch(entry.userId).catch(() => null);
        if (!member) continue;
        const check = await this.checkEligibility(giveaway, member);
        if (check.ok) eligible.push({ userId: member.id, weight: this.calculateWeight(giveaway, member) });
      }
    }

    const winners = weightedSample(eligible, (item) => item.weight, giveaway.winnersCount).map((item) => item.userId);
    await this.repository.update((state) => {
      const current = state.giveaways[giveawayId];
      if (!current) return state;
      current.status = 'ended';
      current.endedAt = Date.now();
      current.winnerIds = winners;
      return state;
    });
    this.timers.delete(giveawayId);

    if (channel?.isTextBased()) {
      const content = winners.length
        ? `🎉 **Giveaway ended:** ${giveaway.prize}\n${winners.map((w) => `<@${w}>`).join(', ')}`
        : `The giveaway for **${giveaway.prize}** ended without eligible winners.`;
      await channel.send({ content }).catch((error) => this.logger.warn('Could not announce giveaway end', error));
    }

    if (giveaway.options.dmWinners && guild) {
      for (const winnerId of winners) {
        const user = await this.client.users.fetch(winnerId).catch(() => null);
        if (user) await user.send(`You won **${giveaway.prize}** in **${guild.name}**!`).catch(() => {});
      }
    }

    return { giveaway, winners };
  }

  async cancel(giveawayId) {
    const giveaway = await this.get(giveawayId);
    if (!giveaway || ['ended', 'cancelled'].includes(giveaway.status)) return false;
    await this.repository.update((state) => {
      if (state.giveaways[giveawayId]) state.giveaways[giveawayId].status = 'cancelled';
      return state;
    });
    if (this.timers.has(giveawayId)) clearTimeout(this.timers.get(giveawayId));
    this.timers.delete(giveawayId);
    return true;
  }

  /**
   * Rerolls one winner of a finished giveaway. `targetWinnerId`, if given,
   * must be one of the giveaway's current winners — that's the person being
   * replaced. If omitted, the most recently recorded winner is replaced
   * (a deterministic default, documented in docs/commands.md, rather than
   * a silent/arbitrary choice).
   *
   * All current winners are excluded from the new draw, not just the one
   * being replaced — otherwise the "reroll" could trivially redraw the same
   * person and look like nothing happened. The replaced winner is removed
   * from winnerIds, not just appended past — a previous version of this
   * method only ever appended, so winnerIds grew forever across rerolls
   * instead of reflecting who currently holds each winner slot.
   */
  async reroll(giveawayId, targetWinnerId) {
    const giveaway = await this.get(giveawayId);
    if (!giveaway || giveaway.status !== 'ended') return { ok: false, reason: 'invalid' };
    if (giveaway.winnerIds.length === 0) return { ok: false, reason: 'noWinners' };

    const previousWinnerId = targetWinnerId ?? giveaway.winnerIds[giveaway.winnerIds.length - 1];
    if (!giveaway.winnerIds.includes(previousWinnerId)) return { ok: false, reason: 'notAWinner' };

    const guild = await this.client.guilds.fetch(giveaway.guildId).catch(() => null);
    if (!guild) return { ok: false, reason: 'guild' };

    const entries = [];
    for (const entry of Object.values(giveaway.entries)) {
      if (giveaway.winnerIds.includes(entry.userId)) continue; // exclude every current winner, not just the one being replaced
      const member = await guild.members.fetch(entry.userId).catch(() => null);
      if (!member) continue;
      const check = await this.checkEligibility(giveaway, member);
      if (check.ok) entries.push({ userId: member.id, weight: this.calculateWeight(giveaway, member) });
    }

    const [winner] = weightedSample(entries, (x) => x.weight, 1);
    if (!winner) return { ok: false, reason: 'noParticipants' };

    await this.repository.updateGiveaway(giveawayId, (current) => {
      const index = current.winnerIds.indexOf(previousWinnerId);
      if (index === -1) current.winnerIds.push(winner.userId);
      else current.winnerIds.splice(index, 1, winner.userId);
    });

    return { ok: true, previousWinnerId, winnerId: winner.userId };
  }
}

export function parseCreateDuration(value) {
  return Date.now() + parseDuration(value);
}
