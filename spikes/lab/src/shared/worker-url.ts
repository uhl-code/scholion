// Starting a worker under the lab's Trusted Types policy (public/_headers).

/** The part of Trusted Types used here (not in TypeScript's DOM types). */
interface TrustedTypes {
  createPolicy: (
    name: string,
    rules: { readonly createScriptURL: (url: string) => string },
  ) => { readonly createScriptURL: (url: string) => unknown };
}

/** The one policy name the lab's headers allow. */
const POLICY = 'lab-worker';
const { trustedTypes } = globalThis as { trustedTypes?: TrustedTypes };

/**
 * Where a browser enforces Trusted Types, `new Worker` takes only a URL from a named policy; this
 * one passes `workerUrl` and no other. Elsewhere the plain URL is right. Call it once, when a page
 * or a worker loads: so no later script can take the name with a rule of its own, and a second
 * call fails, because a page and each of its workers may create the policy only once.
 */
export const trustedWorkerUrl = (workerUrl: string): string =>
  (trustedTypes
    ?.createPolicy(POLICY, {
      createScriptURL: (url) => {
        if (url !== workerUrl) throw new TypeError(`${POLICY} refuses ${url}`);
        return url;
      },
    })
    .createScriptURL(workerUrl) ?? workerUrl) as string;
