import 'dotenv/config';
import { Client, GatewayIntentBits, Collection, Events, EmbedBuilder, PermissionFlagsBits } from 'discord.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { commands } from './commands/definitions.js';
import { Repository } from './storage/repository.js';
import { GiveawayService } from './services/giveaway-service.js';
import { giveawayEmbed } from './utils/embeds.js';
import { entryRow, setupRow, languageSelect, logChannelSelect } from './components/builders.js';
import { t, normalizeLocale } from './i18n/index.js';
import { formatDuration, parseDuration } from './utils/duration.js';
import { id } from './utils/ids.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const token = process.env.DISCORD_TOKEN;
const clientId = process.env.CLIENT_ID;
const dataDir = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));

if (!token || !clientId) {
  console.error('Missing DISCORD_TOKEN or CLIENT_ID. Copy .env.example to .env and configure both values.');
  process.exit(1);
}

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });
const repository = new Repository(dataDir);
const service = new GiveawayService(repository, client, console);
client.commands = new Collection(commands.map((command) => [command.name, command]));

function admin(interaction) {
  return interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) || interaction.memberPermissions?.has(PermissionFlagsBits.Administrator);
}

async function localeOf(interaction) {
  return (await repository.getGuild(interaction.guildId)).locale ?? 'en';
}

async function audit(interaction, action, details = {}) {
  const entry = { id: id('audit'), guildId: interaction.guildId, actorId: interaction.user.id, action, createdAt: Date.now(), ...details };
  await repository.audit(entry);
  const config = await repository.getGuild(interaction.guildId);
  if (!config.logChannelId) return;
  const channel = await interaction.guild.channels.fetch(config.logChannelId).catch(() => null);
  if (!channel?.isTextBased()) return;
  const embed = new EmbedBuilder().setTitle(`LuckyDraw • ${action}`).setColor(0x5865f2).setTimestamp();
  const description = Object.entries(details).map(([key, value]) => `**${key}**: ${String(value).slice(0, 800)}`).join('\n');
  embed.setDescription(`**Actor:** <@${interaction.user.id}>\n${description}`);
  await channel.send({ embeds: [embed] }).catch(() => {});
}

async function updateGiveawayMessage(giveaway, locale) {
  const channel = await client.channels.fetch(giveaway.channelId).catch(() => null);
  if (!channel?.isTextBased() || !giveaway.messageId) return;
  const message = await channel.messages.fetch(giveaway.messageId).catch(() => null);
  if (!message) return;
  if (giveaway.status === 'active') await message.edit({ embeds: [giveawayEmbed(giveaway, locale)], components: [entryRow(giveaway.id)] }).catch(() => {});
}

client.once(Events.ClientReady, async (ready) => {
  await repository.init();
  await service.start();
  console.log(`Logged in as ${ready.user.tag}`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isButton()) return handleButton(interaction);
    if (interaction.isStringSelectMenu()) return handleSelect(interaction);
    if (interaction.isChatInputCommand()) return handleCommand(interaction);
  } catch (error) {
    console.error(error);
    const payload = { content: 'Something went wrong while processing that action.', ephemeral: true };
    if (interaction.replied || interaction.deferred) await interaction.followUp(payload).catch(() => {});
    else await interaction.reply(payload).catch(() => {});
  }
});

