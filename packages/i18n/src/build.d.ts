/** Vite's `?raw` import: the file's text, as the segmentation corpus is read in every engine. */
declare module '*?raw' {
  const content: string;
  export default content;
}
