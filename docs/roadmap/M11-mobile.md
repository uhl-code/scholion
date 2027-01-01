# M11 — Mobile apps and platform polish

**Goal:** decide and build native mobile shells where they add value; polish touch, pen and share flows on phones and tablets.

**Feature IDs:** PLT-03, PLT-04, CAN-02 (pen polish); decisions D-05 (re-evaluate) and D-06 (Google Play and F-Droid).

**Specs:** [platforms-release.md](../tech/platforms-release.md#mobile-m11), ADR-0005.

## Tasks

- [ ] **M11-01 Spike.** Tauri 2 mobile vs. Capacitor against the criteria in platforms-release.md — including F-Droid buildability (built from source, free-software dependencies only) — on a real Android phone; record the result in a new ADR.
- [ ] **M11-02 Store preconditions.** For D-06 (Google Play and F-Droid): check Google Play's current rules for new personal developer accounts and the state of Google's developer verification for apps outside Play (announced for September 2026, opposed by F-Droid), and what it means for F-Droid distribution; report to the maintainer. Re-evaluate D-05 (Apple Developer Program, "not for now") after the iPad tests.
- [ ] **M11-03 Android app.** Shell, storage, share target into inbox, document picker import/export, keyboard and back-button behaviour; encrypted projects hidden in the app switcher (`FLAG_SECURE`) and passkey unlock with biometrics.
- [ ] **M11-04 iOS/iPadOS app** (if D-05 yes). Shell, Files/iCloud Drive integration, share extension, keyboard accessory, Apple Pencil (ink, Scribble check), split view and Stage Manager sizes.
- [ ] **M11-05 PWA polish.** Share target and file handling where supported; iOS install guidance review; storage notices.
- [ ] **M11-06 Store assets.** Screenshots per locale (automated with Playwright), descriptions, privacy labels, trader-status declarations.
- [ ] **M11-07 Testing tracks.** Closed testing on Google Play; F-Droid metadata and build recipe (merge request to fdroiddata); TestFlight only if D-05 changes.
- [ ] **M11-08 Device test pass.** Full scenario list on the Android phone and the iPad; unlocking with the passphrase on a phone with 3 or 4 GB of memory as well, a tester's if need be (ADR-0012, M00-09i); fixes.

## Demo script

1. Share a web article from the phone browser into Scholion; it lands in the inbox with the link.
2. Write and draw on the iPad with the pen; formulate a section in split view in landscape.

## Exit criteria

- Native apps (where decided) pass the device test pass; PWA remains fully functional on all mobile browsers.