async function handleButton(interaction) {
  const locale = await localeOf(interaction);

  if (interaction.customId.startsWith('gw:enter:')) {
    const giveawayId = interaction.customId.split(':')[2];
    const result = await service.enter(giveawayId, interaction.member);
    const message = result.ok
      ? t(locale, 'entered')
      : t(locale, result.reason === 'alreadyEntered' ? 'alreadyEntered' : result.reason === 'ended' ? 'ended' : result.reason === 'cancelled' ? 'cancelled' : result.reason === 'unknown' ? 'unknownGiveaway' : 'notEligible');
    if (result.ok) await updateGiveawayMessage(result.giveaway, locale);
    await interaction.reply({ content: result.ok ? `${message}\n${t(locale, 'entriesLabel', { weight: result.weight })}` : message, ephemeral: true });
    if (result.ok) await audit(interaction, 'giveaway.entered', { giveawayId, weight: result.weight });
    return;
  }

  if (interaction.customId.startsWith('gw:leave:')) {
    const giveawayId = interaction.customId.split(':')[2];
    const result = await service.leave(giveawayId, interaction.user.id);
    const giveaway = result.ok ? await service.get(giveawayId) : null;
    if (giveaway) await updateGiveawayMessage(giveaway, locale);
    await interaction.reply({ content: result.ok ? t(locale, 'leftGiveaway') : t(locale, result.reason === 'unknown' ? 'unknownGiveaway' : 'ended'), ephemeral: true });
    if (result.ok) await audit(interaction, 'giveaway.left', { giveawayId });
    return;
  }

  if (interaction.customId.startsWith('gw:entries:')) {
    const giveawayId = interaction.customId.split(':')[2];
    const giveaway = await service.get(giveawayId);
    const entry = giveaway?.entries?.[interaction.user.id];
    await interaction.reply({ content: entry ? t(locale, 'yourEntries', { weight: entry.weight }) : t(locale, 'notInGiveaway'), ephemeral: true });
    return;
  }

  if (interaction.customId === 'setup:language') {
    await interaction.reply({ content: t(locale, 'selectLanguagePrompt'), components: [languageSelect()], ephemeral: true });
    return;
  }

  if (interaction.customId === 'setup:logs') {
    const channels = interaction.guild.channels.cache.filter((channel) => channel.isTextBased() && channel.viewable).map((channel) => channel);
    await interaction.reply({ content: t(locale, 'selectLogChannelPrompt'), components: [logChannelSelect(channels)], ephemeral: true });
  }
}

async function handleSelect(interaction) {
  if (interaction.customId === 'setup:language-select') {
    const newLocale = normalizeLocale(interaction.values[0]);
    await repository.setGuild(interaction.guildId, { locale: newLocale });
    await interaction.update({ content: t(newLocale, 'setupSaved'), components: [] });
    return;
  }
  if (interaction.customId === 'setup:logs-select') {
    const locale = await localeOf(interaction);
    await repository.setGuild(interaction.guildId, { logChannelId: interaction.values[0] });
    await interaction.update({ content: t(locale, 'logChannelSaved'), components: [] });
  }
}

async function handleCommand(interaction) {
  const locale = await localeOf(interaction);
  const name = interaction.commandName;

  if (name === 'ping') return handlePing(interaction, locale);
  if (name === 'about') return handleAbout(interaction, locale);
  if (name === 'botinfo') return handleBotinfo(interaction);
  if (name === 'invite') return handleInvite(interaction);
  if (name === 'support') return interaction.reply({ content: t(locale, 'supportNotConfigured'), ephemeral: true });

  if (name === 'language') {
    if (!admin(interaction)) return interaction.reply({ content: t(locale, 'noPermission'), ephemeral: true });
    const newLocale = normalizeLocale(interaction.options.getString('locale'));
    await repository.setGuild(interaction.guildId, { locale: newLocale });
    await interaction.reply({ content: t(newLocale, 'saved'), ephemeral: true });
    return;
  }

  if (name === 'setup') {
    if (!admin(interaction)) return interaction.reply({ content: t(locale, 'noPermission'), ephemeral: true });
    await interaction.reply({ content: t(locale, 'setupTitle'), components: [setupRow()], ephemeral: true });
    return;
  }

  if (name === 'help') return handleHelp(interaction, locale);

  if (name !== 'giveaway') return;
  if (!admin(interaction)) return interaction.reply({ content: t(locale, 'noPermission'), ephemeral: true });

  const group = interaction.options.getSubcommandGroup(false);
  if (group === 'template') return handleTemplate(interaction, locale);

  const sub = interaction.options.getSubcommand();
  if (sub === 'create') return createGiveaway(interaction, locale);
  if (sub === 'info') return giveawayInfo(interaction, locale);
  if (sub === 'list') return giveawayList(interaction, locale);
  if (sub === 'end') return giveawayEnd(interaction, locale);
  if (sub === 'cancel') return giveawayCancel(interaction, locale);
  if (sub === 'reroll') return giveawayReroll(interaction, locale);
  if (sub === 'configure') return giveawayConfigure(interaction, locale);
}

async function handlePing(interaction, locale) {
  // Bot latency is measured as the round trip to actually defer + edit the
  // reply, not the time to run an unrelated local computation beforehand —
  // measuring "time since started" before the reply exists always reads as
  // ~0ms and doesn't tell you anything about real responsiveness.
  const start = Date.now();
  await interaction.deferReply();
  const botLatency = Date.now() - start;

  const storageStart = Date.now();
  const state = await repository.getState();
  const storageLatency = Date.now() - storageStart;

  await interaction.editReply({
    embeds: [
      new EmbedBuilder()
        .setTitle(t(locale, 'ping'))
        .setColor(0x5865f2)
        .addFields(
          { name: t(locale, 'pingBot'), value: `${botLatency} ms`, inline: true },
          { name: t(locale, 'pingGateway'), value: `${Math.max(0, Math.round(client.ws.ping))} ms`, inline: true },
          { name: t(locale, 'pingStorage'), value: `${storageLatency} ms • v${state.version}`, inline: true },
        )
        .setFooter({ text: 'LuckyDraw' }),
    ],
  });
}

