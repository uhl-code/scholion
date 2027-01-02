// Domain core: document model, operations, sentence ledger, checks, discipline packs and change
// sets. Pure TypeScript — no DOM, no I/O, no global clock or randomness (docs/tech/architecture.md).
// Whatever needs Loro is in `@scholion/core/document`.
export { APP_NAME } from './app-name.ts';
export type { Environment } from './environment.ts';
export { createId, type Id, type IdPrefix, isId } from './id.ts';
export type { Result } from './result.ts';
