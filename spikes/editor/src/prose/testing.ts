// What the browser tests of the prose editor share: a section bound to Loro, mounted and read.
import { insertNode, insertTextRun, rootNode } from '@scholion/spike-crdt';
import { TextSelection } from '@tiptap/pm/state';
import { LoroDoc } from 'loro-crdt/web';
import { userEvent } from 'vitest/browser';
import { createProseEditor, type ProseEditor, type ProseEditorOptions } from './editor.ts';

export const SECTION = 'prose:sec-0000000a';
const mounted = new Set<ProseEditor>();

export function closeEditors(): void {
  for (const prose of mounted) prose.destroy();
  mounted.clear();
  document.body.replaceChildren();
}

export async function mount(
  doc: LoroDoc,
  options: Partial<ProseEditorOptions> = {},
): Promise<ProseEditor> {
  const element = document.createElement('div');
  document.body.append(element);
  const prose = createProseEditor({
    element,
    source: { doc, containerId: doc.getMap(SECTION).id },
    random: (bytes) => crypto.getRandomValues(bytes),
    label: 'Text',
    lang: 'en',
    ...options,
  });
  const closing: ProseEditor = {
    ...prose,
    destroy: () => {
      mounted.delete(closing);
      prose.destroy();
    },
  };
  mounted.add(closing);
  await prose.ready;
  return closing;
}

export const copyOf = (doc: LoroDoc, peer: bigint): LoroDoc => {
  const copy = new LoroDoc();
  copy.setPeerId(peer);
  copy.import(doc.export({ mode: 'update' }));
  return copy;
};

/** The document as one line: atoms as `[name]`, paragraphs parted by `|`. */
export function shown({ editor }: ProseEditor): string {
  const paragraphs: string[] = [];
  editor.state.doc.forEach((paragraph) => {
    let line = '';
    paragraph.forEach((child) => {
      line += child.isText ? (child.text ?? '') : `[${child.type.name}]`;
    });
    paragraphs.push(line);
  });
  return paragraphs.join('|');
}

/** Puts the caret behind the first occurrence of `text`, which one run of text holds. */
export function caretAfter({ editor }: ProseEditor, text: string): void {
  let caret = -1;
  editor.state.doc.descendants((node, pos) => {
    const index = node.text?.indexOf(text) ?? -1;
    if (caret < 0 && index >= 0) caret = pos + index + text.length;
    return node.type.name !== 'footnote';
  });
  if (caret < 0) throw new Error(`no "${text}"`);
  caretAt({ editor }, caret);
}

export function caretAt({ editor }: Pick<ProseEditor, 'editor'>, position: number): void {
  editor.view.focus();
  editor.view.dispatch(
    editor.state.tr.setSelection(TextSelection.create(editor.state.doc, position)),
  );
}

/** The run of text in front of the caret, up to the atom or paragraph start before it. */
export function beforeCaret({ editor }: ProseEditor): string {
  const { nodeBefore } = editor.state.selection.$from;
  return nodeBefore?.text ?? '';
}

/** A section of paragraphs with plain text, written by a third device. */
export function section(...paragraphs: string[]): LoroDoc {
  const origin = new LoroDoc();
  origin.setPeerId(9n);
  const root = rootNode(origin, SECTION);
  paragraphs.forEach((text, index) => {
    const id = `par-0000000${String(index + 1)}`;
    insertTextRun(insertNode(root.children, index, 'paragraph', { id }).children, 0).insert(
      0,
      text,
    );
  });
  origin.commit();
  return copyOf(origin, 1n);
}

export function sync(a: LoroDoc, b: LoroDoc): void {
  b.import(a.export({ mode: 'update', from: b.oplogVersion() }));
  a.import(b.export({ mode: 'update', from: a.oplogVersion() }));
}

export const wait = (ms = 0): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Mod+Z; loro-prosemirror restores the selection in a task of its own. */
export async function undo({ editor }: ProseEditor): Promise<void> {
  editor.view.focus();
  await userEvent.keyboard('{Control>}z{/Control}');
  await wait(1);
}