async function handleAbout(interaction, locale) {
  await interaction.reply({
    embeds: [
      new EmbedBuilder()
        .setTitle('LuckyDraw')
        .setDescription(t(locale, 'aboutDescription'))
        .setColor(0x5865f2)
        .addFields(
          { name: t(locale, 'aboutStackLabel'), value: t(locale, 'aboutStackValue') },
          { name: t(locale, 'aboutLicenseLabel'), value: 'MIT' },
        ),
    ],
  });
}

async function handleBotinfo(interaction) {
  const { version } = await import('discord.js');
  await interaction.reply({
    content: `Node.js ${process.version}\ndiscord.js ${version}\nUptime: ${formatDuration(process.uptime() * 1000)}`,
    ephemeral: true,
  });
}

async function handleInvite(interaction) {
  const url = `https://discord.com/oauth2/authorize?client_id=${clientId}&scope=bot%20applications.commands&permissions=274877908992`;
  const locale = await localeOf(interaction);
  await interaction.reply({ content: t(locale, 'inviteMessage', { url }), ephemeral: true });
}

async function handleHelp(interaction, locale) {
  const commandName = interaction.options.getString('command');
  const embed = new EmbedBuilder().setTitle(t(locale, 'helpTitle')).setColor(0x5865f2);
  if (commandName) {
    embed.setDescription(t(locale, 'helpCommandHint', { command: commandName }));
  } else {
    embed.setDescription(
      `**${t(locale, 'helpGeneral')}**\n\`/ping\` \`/about\` \`/botinfo\` \`/invite\` \`/support\` \`/language\` \`/setup\`\n\n` +
        `**${t(locale, 'helpGiveaways')}**\n\`/giveaway create\` \`/giveaway info\` \`/giveaway list\` \`/giveaway end\` \`/giveaway cancel\` \`/giveaway reroll\` \`/giveaway configure\`\n\n` +
        `**${t(locale, 'helpTemplates')}**\n\`/giveaway template create\` \`/giveaway template list\` \`/giveaway template use\` \`/giveaway template delete\``,
    );
  }
  await interaction.reply({ embeds: [embed], ephemeral: true });
}

async function createGiveaway(interaction, locale) {
  const duration = interaction.options.getString('duration');
  let endAt;
  try {
    endAt = Date.now() + parseDuration(duration);
  } catch (error) {
    const key = { invalid: 'durationInvalid', tooShort: 'durationTooShort', tooLong: 'durationTooLong' }[error.code] ?? 'durationInvalid';
    return interaction.reply({ content: t(locale, key), ephemeral: true });
  }

  const channel = interaction.options.getChannel('channel') ?? interaction.channel;
  if (!channel?.isTextBased()) return interaction.reply({ content: t(locale, 'chooseTextChannel'), ephemeral: true });

  const requiredRole = interaction.options.getRole('required_role');
  const excludedRole = interaction.options.getRole('excluded_role');
  const minAge = interaction.options.getInteger('min_age_days');
  const dmWinners = interaction.options.getBoolean('dm_winners');

  // Requirements/options are passed straight into create() so the giveaway
  // is fully formed in a single save — see the comment on
  // GiveawayService#create for why a second, separate save here would
  // reintroduce a lost-update race with anyone entering in the meantime.
  const giveaway = await service.create({
    guildId: interaction.guildId,
    channelId: channel.id,
    creatorId: interaction.user.id,
    prize: interaction.options.getString('prize'),
    description: interaction.options.getString('description') ?? '',
    winnersCount: interaction.options.getInteger('winners'),
    endAt,
    requiredRoleIds: requiredRole ? [requiredRole.id] : [],
    excludedRoleIds: excludedRole ? [excludedRole.id] : [],
    minAccountAgeDays: minAge ?? 0,
    dmWinners: dmWinners ?? true,
  });

  const message = await channel.send({ embeds: [giveawayEmbed(giveaway, locale)], components: [entryRow(giveaway.id)] });
  await repository.updateGiveaway(giveaway.id, (current) => {
    current.messageId = message.id;
  });

  await audit(interaction, 'giveaway.created', { giveawayId: giveaway.id, prize: giveaway.prize });
  await interaction.reply({ content: t(locale, 'giveawayCreated', { id: giveaway.id, channel: `${channel}` }), ephemeral: true });
}

