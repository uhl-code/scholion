# ADR-0001: Local-first, no backend, no telemetry

- **Status:** Accepted
- **Date:** 2026-11-25
- **Related:** vision, APP-10, APP-11, STO-*, SYN-*

## Context

The app must be free for everyone, work on every device, protect unpublished scholarly work and run without servers operated by the project. Hosting user data would create costs, legal duties and a single point of failure.

## Decision

- All logic and data live on the user's devices. The project operates only static hosting for the app itself.
- No accounts, no telemetry, no analytics, no remote logging.
- External services (metadata lookup, sync providers, optional AI providers) are contacted only after explicit opt-in, directly from the client, and every request is logged locally.
- Sync works through files (any folder sync), optional direct cloud APIs of the user's own accounts, or device-to-device connections.

## Alternatives considered

| Option | Pros | Cons |
|---|---|---|
| Own sync backend | Easy multi-device, real-time collaboration | Costs, GDPR duties, security exposure, contradicts "no server" |
| Backend-as-a-service | Less operations work | Same data-protection issues, vendor lock-in, costs at scale |

## Consequences

- Conflict-free merging becomes essential → CRDT (ADR-0003).
- Browser storage limits (Safari eviction) need explicit handling and user guidance.
- Real-time collaboration is postponed; the architecture keeps it possible.
- Debugging relies on user-initiated diagnostic reports.
