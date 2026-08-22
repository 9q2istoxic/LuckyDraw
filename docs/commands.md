# Commands

See `/help` in Discord for the live command tree.

The main giveaway flow is:

```text
/giveaway create
/giveaway info
/giveaway list
/giveaway end
/giveaway cancel
/giveaway reroll
/giveaway configure
```

Template commands live under `/giveaway template` (create, list, use, delete).

## Reroll semantics

`/giveaway reroll id:<id> [winner:<@member>]` replaces one winner. If `winner` is given, it must be one of the giveaway's current winners — that's the person being replaced. If omitted, the most recently recorded winner is replaced. Every current winner (not just the one being replaced) is excluded from the redraw, so a reroll can never trivially pick the same person again.
