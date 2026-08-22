import { PermissionFlagsBits, SlashCommandBuilder, ChannelType } from 'discord.js';

export const commands = [
  new SlashCommandBuilder().setName('ping').setDescription('Show bot, gateway and storage latency.'),
  new SlashCommandBuilder().setName('about').setDescription('About LuckyDraw.'),
  new SlashCommandBuilder().setName('botinfo').setDescription('Show bot runtime information.'),
  new SlashCommandBuilder().setName('invite').setDescription('Get the bot invite link.'),
  new SlashCommandBuilder().setName('support').setDescription('Show support information.'),
  new SlashCommandBuilder().setName('language').setDescription('Set the server language.')
    .addStringOption((o) => o.setName('locale').setDescription('Language').setRequired(true).addChoices(
      { name: 'English', value: 'en' }, { name: 'Español', value: 'es' }, { name: 'Português', value: 'pt' }, { name: 'Français', value: 'fr' }, { name: 'Deutsch', value: 'de' },
    )).setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder().setName('setup').setDescription('Configure LuckyDraw for this server.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder().setName('help').setDescription('Browse LuckyDraw commands.')
    .addStringOption((o) => o.setName('command').setDescription('Command to explain').setRequired(false)),
  new SlashCommandBuilder().setName('giveaway').setDescription('Create and manage giveaways.')
    .addSubcommand((s) => s.setName('create').setDescription('Create a giveaway.')
      .addStringOption((o) => o.setName('prize').setDescription('Giveaway prize').setRequired(true).setMaxLength(256))
      .addStringOption((o) => o.setName('duration').setDescription('Examples: 30m, 2h, 7d').setRequired(true))
      .addIntegerOption((o) => o.setName('winners').setDescription('Number of winners').setRequired(true).setMinValue(1).setMaxValue(50))
      .addStringOption((o) => o.setName('description').setDescription('Optional description').setRequired(false).setMaxLength(1024))
      .addChannelOption((o) => o.setName('channel').setDescription('Where to publish it').setRequired(false).addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
      .addRoleOption((o) => o.setName('required_role').setDescription('Optional required role').setRequired(false))
      .addRoleOption((o) => o.setName('excluded_role').setDescription('Optional excluded role').setRequired(false))
      .addIntegerOption((o) => o.setName('min_age_days').setDescription('Minimum Discord account age in days').setRequired(false).setMinValue(0).setMaxValue(3650))
      .addBooleanOption((o) => o.setName('dm_winners').setDescription('DM winners when the giveaway ends').setRequired(false)),
    )
    .addSubcommand((s) => s.setName('info').setDescription('Show a giveaway.').addStringOption((o) => o.setName('id').setDescription('Giveaway ID').setRequired(true)))
    .addSubcommand((s) => s.setName('list').setDescription('List active giveaways.'))
    .addSubcommand((s) => s.setName('end').setDescription('End a giveaway now.').addStringOption((o) => o.setName('id').setDescription('Giveaway ID').setRequired(true)))
    .addSubcommand((s) => s.setName('cancel').setDescription('Cancel a giveaway.').addStringOption((o) => o.setName('id').setDescription('Giveaway ID').setRequired(true)))
    .addSubcommand((s) => s.setName('reroll').setDescription('Reroll a finished giveaway.')
      .addStringOption((o) => o.setName('id').setDescription('Giveaway ID').setRequired(true))
      .addUserOption((o) => o.setName('winner').setDescription('Which current winner to replace (defaults to the most recently drawn one)').setRequired(false)))
    .addSubcommand((s) => s.setName('configure').setDescription('Change giveaway requirements or role weights.')
      .addStringOption((o) => o.setName('id').setDescription('Giveaway ID').setRequired(true))
      .addRoleOption((o) => o.setName('required_role').setDescription('Role all entrants must have').setRequired(false))
      .addRoleOption((o) => o.setName('excluded_role').setDescription('Role that blocks entry').setRequired(false))
      .addRoleOption((o) => o.setName('weight_role').setDescription('Role receiving bonus entries').setRequired(false))
      .addIntegerOption((o) => o.setName('weight').setDescription('Bonus entries for weight_role (0 removes it)').setRequired(false).setMinValue(0).setMaxValue(100))
      .addIntegerOption((o) => o.setName('min_age_days').setDescription('Minimum account age in days').setRequired(false).setMinValue(0).setMaxValue(3650))
    )
    .addSubcommandGroup((g) => g.setName('template').setDescription('Manage templates.')
      .addSubcommand((t) => t.setName('create').setDescription('Create a template.')
        .addStringOption((o) => o.setName('name').setDescription('Template name').setRequired(true))
        .addStringOption((o) => o.setName('prize').setDescription('Default prize').setRequired(true))
        .addStringOption((o) => o.setName('duration').setDescription('Default duration').setRequired(true))
        .addIntegerOption((o) => o.setName('winners').setDescription('Default winners').setRequired(true).setMinValue(1).setMaxValue(50)))
      .addSubcommand((t) => t.setName('list').setDescription('List templates.'))
      .addSubcommand((t) => t.setName('use').setDescription('Create a giveaway from a template.').addStringOption((o) => o.setName('name').setDescription('Template name').setRequired(true)))
      .addSubcommand((t) => t.setName('delete').setDescription('Delete a template.').addStringOption((o) => o.setName('name').setDescription('Template name').setRequired(true)))
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
];
