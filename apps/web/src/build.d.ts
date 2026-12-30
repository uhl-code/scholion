/** Whether this build has the pseudo-locales and the pages below /dev/ (vite.config.ts). */
declare const __TEST_AIDS__: boolean;

/** Vite's own: false for `pnpm dev`, whose files no service worker may keep. */
interface ImportMeta {
  readonly env: { readonly PROD: boolean };
}

// A browser test imports the stylesheet for its effect; the bundler takes care of it.
declare module '*.css';

/** A page as text, for the tests of its start. */
declare module '*.html?raw' {
  const text: string;
  export default text;
}
