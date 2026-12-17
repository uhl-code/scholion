/** Short commit the lab was built from, or `local`; set by `define` in vite.config.ts. */
declare const __LAB_BUILD__: string;

/** Vite's `?raw` import: the file's text, as tests read the HTML pages. */
declare module '*?raw' {
  const content: string;
  export default content;
}

/** A stylesheet imported for its effect, as Vite bundles it (the outliner's). */
declare module '*.css';

/** Vite's `?url` import, which @scholion/spike-crdt uses for Loro's WebAssembly. */
declare module '*?url' {
  const url: string;
  export default url;
}