async function giveawayInfo(interaction, locale) {
  const giveaway = await service.get(interaction.options.getString('id'));
  if (!giveaway) return interaction.reply({ content: t(locale, 'unknownGiveaway'), ephemeral: true });
  await interaction.reply({ embeds: [giveawayEmbed(giveaway, locale)], ephemeral: true });
}

async function giveawayList(interaction, locale) {
  const list = await repository.listGiveaways((g) => g.guildId === interaction.guildId && ['active', 'scheduled'].includes(g.status));
  const embed = new EmbedBuilder().setTitle(t(locale, 'activeGiveawaysTitle')).setColor(0x5865f2);
  embed.setDescription(
    list.length
      ? list.map((g) => t(locale, 'giveawayListLine', { id: g.id, prize: g.prize, winners: g.winnersCount, ends: g.endAt ? `<t:${Math.floor(g.endAt / 1000)}:R>` : '—' })).join('\n')
      : t(locale, 'noActiveGiveaways'),
  );
  await interaction.reply({ embeds: [embed], ephemeral: true });
}

async function giveawayEnd(interaction, locale) {
  const giveawayId = interaction.options.getString('id');
  const result = await service.finish(giveawayId);
  if (!result) return interaction.reply({ content: t(locale, 'unknownGiveaway'), ephemeral: true });
  await audit(interaction, 'giveaway.ended', { giveawayId, winners: result.winners.join(', ') || 'none' });
  const winnersText = result.winners.length ? result.winners.map((w) => `<@${w}>`).join(', ') : t(locale, 'noEligibleWinners');
  await interaction.reply({ content: `${t(locale, 'giveawayEnded')} ${winnersText}`, ephemeral: true });
}

async function giveawayCancel(interaction, locale) {
  const giveawayId = interaction.options.getString('id');
  const ok = await service.cancel(giveawayId);
  if (!ok) return interaction.reply({ content: t(locale, 'unknownGiveaway'), ephemeral: true });
  await audit(interaction, 'giveaway.cancelled', { giveawayId });
  await interaction.reply({ content: t(locale, 'giveawayCancelled'), ephemeral: true });
}

async function giveawayReroll(interaction, locale) {
  const giveawayId = interaction.options.getString('id');
  const targetUser = interaction.options.getUser('winner');
  const result = await service.reroll(giveawayId, targetUser?.id);

  if (!result.ok) {
    const key = { noWinners: 'rerollNoWinners', notAWinner: 'rerollNotAWinner', noParticipants: 'noParticipants' }[result.reason];
    const message = key === 'rerollNotAWinner' ? t(locale, key, { user: targetUser ? `${targetUser}` : '' }) : key ? t(locale, key) : t(locale, 'cannotReroll');
    return interaction.reply({ content: message, ephemeral: true });
  }

  await audit(interaction, 'giveaway.reroll', { giveawayId, previousWinner: result.previousWinnerId, newWinner: result.winnerId });
  await interaction.reply({ content: t(locale, 'newWinnerReplaced', { previous: `<@${result.previousWinnerId}>`, winner: `<@${result.winnerId}>` }), ephemeral: true });
}

