/** Whether this build offers the pseudo-locales (vite.config.ts). */
declare const __PSEUDO_LOCALES__: boolean;

// A browser test imports the stylesheet for its effect; the bundler takes care of it.
declare module '*.css';

/** A page as text, for the tests of its start. */
declare module '*.html?raw' {
  const text: string;
  export default text;
}
