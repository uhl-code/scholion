// The prose editor of M00-11a, apart from the outliner, so that each lab page loads only its own.
export {
  createProseEditor,
  type ProseEditor,
  type ProseEditorOptions,
  type ProseSource,
  SKIP_OFF_SCREEN,
} from './editor.ts';
export { type CitationRef, proseSchema } from './schema.ts';
export type { JSONContent } from '@tiptap/core';
export type { Attributes } from '../section/lines.ts';
export {
  ATOM,
  ATOM_CHARACTER,
  configureText,
  markNames,
  type NameMark,
  PARAGRAPH,
  PARAGRAPH_CHARACTER,
} from '../section/text.ts';
