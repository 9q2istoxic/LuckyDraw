import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } from 'discord.js';

export function entryRow(id) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`gw:enter:${id}`).setLabel('Enter Giveaway').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`gw:leave:${id}`).setLabel('Leave').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`gw:entries:${id}`).setLabel('My Entries').setStyle(ButtonStyle.Secondary),
  );
}

export function setupRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('setup:language').setLabel('Language').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('setup:logs').setLabel('Log Channel').setStyle(ButtonStyle.Secondary),
  );
}

export function languageSelect() {
  return new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('setup:language-select').setPlaceholder('Choose a language').addOptions(
    { label: 'English', value: 'en' },
    { label: 'Español', value: 'es' },
    { label: 'Português', value: 'pt' },
    { label: 'Français', value: 'fr' },
    { label: 'Deutsch', value: 'de' },
  ));
}

export function logChannelSelect(channels) {
  return new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('setup:logs-select').setPlaceholder('Choose a log channel').addOptions(
    channels.slice(0, 25).map((channel) => ({ label: channel.name.slice(0, 100), value: channel.id })).filter(Boolean),
  ));
}
