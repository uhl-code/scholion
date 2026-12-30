// The page's side of the service worker: it asks the browser to keep the app for offline use, and
// says when a newer version has arrived. The page never reloads by itself (PLT-05,
// docs/tech/platforms-release.md#web-app-pwa).
import { TAKE_OVER } from './service-worker/contract.ts';

const SERVICE_WORKER = '/sw.js';

/** The part of Trusted Types used here (not in TypeScript's DOM types). */
interface TrustedTypes {
  createPolicy: (
    name: string,
    rules: { readonly createScriptURL: (url: string) => string },
  ) => { readonly createScriptURL: (url: string) => unknown };
}

/**
 * Where a browser knows Trusted Types, a service worker is registered with an address from a named
 * policy (docs/tech/security-privacy-legal.md); this one passes the address of ours and no other.
 */
function serviceWorkerAddress(): string {
  const { trustedTypes } = globalThis as { trustedTypes?: TrustedTypes };
  const policy = trustedTypes?.createPolicy('service-worker', {
    createScriptURL: (url) => {
      if (url !== SERVICE_WORKER) throw new TypeError(`no service worker of the app: ${url}`);
      return url;
    },
  });
  return (policy?.createScriptURL(SERVICE_WORKER) ?? SERVICE_WORKER) as string;
}

/** Whether a newer version is there, for `useSyncExternalStore`, and the step to it. */
export interface Updates {
  readonly isReady: () => boolean;
  readonly subscribe: (onChange: () => void) => () => void;
  /** Reloads the page with the newer version. Only ever called for the user. */
  readonly reload: () => void;
}

/** How long the newer version may take to come into use before the page reloads regardless. */
const PATIENCE = 3000;

/** The files for offline use come after everything the first look at the page needs. */
const pageLoaded = (): Promise<unknown> =>
  document.readyState === 'complete'
    ? Promise.resolve()
    : new Promise((resolve) => {
        addEventListener('load', resolve, { once: true });
      });

/** Registers the service worker and follows its versions. */
export function watchUpdates(
  container: ServiceWorkerContainer,
  reloadPage: () => void = () => {
    location.reload();
  },
): Updates {
  const listeners = new Set<() => void>();
  let registration: ServiceWorkerRegistration | undefined;
  let ready = false;
  let asked = false;
  let isControlled = container.controller !== null;

  const setReady = (): void => {
    if (ready) return;
    ready = true;
    for (const listener of listeners) listener();
  };
  /** On a first visit there is no earlier version, and so nothing newer. */
  const look = (): void => {
    if (registration?.waiting && container.controller !== null) setReady();
  };

  container.addEventListener('controllerchange', () => {
    if (asked) reloadPage();
    // The user has let the newer version in from another window; this one goes on as it is.
    else if (isControlled) setReady();
    isControlled = true;
  });

  const register = async (): Promise<ServiceWorkerRegistration> => {
    await pageLoaded();
    return container.register(serviceWorkerAddress());
  };
  register().then(
    (registered) => {
      registration = registered;
      registered.addEventListener('updatefound', () => {
        registered.installing?.addEventListener('statechange', look);
      });
      // Found before this page listened, or on an earlier visit.
      registered.installing?.addEventListener('statechange', look);
      look();
    },
    () => {
      // The browser keeps nothing for this site, as in some private windows, or the network is gone:
      // the app works as before, but needs the network at its next start.
    },
  );

  return {
    isReady: () => ready,
    subscribe: (onChange) => {
      listeners.add(onChange);
      return () => {
        listeners.delete(onChange);
      };
    },
    reload: () => {
      const waiting = registration?.waiting;
      // Another window has let it in already.
      if (!waiting) {
        reloadPage();
        return;
      }
      asked = true;
      waiting.postMessage(TAKE_OVER);
      setTimeout(reloadPage, PATIENCE);
    },
  };
}
