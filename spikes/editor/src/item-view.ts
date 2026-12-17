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

/** Words the view shows or announces; the spike's are English, M01 takes them from the catalogs. */
export interface SketchLabels {
  /** Announced before the block's text; none for a plain thought. */
  readonly types: Readonly<Record<BlockType, string>>;
  readonly collapse: string;
  readonly expand: string;
  readonly sketch: string;
  readonly breadcrumb: string;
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
  sketch: 'Sketch',
  breadcrumb: 'Zoom path',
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

export class ItemView implements NodeView {
  readonly dom: HTMLUListElement;
  readonly contentDOM: HTMLDivElement;
  readonly #item: HTMLLIElement;
  readonly #toggle: HTMLButtonElement;
  readonly #glyph: HTMLSpanElement;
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
    this.#toggle = document.createElement('button');
    this.#toggle.type = 'button';
    this.#toggle.className = 'sketch-toggle';
    // Out of the tab order and keeps the caret in the editor: the toggle is for pointers and screen
    // readers' browse mode, keys have Mod+↑/↓.
    this.#toggle.tabIndex = -1;
    this.#toggle.addEventListener('mousedown', (event) => {
      event.preventDefault();
    });
    this.#toggle.addEventListener('click', () => {
      const pos = getPos();
      if (pos === undefined) return;
      setCollapsedAt(view, pos, !this.#node.attrs['collapsed']);
    });
    this.#glyph = document.createElement('span');
    // The letter is drawn by CSS from `data-glyph`, so it is no text of the editor's value either.
    this.#glyph.className = 'sketch-glyph';
    this.#glyph.ariaHidden = 'true';
    this.#prefix = document.createElement('span');
    this.#prefix.className = 'visually-hidden';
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
    this.#prefix.textContent =
      this.#labels.types[type] === '' ? '' : `${this.#labels.types[type]} `;
  }

  /** Marker clicks are the view's own; everything else in the block belongs to ProseMirror. */
  stopEvent(event: Event): boolean {
    return event.target instanceof Node && this.#toggle.contains(event.target);
  }

  ignoreMutation(mutation: MutationRecord | { type: 'selection'; target: Node }): boolean {
    return mutation.type !== 'selection' && !this.contentDOM.contains(mutation.target);
  }
}
