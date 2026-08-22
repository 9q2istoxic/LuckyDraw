import path from 'node:path';
import { JsonStore } from './json-store.js';

export class Repository {
  constructor(dataDir) {
    this.store = new JsonStore(path.join(dataDir, 'luckydraw.json'));
  }

  async init() {
    await this.store.init({ version: 1, guilds: {}, giveaways: {}, templates: {}, audit: [] });
  }

  async getState() {
    return this.store.read();
  }

  async update(mutator) {
    return this.store.update(mutator);
  }

  async getGuild(guildId) {
    const state = await this.getState();
    return state.guilds[guildId] ?? { locale: 'en', logChannelId: null };
  }

  async setGuild(guildId, patch) {
    return this.update((state) => {
      state.guilds[guildId] = { locale: 'en', logChannelId: null, ...(state.guilds[guildId] ?? {}), ...patch };
      return state;
    });
  }

  async getGiveaway(giveawayId) {
    const state = await this.getState();
    return state.giveaways[giveawayId] ?? null;
  }

  async saveGiveaway(giveaway) {
    return this.update((state) => {
      state.giveaways[giveaway.id] = giveaway;
      return state;
    });
  }

  /**
   * Reads and mutates a giveaway atomically within the write queue, instead
   * of the caller doing getGiveaway() -> mutate -> saveGiveaway() as three
   * separate steps. That three-step pattern is a classic lost-update race:
   * getGiveaway() reads outside the write queue, so two concurrent callers
   * (e.g. two admins running /giveaway configure at once) can each read the
   * same snapshot, mutate their own copy, and then saveGiveaway() a whole
   * giveaway object that overwrites whatever the other caller just wrote.
   * Routing every read-modify-write through this method means the mutator
   * always runs against the freshest state, inside the same serialized
   * queue as every other write.
   */
  async updateGiveaway(giveawayId, mutator) {
    let result;
    await this.update((state) => {
      const current = state.giveaways[giveawayId];
      if (!current) return state;
      result = mutator(current) ?? current;
      return state;
    });
    return result;
  }

  async removeGiveaway(id) {
    return this.update((state) => {
      delete state.giveaways[id];
      return state;
    });
  }

  async listGiveaways(filter) {
    const state = await this.getState();
    return Object.values(state.giveaways).filter(filter ?? (() => true));
  }

  async saveTemplate(template) {
    return this.update((state) => {
      state.templates[template.id] = template;
      return state;
    });
  }

  async deleteTemplate(id) {
    return this.update((state) => {
      delete state.templates[id];
      return state;
    });
  }

  async listTemplates(guildId) {
    const state = await this.getState();
    return Object.values(state.templates).filter((template) => template.guildId === guildId);
  }

  async getTemplate(id) {
    const state = await this.getState();
    return state.templates[id] ?? null;
  }

  async audit(entry) {
    return this.update((state) => {
      state.audit.push(entry);
      if (state.audit.length > 5000) state.audit.splice(0, state.audit.length - 5000);
      return state;
    });
  }
}
