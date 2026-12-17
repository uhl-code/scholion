/** Vite's `?url` import: the address of a file the build emits, e.g. Loro's WebAssembly. */
declare module '*?url' {
  const url: string;
  export default url;
}

/** A stylesheet imported for its effect, as Vite bundles it. */
declare module '*.css';
