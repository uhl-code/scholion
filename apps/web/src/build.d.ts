/** Whether this build offers the pseudo-locales (vite.config.ts). */
declare const __PSEUDO_LOCALES__: boolean;

/** A page as text, for the tests of its start. */
declare module '*.html?raw' {
  const text: string;
  export default text;
}
