/** Vite's `?raw` import: the file's text, as the test vectors are read in every engine. */
declare module '*?raw' {
  const content: string;
  export default content;
}
