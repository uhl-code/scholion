// What an editor holds, in one line that a pasted result can carry and a task can expect: blocks
// parted by `|`, a footnote as `[footnote]`, a block of the sketch with a `>` per level.
import type { JSONContent } from '@scholion/spike-editor/prose';

export const FOOTNOTE = '[footnote]';

/** Without what a keyboard adds on its own: a space at a block's end, one that does not break. */
export const tidy = (reading: string): string =>
  reading
    .replaceAll('\u00a0', ' ')
    // ProseMirror's and the browsers' placeholders for a caret where no text is.
    .replaceAll(/[\u200b\ufeff]/gu, '')
    .split('|')
    .map((block) => block.trimEnd())
    .join('|');

const inline = (content: readonly JSONContent[] | undefined): string =>
  (content ?? []).map(({ type, text }) => text ?? `[${type ?? ''}]`).join('');

export const readProse = ({ content }: JSONContent): string =>
  (content ?? []).map((paragraph) => inline(paragraph.content)).join('|');

export function readSketch(doc: JSONContent): string {
  const blocks = (items: readonly JSONContent[] | undefined, level: number): string[] =>
    (items ?? []).flatMap((item) => {
      if (item.type !== 'item') return [];
      const [line, ...children] = item.content ?? [];
      return [`${'>'.repeat(level)}${inline(line?.content)}`, ...blocks(children, level + 1)];
    });
  return blocks(doc.content, 0).join('|');
}

/** The same from the page: what the author sees, whatever the editor believes. */
export function readProsePage(editor: Element): string {
  const copy = editor.cloneNode(true) as Element;
  for (const note of copy.querySelectorAll('.prose-footnote')) note.replaceWith(FOOTNOTE);
  return [...copy.querySelectorAll('.prose-paragraph')]
    .map((paragraph) => paragraph.textContent)
    .join('|');
}

export const readSketchPage = (editor: Element): string =>
  [...editor.querySelectorAll('.sketch-line')]
    .map((line) => {
      const level = Number(line.closest('li')?.getAttribute('aria-level') ?? 1);
      return `${'>'.repeat(level - 1)}${line.textContent}`;
    })
    .join('|');

/** The paragraphs of a reading, each as its runs of text and its footnotes (`FOOTNOTE`). */
export const proseParts = (reading: string): string[][] =>
  reading
    .split('|')
    .map((paragraph) => paragraph.split(/(\[footnote\])/u).filter((part) => part !== ''));

export function sketchContent(reading: string): JSONContent {
  const root: JSONContent = { type: 'doc', content: [] };
  const open: JSONContent[] = [root];
  for (const block of reading.split('|')) {
    const text = block.replace(/^>*/u, '');
    const level = block.length - text.length;
    const item: JSONContent = {
      type: 'item',
      attrs: { type: 'thought', collapsed: false },
      content: [{ type: 'line', ...(text === '' ? {} : { content: [{ type: 'text', text }] }) }],
    };
    const parent = open[level];
    if (parent?.content === undefined) throw new Error(`"${reading}" skips a level`);
    parent.content.push(item);
    open.splice(level + 1, open.length, item);
  }
  return root;
}
