# Getting started

## Create the Discord application

1. Open the Discord Developer Portal.
2. Create an application.
3. Create a bot user.
4. Copy its token into `.env` as `DISCORD_TOKEN`.
5. Copy the application ID into `CLIENT_ID`.
6. Invite the bot with `bot` and `applications.commands` scopes.

## Run locally

```bash
npm install
npm run deploy
npm start
```

For development, set `DEV_GUILD_ID` so slash commands are registered to one guild.
