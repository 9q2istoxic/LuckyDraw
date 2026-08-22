# Changelog

## 0.2.0 - 2026-08-22

A correctness/audit pass. Nothing in this release adds new user-facing features — it fixes real defects found while auditing 0.1.0, several of which were serious enough that the bot could not run at all.

### Fixed

- **Critical: the bot could not start.** `/giveaway template` was built with `.addSubcommand()` nesting subcommands inside a subcommand, which discord.js does not support (only `subcommand` or `subcommand-group → subcommand`, never `subcommand → subcommand`). This threw the moment `commands/definitions.js` was imported, which crashed `src/index.js` and `src/deploy-commands.js` on the very first line. Fixed by using `.addSubcommandGroup()`, with the interaction routing in `src/index.js` updated to check `getSubcommandGroup()` accordingly.
- **Lost updates in `/giveaway configure`.** `Repository#saveGiveaway` replaced a giveaway wholesale, and `getGiveaway()` read outside the write queue, so two concurrent `/giveaway configure` calls (or a giveaway's post-creation requirement save) on the same giveaway could silently overwrite each other's changes. Added `Repository#updateGiveaway(id, mutator)`, which reads and mutates atomically inside the same serialized write queue as every other write, and moved every read-modify-write call site (`/giveaway configure`, giveaway creation, reroll) onto it.
- **`enter()` reported success even when it changed nothing.** The atomic entry-write correctly no-opped if a concurrent click had already recorded the entry, but the method unconditionally returned `{ ok: true }` regardless — so N simultaneous clicks on "Enter Giveaway" could all be told they'd entered even though only one entry was actually saved. Found by a concurrency test; fixed by tracking whether this call's own write took effect and returning `alreadyEntered` otherwise.
- **`/giveaway reroll` didn't do what it claimed.** It never excluded the giveaway's current winner(s) from the redraw (so the same person could "win" the reroll again), and it only ever appended the new winner to `winnerIds` without removing the one being replaced — `winnerIds` grew forever across rerolls instead of reflecting who currently holds each slot. Reroll now excludes every current winner from the pool, replaces the targeted winner in place, and accepts an optional `winner` option to specify which winner to replace (defaulting to the most recently recorded one). The audit log now records both the previous and new winner.
- **Giveaway timers kept the process alive unnecessarily.** `setTimeout` handles scheduling a giveaway's end were never `unref()`'d, which (among other things) made the test suite hang. The bot's gateway connection is what should keep the process running, not an hours-long accounting timer.
- **`/ping`'s "Bot" latency was meaningless.** It measured time elapsed before the reply had even been sent, which always read as ~0ms. Now measured as the actual round trip to defer and edit the reply.

### Changed

- **`lint` now actually lints.** It was `node --check src/index.js && node --check src/deploy-commands.js` — syntax validation of two files, not real linting, and it covered neither `commands/`, `services/`, `storage/`, `components/`, nor `utils/`. It also could not have caught the crash above (a valid-syntax call to a nonexistent method). Replaced with real ESLint across `src/` and `tests/`; CI's `npm run lint` step now means something.
- **i18n coverage was much shallower than advertised.** Only ~15 short strings were translated; the giveaway announcement embed itself (Winners/Entries/Ends/Time left, the join prompt — the single most-visible piece of UI in the bot) plus `/help`, `/about`, `/giveaway list`/`info`, template messages, and configure/reroll confirmations were all hardcoded in English regardless of the server's `/language` setting. The i18n system now supports variable interpolation, the dictionary covers every user-facing string, and `giveawayEmbed()` takes the guild's locale.
- **Lowered the Node.js requirement from >=24.17.0 to >=20.0.0.** Nothing in this codebase needs Node 24-specific APIs; the higher floor only added install friction.
- **Duration-parsing errors are now translatable.** `parseDuration()` used to throw plain English strings; it now throws an error with a `code`, and callers translate it via i18n.
- Removed `requirementsModal()` from `components/builders.js` — it was built but never wired to anything (`/giveaway configure` covers the same need as a slash command).
- Added `package-lock.json` for reproducible installs, and added an `npm audit --audit-level=high` step to CI.

### Added

- A real test suite (`tests/giveaway-service.test.js`) covering eligibility (bot exclusion, required/excluded roles, minimum account age), weighted-entry calculation, concurrent double-entry, winner selection excluding ineligible/departed members, DM notification, cancellation, the corrected reroll behavior (including the new `winner` targeting), scheduling reconstruction after a simulated restart, and — directly — the `Repository#updateGiveaway` race-condition fix. The previous suite covered only `parseDuration` and `weightedSample`.
- i18n tests confirming interpolation, fallback, and that all five languages cover the strings used by the giveaway embed and reroll flow.

### Known limitations (unchanged from 0.1.0, listed here for honesty)

- `/giveaway create` and `/giveaway configure` still take individual role options one at a time rather than a fully modal/button-driven flow — a bigger UX change than this audit pass covers.
- `minMessages` exists in the data model (for a future minimum-message-count requirement) but is not exposed via any command yet.
- No SQLite/PostgreSQL adapter yet — JSON storage only.

## 0.1.0 - 2026-08-22

Initial release.

### Added
- Initial giveaway engine.
- Weighted role entries.
- Persistent JSON storage.
- Requirements and rerolls.
- Templates.
- i18n for English, Spanish, Portuguese, French and German.
- Docker and CI.
