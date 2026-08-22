# Troubleshooting

## Commands do not appear

Run `npm run deploy` after checking `CLIENT_ID` and, for development, `DEV_GUILD_ID`.

## The bot cannot publish a giveaway

Check that it has `Send Messages`, `Embed Links`, `Read Message History` and permission to use application commands in the target channel.

## Data looks missing

Check `DATA_DIR` and confirm the process is using the same working directory between restarts.
