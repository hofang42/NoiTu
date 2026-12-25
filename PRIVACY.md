# HermesBet Privacy Policy

Effective date: December 25, 2026

This policy explains what data HermesBet, a free Discord game bot, handles and why. The source code is in the [NoiTu repository](https://github.com/hofang42/NoiTu).

## What the bot reads

Through Discord, the bot receives messages and reactions in channels it can see, and the commands, buttons, menus and forms people use. It reads message text to recognize `hb` commands and game answers. It also reads user, server, channel and message IDs, display names while a game runs, and the permissions needed to allow certain commands.

The bot does not keep an archive of your conversations.

## What the bot stores

The database identifies people and servers by their Discord IDs. It stores:

- **Coins and gifts:** balances, bets in open rounds, and who gave coins to whom, how much and when.
- **Game progress:** scores, items, daily streaks, quests, cooldowns, records and choices made in games.
- **Word games:** the current game in each channel, accepted words and guesses, and the Discord IDs of players whose turns or guesses must be tracked.
- **Word sources:** message IDs with the word played, so the bot can explain where a word comes from.
- **Dictionary data:** words that server moderators add, and saved results of online word lookups.
- **Settings:** language choices and the channels where some features are turned on.

This data is used only to run the games, rankings, limits and settings. It is not sold or used for advertising.

The bot also writes technical logs. Error entries can include Discord IDs or details of the request that failed.

## What is shared

- **Discord:** the bot sends its replies through Discord. Rankings, gifts, shared boards and game results are visible to people in the channel.
- **Dictionary sites:** to check a word, the bot may send the word or part of it to `api.dictionaryapi.dev`, `en.wiktionary.org` or `vi.wiktionary.org`. It does not send who asked, or any Discord ID.
- **Hosting:** the bot, its database and backups are on a rented cloud server.

## How long data is kept

Most records, including coins, gifts, scores, items and progress, have no automatic expiry and are kept until they are replaced or deleted. Finished rounds and shared boards are removed, while the coins won or lost remain. Old technical logs are overwritten as new ones are written.

Copies of the database are made before updates so data can be restored. These backups do not expire automatically.

Removing the bot from a server or leaving a server does not delete stored data.

## Deleting your data

Open an issue on [GitHub Issues](https://github.com/hofang42/NoiTu/issues) and ask for deletion, giving your Discord user ID and the server ID. You may be asked to confirm that the account is yours. Requests are handled by hand. Messages already posted on Discord are not affected.

Issues are public, so do not post passwords, tokens, private messages or identity documents.

## Changes

If this policy changes, the date above will change too.
