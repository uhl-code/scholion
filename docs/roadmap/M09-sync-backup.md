# M09 — Sync, backup, encryption

**Goal:** projects follow the user across devices through any folder sync, are backed up automatically, and can be end-to-end encrypted.

**Feature IDs:** SYN-01, SYN-04, STO-03, COL-03, APP-11, EXP-13 (backups), ENC-04, ENC-07, ENC-08; SYN-02, VER-11 and ENC-10 (P2, optional within this milestone).

**Specs:** [storage-sync.md](../tech/storage-sync.md), [encryption.md](../tech/encryption.md).

## Tasks

- [ ] **M09-01 Multi-device simulator.** In `@scholion/sync/testing` (`packages/sync/src/testing/`, architecture.md): devices, delays, reordering, duplicates, conflict copies; convergence property tests.
- [ ] **M09-02 Compaction.** Snapshot policy, own-file deletion with grace period, load optimization by version vectors. Measure on the phone how long the first merge of two devices' changes blocks the editor while someone types (0.2 s on the cloud machine), and merge in a worker if it is felt ([ADR-0003](../decisions/0003-crdt-loro.md#importing-updates-m00-11n-one-by-one-not-in-one-batch), M00-11n).
- [ ] **M09-03 Folder sync UX.** Guidance for common sync tools, placeholder detection, conflict-copy listing, device list with last activity.
- [ ] **M09-04 Backups.** Rotating archives (browser and desktop locations), restore preview, reminder for off-device copies. Restoring an encrypted project as a new one changes its ID, to which every file is bound, so every file is encrypted anew.
- [ ] **M09-05 Encrypted sync and key management (SYN-04, ENC-07, ENC-08).** Encrypted projects in synced folders on several devices; key-change detection with authenticated key-change records; [several key files in one folder](../tech/encryption.md#key-files) (two devices that turned encryption on or re-keyed at the same time, a planted file, conflict copies) without losing a key or writing with an outdated one, conflict copies merged if their `mac` fits; a key file read again just before it is replaced, and an old one removed only when no file of its key is left; turning encryption off reaches other devices only through an authenticated record; re-key, after which files of an older key epoch need the author's confirmation; passkey unlock through WebAuthn PRF on the final domain; encrypted backups (ENC-04).
- [ ] **M09-06 Network log.** Settings → Privacy view; all outbound requests recorded.
- [ ] **M09-07 Shared folder collaboration.** Two people on one synced project: device labels as authors in history and comments.
- [ ] **M09-08 Optional: WebDAV sync (P2).** Browser provider for Nextcloud/WebDAV via desktop HTTP plugin or CORS-enabled servers.
- [ ] **M09-09 Optional: Git integration (P2).** Desktop git init and commits per snapshot.
- [ ] **M09-10 Tests.** Convergence nightly with 3+ devices; encryption tests from [encryption.md](../tech/encryption.md#tests) with several devices; crash and corruption tests on synced folders.
- [ ] **M09-11 Optional: open-format backups (ENC-10, P2).** Archives in the age format (passphrase or age recipients, including post-quantum hybrid keys); round trip with the `age` command-line tool in CI.

## Demo script

1. Put a project into a Syncthing (or Nextcloud/Proton Drive) folder; edit offline on the laptop and the phone (desktop/folder on laptop, archive or folder on phone); bring both online; both show all edits.
2. Enable encryption with a passphrase; inspect the synced folder: no readable text; unlock on the second device.
3. Restore yesterday's backup as a new project.

## Exit criteria

- Convergence property tests green with thousands of scenarios; no plaintext in encrypted sync folders; backup and restore verified on real devices.
