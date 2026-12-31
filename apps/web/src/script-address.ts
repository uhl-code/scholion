// Addresses of the app's own scripts for the browser functions that start one
// (docs/tech/security-privacy-legal.md#headers-and-content-security-policy).

/** The part of Trusted Types used here (not in TypeScript's DOM types). */
interface TrustedTypes {
  createPolicy: (
    name: string,
    rules: { readonly createScriptURL: (url: string) => string },
  ) => { readonly createScriptURL: (url: string) => unknown };
}

/**
 * Where a browser knows Trusted Types, a worker starts from an address of a named policy; this one
 * passes `address` and no other. Call it once for each name: a browser may refuse a second policy.
 */
export function scriptAddress(name: string, address: string): string {
  const { trustedTypes } = globalThis as { trustedTypes?: TrustedTypes };
  const policy = trustedTypes?.createPolicy(name, {
    createScriptURL: (url) => {
      if (url !== address) throw new TypeError(`${name} is no name for ${url}`);
      return url;
    },
  });
  return (policy?.createScriptURL(address) ?? address) as string;
}
