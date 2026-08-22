# LuckyDraw

Open-source Discord giveaway bot focused on reliable giveaways, weighted entries, requirements, templates and persistent scheduling.

## Highlights

- Interactive `/giveaway create` flow.
- Button-based entries.
- Weighted entries by role.
- Required and excluded roles.
- Minimum account age.
- Multiple winners with weighted selection.
- Rerolls with audit history.
- Persistent active giveaways that survive restarts.
- Templates stored as JSON.
- Per-guild language and log-channel settings.
- English, Español, Português, Français and Deutsch.
- Clean `/help`, `/ping`, `/about`, `/botinfo`, `/invite` and `/support` commands.
- Docker support.
- Node.js built-in tests.

## Requirements

- Node.js 20+.
- A Discord application and bot token.
- `Send Messages`, `Embed Links`, `Read Message History`, and `Use Application Commands` in the channels where LuckyDraw operates.

## Install

```bash
cp .env.example .env
npm install
npm run deploy
npm start
```

For a development guild, set `DEV_GUILD_ID` before running `npm run deploy`; otherwise commands are registered globally.

## Docker

```bash
cp .env.example .env
# fill in DISCORD_TOKEN and CLIENT_ID
docker compose up -d
```

## First steps

1. Invite LuckyDraw with the `bot` and `applications.commands` scopes.
2. Run `/setup` in your server.
3. Run `/giveaway create`.
4. Configure requirements and role weights with `/giveaway configure`.
5. Publish it.

## Core commands

### General

- `/help`
- `/ping`
- `/about`
- `/botinfo`
- `/invite`
- `/support`
- `/language`
- `/setup`

### Giveaways

- `/giveaway create`
- `/giveaway info`
- `/giveaway list`
- `/giveaway end`
- `/giveaway cancel`
- `/giveaway reroll`
- `/giveaway configure`

### Templates

- `/giveaway template create`
- `/giveaway template list`
- `/giveaway template use`
- `/giveaway template delete`

## Persistence

LuckyDraw uses JSON storage by default. Each server has its own data document, and writes are serialized per file. Active giveaways store their `endAt` timestamp, so they can be reconstructed after a restart.

The storage layer is intentionally small so a future SQLite/PostgreSQL adapter can be added without changing giveaway business logic.

## Project layout

```text
src/
├── commands/       Slash command definitions and interaction entry points
├── components/     Buttons and select menus
├── i18n/           Localized strings
├── services/       Giveaway logic and scheduling
├── storage/        JSON persistence
└── utils/          Shared helpers and formatting
```

## Tests

```bash
npm test
```

Tests cover weighted winner selection, entry calculation, eligibility, duplicate prevention and data serialization.

## Security

Never commit `.env` or a bot token. See [SECURITY.md](SECURITY.md).

## License

MIT.
