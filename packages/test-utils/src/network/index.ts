// The network guards of the tests (docs/tech/quality.md#no-live-network).
export { type AfterRunPlugin, failRunOnLateRequests, type LateRequests } from './after-run.ts';
export type { NetworkGuardCommands } from './browser-commands.ts';
export {
  type BrowserNetworkGuard,
  type GuardCommandContext,
  type GuardCommands,
  startBrowserNetworkGuard,
} from './browser-guard.ts';
export { isLoopbackHost } from './loopback.ts';
export { guardHappyDomSyncRequests, type HappyDomApi } from './happy-dom-guard.ts';
export { guardNodeNetwork, NETWORK_GUARD_CODE } from './node-guard.ts';
export {
  createRequestLog,
  networkReport,
  type RequestLog,
  type WritableRequestLog,
} from './request-log.ts';
export { LOOPBACK_BYPASS, type NetworkTrap, startNetworkTrap } from './trap.ts';
