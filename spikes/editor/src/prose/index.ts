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
export {
  ATOM,
  ATOM_CHARACTER,
  type Attributes,
  configureText,
  markNames,
  type NameMark,
  PARAGRAPH,
  PARAGRAPH_CHARACTER,
} from '../section/text.ts';
