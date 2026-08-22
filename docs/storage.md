# Storage

LuckyDraw stores data in JSON under `DATA_DIR`.

The store keeps separate documents for:

- guild configuration;
- giveaways;
- templates;
- audit events.

Writes are atomic: the new document is written to a temporary file and then renamed into place.
