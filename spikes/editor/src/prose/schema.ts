// The part of the prose schema of editor.md that the typing spike needs (M00-11a): paragraphs with
// IDs, the marks bold and italic, and the inline nodes a caret passes most often – citation,
// footnote and inline math – as atoms. Not here: lists, quotes, display math, figures, tables,
// theorems, cross-references and the other marks. Citations are drawn from what the lab wrote into
// them instead of by citeproc, and formulas show their TeX source instead of KaTeX's output.
import { getSchema, Mark, Node } from '@tiptap/core';
import type { Schema } from '@tiptap/pm/model';
import { isIdOf } from '../ids.ts';

/** One source in a citation (data-model.md, `CitationRef`), as far as the spike draws it. */
export interface CitationRef {
  readonly sourceId: string;
  readonly locator?: string;
  readonly prefix?: string;
}

const text = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

/** The references of a citation node; whatever is not one is left out. */
export function citationRefs(value: unknown): CitationRef[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null) return [];
    const { sourceId, locator, prefix } = entry as Partial<Record<string, unknown>>;
    if (typeof sourceId !== 'string') return [];
    const at = text(locator);
    const before = text(prefix);
    return [
      {
        sourceId,
        ...(at === undefined ? {} : { locator: at }),
        ...(before === undefined ? {} : { prefix: before }),
      },
    ];
  });
}

const citationText = (refs: readonly CitationRef[]): string =>
  `(${refs
    .map(({ sourceId, locator, prefix }) =>
      [prefix, sourceId, locator].filter((part) => part !== undefined && part !== '').join(' '),
    )
    .join('; ')})`;

const ProseDocument = Node.create({ name: 'doc', topNode: true, content: 'paragraph+' });

const Text = Node.create({ name: 'text', group: 'inline' });

const Paragraph = Node.create({
  name: 'paragraph',
  content: 'inline*',
  // Foreign HTML sets no ID: only the editor's own data attribute does, checked.
  addAttributes: () => ({
    id: {
      default: '',
      parseHTML: (element) => {
        const id = element.getAttribute('data-block-id');
        return isIdOf('par', id) ? id : '';
      },
      renderHTML: ({ id }) => ({ 'data-block-id': String(id) }),
    },
  }),
  parseHTML: () => [{ tag: 'p' }],
  renderHTML: ({ HTMLAttributes }) => ['p', { ...HTMLAttributes, class: 'prose-paragraph' }, 0],
});

const Citation = Node.create({
  name: 'citation',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({
    refs: { default: [], rendered: false, parseHTML: () => [] },
    mode: { default: 'normal', rendered: false, parseHTML: () => 'normal' },
  }),
  renderHTML: ({ node }) => [
    'span',
    { class: 'prose-citation' },
    citationText(citationRefs(node.attrs['refs'])),
  ],
});

/**
 * A footnote holds its text (editor.md: `inline*`; the spike leaves out footnotes in footnotes) and
 * is an atom for the caret; ProseNoteView draws only its number, as ProseMirror's own footnote
 * example does. Its popover editor is M02's.
 */
const Footnote = Node.create({
  name: 'footnote',
  group: 'inline',
  inline: true,
  atom: true,
  content: 'text*',
  addAttributes: () => ({
    id: { default: '', rendered: false, parseHTML: () => '' },
  }),
  parseHTML: () => [{ tag: 'span[data-footnote]' }],
  renderHTML: () => ['span', { 'data-footnote': '' }, 0],
  addNodeView:
    () =>
    ({ node }) => {
      const dom = document.createElement('sup');
      dom.className = 'prose-footnote';
      dom.contentEditable = 'false';
      return { dom, update: (next) => next.type === node.type };
    },
});

const MathInline = Node.create({
  name: 'mathInline',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({
    tex: { default: '', rendered: false, parseHTML: () => '' },
  }),
  renderHTML: ({ node }) => ['span', { class: 'prose-math' }, String(node.attrs['tex'])],
});

const Bold = Mark.create({
  name: 'bold',
  parseHTML: () => [{ tag: 'strong' }, { tag: 'b' }],
  renderHTML: () => ['strong', 0],
});

const Italic = Mark.create({
  name: 'italic',
  parseHTML: () => [{ tag: 'em' }, { tag: 'i' }],
  renderHTML: () => ['em', 0],
});

export const proseExtensions = [
  ProseDocument,
  Paragraph,
  Text,
  Citation,
  Footnote,
  MathInline,
  Bold,
  Italic,
];

/** The schema without an editor. */
export const proseSchema = (): Schema => getSchema(proseExtensions);
