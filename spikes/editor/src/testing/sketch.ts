// Sketch documents for tests: a block as `{ text, type?, collapsed?, children? }`, its ID made from
// its text, and an EditorState with the outliner's plugins and the caret where a test wants it.
import type { Node as PmNode, Schema } from '@tiptap/pm/model';
import { type Command, EditorState, type Plugin, TextSelection } from '@tiptap/pm/state';
import { collapsePlugin } from '../collapse.ts';
import { blockIds, type RandomBytes } from '../ids.ts';
import { sketchSchema } from '../schema.ts';
import { structurePlugin } from '../structure.ts';
import { findBlock, zoomPlugin } from '../zoom.ts';

export interface BlockSpec {
  readonly text: string;
  readonly type?: string;
  readonly collapsed?: boolean;
  readonly children?: readonly BlockSpec[];
}

export const schema: Schema = sketchSchema();

/** `blk-` and the text's letters, padded: readable in failures and valid as an ID. */
export function idOf(text: string): string {
  const letters = text.toLowerCase().replace(/[^0-9a-hjkmnp-tv-z]/g, '');
  return `blk-${letters.padEnd(8, '0').slice(0, 8)}`;
}

function block(spec: BlockSpec): PmNode {
  const line = schema.nodes['line']?.create(null, spec.text === '' ? [] : schema.text(spec.text));
  const item = schema.nodes['item'];
  if (line === undefined || item === undefined) throw new Error('sketch schema without its nodes');
  return item.create(
    { id: idOf(spec.text), type: spec.type ?? 'thought', collapsed: spec.collapsed ?? false },
    [line, ...(spec.children ?? []).map(block)],
  );
}

export function sketch(...blocks: readonly BlockSpec[]): PmNode {
  const doc = schema.nodes['doc'];
  if (doc === undefined) throw new Error('sketch schema without its nodes');
  return doc.create(null, blocks.map(block));
}

/** Counts up from 0: IDs that differ from each other and from every `idOf`. */
export function countingRandom(): RandomBytes {
  let next = 0;
  return (bytes) => {
    bytes.fill(0);
    bytes[7] = next;
    bytes[6] = 31;
    next += 1;
    return bytes;
  };
}

export const plugins = (): Plugin[] => [
  blockIds(countingRandom()),
  structurePlugin(),
  zoomPlugin(),
  collapsePlugin(),
];

/** A state with the caret at the end of the block whose text is `at`. */
export function stateAt(doc: PmNode, at: string, offset?: number): EditorState {
  const found = findBlock(doc, idOf(at));
  if (found === null) throw new Error(`no block "${at}"`);
  const lineStart = found.pos + 2;
  const caret = lineStart + (offset ?? at.length);
  return EditorState.create({
    doc,
    plugins: plugins(),
    selection: TextSelection.create(doc, caret),
  });
}

/** Runs a command; the state after it, or null when it did not apply. */
export function run(state: EditorState, command: Command): EditorState | null {
  // A command may apply without dispatching; then the state stays as it was.
  let next = state;
  const applied = command(state, (tr) => {
    next = state.apply(tr);
  });
  return applied ? next : null;
}

/** The outline as nested texts, for readable assertions. */
export function outline(doc: PmNode): unknown[] {
  const of = (parent: PmNode): unknown[] => {
    const result: unknown[] = [];
    parent.forEach((child) => {
      if (child.type.name !== 'item') return;
      const text = child.firstChild?.textContent ?? '';
      const children = of(child);
      result.push(children.length === 0 ? text : { [text]: children });
    });
    return result;
  };
  return of(doc);
}

/** Text of the block the caret is in. */
export function caretBlock(state: EditorState): string {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (node.type.name === 'item') return node.firstChild?.textContent ?? '';
  }
  return '';
}
