// How a block is drawn and what assistive technology learns about it (accessibility.md, "Sketch
// editor"): a `ul` with one `li`, because flat-list has no node for a group of siblings; the `li`
// carries level, position and set size, a visually hidden prefix names the block type, and a toggle
// button tells whether the block's children are collapsed. The `ul` says it is a list: WebKit takes
// a single-item list without visible bullets for layout.
import type { Node as PmNode } from '@tiptap/pm/model';
import type { Decoration, EditorView, NodeView } from '@tiptap/pm/view';
import { setCollapsedAt } from './collapse.ts';
import { type BlockType, isBlockType } from './schema.ts';
import { type Place, placeOf } from './structure.ts';
import { setZoom } from './zoom.ts';

/** Words the view shows or announces; the spike's are English, M01 takes them from the catalogs. */
export interface SketchLabels {
  /** Announced before the block's text; none for a plain thought. */
  readonly types: Readonly<Record<BlockType, string>>;
  readonly collapse: string;
  readonly expand: string;
  /** The marker's name: tapping or clicking it zooms into the block. */
  readonly zoomIn: string;
  readonly sketch: string;
  readonly breadcrumb: string;
  /** The keyboard accessory bar (accessory-bar.ts) and its buttons. */
  readonly accessory: string;
  readonly indent: string;
  readonly outdent: string;
  readonly undo: string;
  readonly redo: string;
  readonly moveUp: string;
  readonly moveDown: string;
  readonly hideKeyboard: string;
}

export const ENGLISH_LABELS: SketchLabels = {
  types: {
    thought: '',
    question: 'Question:',
    claim: 'Claim:',
    pro: 'Pro:',
    contra: 'Contra:',
    evidence: 'Evidence:',
    definition: 'Definition:',
    example: 'Example:',
    quote: 'Quote:',
    formula: 'Formula:',
    todo: 'To do:',
    note: 'Note to self:',
  },
  collapse: 'Collapse',
  expand: 'Expand',
  zoomIn: 'Zoom in',
  sketch: 'Sketch',
  breadcrumb: 'Zoom path',
  accessory: 'Editing',
  indent: 'Indent',
  outdent: 'Outdent',
  undo: 'Undo',
  redo: 'Redo',
  moveUp: 'Move up',
  moveDown: 'Move down',
  hideKeyboard: 'Hide keyboard',
};

/** The marker a sighted reader sees, the letters of the project files' markers (vault-format.md). */
const GLYPHS: Readonly<Record<BlockType, string>> = {
  thought: '',
  question: '?',
  claim: '!',
  pro: '+',
  contra: '−',
  evidence: '>',
  definition: '=',
  example: 'e',
  quote: '“',
  formula: '$',
  todo: '☐',
  note: '~',
};

/**
 * A button of the marker. Not a `<button>`: the marker is not selectable (outliner.css), and
 * unselectable content that Chromium counts as text or an object in front of the editor's first text
 * breaks a composition off after its first letter (M00-11b).
 */
function markerButton(document: Document, className: string): HTMLElement {
  const button = document.createElement('span');
  button.setAttribute('role', 'button');
  button.className = className;
  // Out of the tab order and keeps the caret in the editor: for pointers and screen readers' browse
  // mode; keys have their own shortcuts.
  button.tabIndex = -1;
  button.addEventListener('mousedown', (event) => {
    event.preventDefault();
  });
  return button;
}

export class ItemView implements NodeView {
  readonly dom: HTMLUListElement;
  readonly contentDOM: HTMLDivElement;
  readonly #item: HTMLLIElement;
  readonly #toggle: HTMLElement;
  readonly #glyph: HTMLElement;
  readonly #prefix: HTMLSpanElement;
  readonly #labels: SketchLabels;
  #node: PmNode;

  constructor(
    node: PmNode,
    view: EditorView,
    getPos: () => number | undefined,
    decorations: readonly Decoration[],
    labels: SketchLabels,
  ) {
    this.#node = node;
    this.#labels = labels;
    const document = view.dom.ownerDocument;
    this.dom = document.createElement('ul');
    this.dom.className = 'sketch-block';
    this.dom.setAttribute('role', 'list');
    this.#item = document.createElement('li');
    const marker = document.createElement('span');
    marker.className = 'sketch-marker';
    marker.contentEditable = 'false';
    // Keys have Mod+↑/↓.
    this.#toggle = markerButton(document, 'sketch-toggle');
    this.#toggle.addEventListener('click', () => {
      const pos = getPos();
      if (pos === undefined) return;
      setCollapsedAt(view, pos, !this.#node.attrs['collapsed']);
    });
    // The marker zooms into the block (principles-and-layout.md, "Sketch"); keys have Mod+Shift+.
    // The letter is drawn by CSS from `data-glyph` with empty alternative text, so it is neither read
    // nor text of the editor's value.
    this.#glyph = markerButton(document, 'sketch-glyph');
    this.#glyph.ariaLabel = labels.zoomIn;
    this.#glyph.addEventListener('click', () => {
      // No focus: a tap zooms without opening the on-screen keyboard.
      setZoom(String(this.#node.attrs['id']))(view.state, view.dispatch);
    });
    this.#prefix = document.createElement('span');
    this.#prefix.className = 'sketch-prefix visually-hidden';
    marker.append(this.#toggle, this.#glyph, this.#prefix);
    this.contentDOM = document.createElement('div');
    this.contentDOM.className = 'sketch-content';
    this.#item.append(marker, this.contentDOM);
    this.dom.append(this.#item);
    this.#render(placeOf(decorations));
  }

  update(node: PmNode, decorations: readonly Decoration[]): boolean {
    if (node.type !== this.#node.type) return false;
    this.#node = node;
    this.#render(placeOf(decorations));
    return true;
  }

  #render(place: Place | null): void {
    const { attrs } = this.#node;
    const type: BlockType = isBlockType(attrs['type']) ? attrs['type'] : 'thought';
    const collapsed = attrs['collapsed'] === true;
    const item = this.#item;
    item.dataset['blockId'] = String(attrs['id']);
    item.dataset['blockType'] = type;
    if (place !== null) {
      item.ariaLevel = String(place.level);
      item.ariaPosInSet = String(place.position);
      item.ariaSetSize = String(place.siblings);
    }
    const parent = (place?.children ?? 0) > 0;
    // A collapsed block without children (its last child moved away) shows them again.
    item.toggleAttribute('data-collapsed', collapsed && parent);
    this.#toggle.hidden = !parent;
    this.#toggle.ariaExpanded = String(!collapsed);
    this.#toggle.ariaLabel = collapsed ? this.#labels.expand : this.#labels.collapse;
    this.#glyph.dataset['glyph'] = GLYPHS[type];
    // Drawn by CSS as well, but read: as text it would break compositions off like a `<button>`.
    this.#prefix.dataset['prefix'] =
      this.#labels.types[type] === '' ? '' : `${this.#labels.types[type]} `;
  }

  /** The marker's buttons are the view's own; everything else in the block belongs to ProseMirror. */
  stopEvent(event: Event): boolean {
    const { target } = event;
    return (
      target instanceof Node && (this.#toggle.contains(target) || this.#glyph.contains(target))
    );
  }

  ignoreMutation(mutation: MutationRecord | { type: 'selection'; target: Node }): boolean {
    return mutation.type !== 'selection' && !this.contentDOM.contains(mutation.target);
  }
}