async function giveawayConfigure(interaction, locale) {
  const giveawayId = interaction.options.getString('id');
  const existing = await service.get(giveawayId);
  if (!existing || existing.guildId !== interaction.guildId) return interaction.reply({ content: t(locale, 'unknownGiveaway'), ephemeral: true });
  if (existing.status !== 'active') return interaction.reply({ content: t(locale, 'onlyActiveCanConfigure'), ephemeral: true });

  const required = interaction.options.getRole('required_role');
  const excluded = interaction.options.getRole('excluded_role');
  const weightRole = interaction.options.getRole('weight_role');
  const weight = interaction.options.getInteger('weight');
  const age = interaction.options.getInteger('min_age_days');

  const changed = [];

  // Every mutation happens inside updateGiveaway's atomic callback, reading
  // the freshest state at write time — not a get() + mutate + saveGiveaway()
  // sequence, which is the read-modify-write pattern that let two
  // concurrent /giveaway configure calls silently clobber each other.
  const updated = await repository.updateGiveaway(giveawayId, (giveaway) => {
    if (required) {
      if (!giveaway.requirements.requiredRoleIds.includes(required.id)) giveaway.requirements.requiredRoleIds.push(required.id);
      changed.push(t(locale, 'changeRequired', { role: `${required}` }));
    }
    if (excluded) {
      if (!giveaway.requirements.excludedRoleIds.includes(excluded.id)) giveaway.requirements.excludedRoleIds.push(excluded.id);
      changed.push(t(locale, 'changeExcluded', { role: `${excluded}` }));
    }
    if (weightRole && weight != null) {
      if (weight === 0) delete giveaway.roleWeights[weightRole.id];
      else giveaway.roleWeights[weightRole.id] = weight;
      changed.push(t(locale, 'changeWeight', { role: `${weightRole}`, weight }));
    }
    if (age != null) {
      giveaway.requirements.minAccountAgeDays = age;
      changed.push(t(locale, 'changeAge', { age }));
    }
  });

  if (!changed.length) return interaction.reply({ content: t(locale, 'chooseAtLeastOneSetting'), ephemeral: true });

  await updateGiveawayMessage(updated, locale);
  await audit(interaction, 'giveaway.configured', { giveawayId, changes: changed.join(', ') });
  await interaction.reply({ content: t(locale, 'configureUpdated', { id: giveawayId, changes: changed.join(' • ') }), ephemeral: true });
}

async function handleTemplate(interaction, locale) {
  const sub = interaction.options.getSubcommand();

  if (sub === 'create') {
    const name = interaction.options.getString('name').trim();
    const existing = (await repository.listTemplates(interaction.guildId)).find((tpl) => tpl.name.toLowerCase() === name.toLowerCase());
    if (existing) return interaction.reply({ content: t(locale, 'templateExists'), ephemeral: true });
    const template = { id: id('tpl'), guildId: interaction.guildId, name, prize: interaction.options.getString('prize'), duration: interaction.options.getString('duration'), winners: interaction.options.getInteger('winners'), createdAt: Date.now() };
    await repository.saveTemplate(template);
    await audit(interaction, 'template.created', { name, templateId: template.id });
    return interaction.reply({ content: t(locale, 'templateSaved', { name }), ephemeral: true });
  }

  const templates = await repository.listTemplates(interaction.guildId);
  if (sub === 'list') {
    const content = templates.length
      ? templates.map((tpl) => t(locale, 'templateLine', { name: tpl.name, prize: tpl.prize, winners: tpl.winners, duration: tpl.duration })).join('\n')
      : t(locale, 'noTemplates');
    return interaction.reply({ content, ephemeral: true });
  }

  const name = interaction.options.getString('name').trim();
  const template = templates.find((tpl) => tpl.name.toLowerCase() === name.toLowerCase());
  if (!template) return interaction.reply({ content: t(locale, 'templateNotFound'), ephemeral: true });

  if (sub === 'delete') {
    await repository.deleteTemplate(template.id);
    await audit(interaction, 'template.deleted', { name });
    return interaction.reply({ content: t(locale, 'templateDeleted', { name }), ephemeral: true });
  }

  if (sub === 'use') {
    let endAt;
    try {
      endAt = Date.now() + parseDuration(template.duration);
    } catch (error) {
      const key = { invalid: 'durationInvalid', tooShort: 'durationTooShort', tooLong: 'durationTooLong' }[error.code] ?? 'durationInvalid';
      return interaction.reply({ content: t(locale, key), ephemeral: true });
    }

    const giveaway = await service.create({
      guildId: interaction.guildId,
      channelId: interaction.channelId,
      creatorId: interaction.user.id,
      prize: template.prize,
      description: '',
      winnersCount: template.winners,
      endAt,
    });

    const message = await interaction.channel.send({ embeds: [giveawayEmbed(giveaway, locale)], components: [entryRow(giveaway.id)] });
    await repository.updateGiveaway(giveaway.id, (current) => {
      current.messageId = message.id;
    });

    await audit(interaction, 'giveaway.created_from_template', { giveawayId: giveaway.id, template: template.name });
    return interaction.reply({ content: t(locale, 'templateCreatedGiveaway', { id: giveaway.id, name: template.name }), ephemeral: true });
  }
}

await repository.init();
await client.login(token);

process.once('SIGINT', () => { service.stop(); client.destroy(); process.exit(0); });
process.once('SIGTERM', () => { service.stop(); client.destroy(); process.exit(0); });
