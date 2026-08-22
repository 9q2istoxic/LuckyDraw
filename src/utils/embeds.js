import { EmbedBuilder } from 'discord.js';
import { formatDuration } from './duration.js';
import { ts } from './format.js';
import { t } from '../i18n/index.js';

/**
 * Builds the giveaway announcement embed — the single most-visible piece of
 * UI in the bot, since every member who sees the giveaway sees this. It now
 * takes the guild's locale and renders through i18n; earlier this had every
 * label (Winners/Entries/Ends/Time left/the join prompt) hardcoded in
 * English regardless of the server's configured language.
 */
export function giveawayEmbed(giveaway, locale = 'en') {
  const entries = Object.keys(giveaway.entries).length;
  const embed = new EmbedBuilder()
    .setTitle(giveaway.prize)
    .setDescription(giveaway.description || t(locale, 'joinPrompt'))
    .setColor(giveaway.options.color ?? 0x5865f2)
    .addFields(
      { name: t(locale, 'winnersLabel'), value: String(giveaway.winnersCount), inline: true },
      { name: t(locale, 'entriesFieldLabel'), value: String(entries), inline: true },
      { name: t(locale, 'endsLabel'), value: giveaway.status === 'active' ? ts(giveaway.endAt, 'F') : giveaway.status, inline: true },
    )
    .setFooter({ text: `LuckyDraw • ${giveaway.id}` });
  if (giveaway.options.image) embed.setImage(giveaway.options.image);
  if (giveaway.status === 'active') {
    embed.addFields({ name: t(locale, 'timeLeftLabel'), value: formatDuration(giveaway.endAt - Date.now()), inline: true });
  }
  return embed;
}
