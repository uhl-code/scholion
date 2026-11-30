// happy-dom sends a synchronous XMLHttpRequest from a child process (lib/fetch/SyncFetch.js), where
// the Node guard of the test process cannot see it. happy-dom's fetch interceptor runs before that,
// in the test process, so the guard refuses such a request there (docs/tech/quality.md#no-live-network).
import { isLoopbackHost } from './loopback.ts';
import type { WritableRequestLog } from './request-log.ts';

/** Schemes happy-dom answers from memory or the local disk. */
const LOCAL_SCHEMES = new Set(['data:', 'blob:', 'file:']);

const GUARDED: unique symbol = Symbol.for('@scholion/test-utils/happy-dom-network-guard');

interface SyncRequestContext {
  readonly request: { readonly url: string; readonly method: string };
}

/** The part of happy-dom's IFetchInterceptor this guard uses; other hooks are kept as they are. */
interface Interceptor {
  readonly beforeSyncRequest?: (context: SyncRequestContext) => unknown;
  readonly [GUARDED]?: true;
}

/** `window.happyDOM`, the API happy-dom adds to its windows. */
export interface HappyDomApi {
  readonly settings: { readonly fetch: { interceptor: Interceptor | null } };
}

/**
 * Refuses synchronous requests of this happy-dom window to anything but loopback and local
 * schemes, and notes each in `log`. happy-dom turns the thrown error into the request's `error`
 * event, as it would a failed connection.
 */
export function guardHappyDomSyncRequests(
  happyDOM: HappyDomApi,
  log: Pick<WritableRequestLog, 'add'>,
): void {
  const fetchSettings = happyDOM.settings.fetch;
  const previous = fetchSettings.interceptor;
  if (previous?.[GUARDED] === true) return;
  fetchSettings.interceptor = {
    ...previous,
    [GUARDED]: true,
    beforeSyncRequest: (context) => {
      const { method, url } = context.request;
      if (!isLocalUrl(url)) {
        const request = `happy-dom sync ${method} ${url}`;
        log.add(request);
        throw new Error(
          `Blocked by the network guard of the tests: ${request} is not loopback (docs/tech/quality.md).`,
        );
      }
      return previous?.beforeSyncRequest?.(context);
    },
  };
}

function isLocalUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
    return isLoopbackHost(parsed.hostname);
  }
  // A file URL with a host names a network share.
  return (
    LOCAL_SCHEMES.has(parsed.protocol) &&
    (parsed.hostname === '' || isLoopbackHost(parsed.hostname))
  );
}
