/** Vite's `?raw` import: the file's text, as the segmentation corpus is read in every engine. */
declare module '*?raw' {
  const content: string;
  export default content;
}

/** A catalog of messages, compiled by Lingui's Vite plugin. */
declare module '*.po' {
  import type { Messages } from '@lingui/core';
  export const messages: Messages;
}
