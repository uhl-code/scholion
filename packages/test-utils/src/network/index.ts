// The network guards of the tests (docs/tech/quality.md#no-live-network).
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
