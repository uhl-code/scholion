---
paths:
  - "packages/core/**"
  - "packages/vault/**"
  - "packages/sync/**"
  - "packages/markdown/**"
---

# Domain, storage and sync rules

Specs: [data-model](../../docs/tech/data-model.md), [vault-format](../../docs/tech/vault-format.md), [storage-sync](../../docs/tech/storage-sync.md), [versioning](../../docs/tech/versioning.md).

- `packages/core` is pure: no DOM, no I/O, no global time or randomness (inject clock and RNG), no React.
- Every mutation is a command: zod argument schema, pure implementation, one Loro transaction (two where something is made or repaired first), its name as origin, where the change comes from, undo grouping, declared callers (`ui`, `mcp-propose`, `mcp-apply`).
- The invariants in data-model.md hold after every command; each command gets property tests that check them on random documents.
- IDs only from the ID helper; peer IDs are never reused; identity never comes from titles, positions or file names.
- Any change to the stored format (Loro layout, update-file header, manifest, mirror syntax) bumps `formatVersion`, adds a migration with a test from every earlier version, and updates the spec in the same commit.
- Writes are atomic (temporary file, flush, rename) and checksummed; corrupted files are skipped and reported, never deleted. Compaction deletes only this device's own files after the grace period.
- Mirror output is deterministic and byte-identical for the same state; golden tests compare against `fixtures/`.
- Parsers for files written by people or AI never throw on bad input: they return typed errors with positions, and nothing is applied without review.
- Sync code assumes duplicates, reordering, delays and conflict copies; the multi-device simulator in `@scholion/sync/testing` (`packages/sync/src/testing/`) covers every new path.
