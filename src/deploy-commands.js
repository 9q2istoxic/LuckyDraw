import 'dotenv/config';
import { REST, Routes } from 'discord.js';
import { commands } from './commands/definitions.js';

const { DISCORD_TOKEN, CLIENT_ID, DEV_GUILD_ID } = process.env;

if (process.argv.includes('--dry-run')) {
  console.log(`Validated ${commands.length} command definitions.`);
  process.exit(0);
}
if (!DISCORD_TOKEN || !CLIENT_ID) throw new Error('DISCORD_TOKEN and CLIENT_ID are required.');

const rest = new REST({ version: '10' }).setToken(DISCORD_TOKEN);
const body = commands.map((command) => command.toJSON());

if (DEV_GUILD_ID) {
  await rest.put(Routes.applicationGuildCommands(CLIENT_ID, DEV_GUILD_ID), { body });
  console.log(`Registered ${body.length} commands in guild ${DEV_GUILD_ID}.`);
} else {
  await rest.put(Routes.applicationCommands(CLIENT_ID), { body });
  console.log(`Registered ${body.length} global commands.`);
}
