// The frame every spike page shares: a name for the device, Run, a status line, the results as a
// table and as JSON, and Copy results. Built with DOM calls only, never from HTML strings.
import { type ClipboardLike, copyText } from './copy.ts';
import type { DeviceInfo } from './device.ts';
import { labReport, reportJson } from './report.ts';

export interface ResultTable {
  readonly caption: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export interface LabPageOptions<Results> {
  /** Where the frame goes, after the page's own heading and description. */
  readonly container: HTMLElement;
  readonly spike: string;
  readonly build: string;
  /** The measurement; `progress` puts a short note into the status line. */
  readonly run: (progress: (note: string) => void) => Promise<Results>;
  readonly table: (results: Results) => ResultTable;
  readonly device: () => Promise<DeviceInfo>;
  readonly clock: () => Date;
  /** Remembers the device name between visits; absent or failing storage only forgets it. */
  readonly storage: StorageLike | undefined;
  readonly clipboard: ClipboardLike | undefined;
  /** Starts the run at once: for a page the lab reloaded to measure in a fresh one. */
  readonly autoRun?: boolean;
}

const LABEL_KEY = 'scholion-lab:device-label';

const MESSAGES = {
  done: 'Done. Copy the results and paste them into the session.',
  failed: (error: string) =>
    `The run failed (${error}). Copy the results anyway: they say what went wrong.`,
  copied: 'Copied. Paste the results into the session.',
  selected:
    "This browser does not let the page copy. The results are selected: copy them with the browser's own menu.",
};

function storedLabel(storage: StorageLike | undefined): string {
  try {
    return storage?.getItem(LABEL_KEY) ?? '';
  } catch {
    return '';
  }
}

function storeLabel(storage: StorageLike | undefined, label: string): void {
  try {
    storage?.setItem(LABEL_KEY, label);
  } catch {
    // Private browsing may refuse storage; the name is then asked for again next time.
  }
}

export function mountLabPage<Results>(options: LabPageOptions<Results>): void {
  const doc = options.container.ownerDocument;
  const element = <Tag extends keyof HTMLElementTagNameMap>(
    tag: Tag,
    text?: string,
  ): HTMLElementTagNameMap[Tag] => {
    const node = doc.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const paragraph = (...children: Node[]): HTMLParagraphElement => {
    const node = element('p');
    node.append(...children);
    return node;
  };

  const labelInput = element('input');
  labelInput.id = 'lab-label';
  labelInput.autocomplete = 'off';
  const labelHint = element('span', ' for example S21 FE, not a personal name');
  labelHint.id = 'lab-label-hint';
  labelInput.setAttribute('aria-describedby', labelHint.id);
  labelInput.value = storedLabel(options.storage);
  labelInput.addEventListener('change', () => {
    storeLabel(options.storage, labelInput.value.trim());
  });
  const labelText = element('label', 'Device name ');
  labelText.htmlFor = labelInput.id;

  const runButton = element('button', 'Run');
  runButton.type = 'button';

  const status = element('p');
  status.id = 'lab-status';
  status.setAttribute('role', 'status');

  const table = element('table');
  const copyButton = element('button', 'Copy results');
  copyButton.type = 'button';
  const json = element('textarea');
  json.id = 'lab-json';
  json.readOnly = true;
  json.rows = 12;
  json.spellcheck = false;
  const jsonLabel = element('label', 'Results as JSON');
  jsonLabel.htmlFor = json.id;
  // Next to the button: on a phone the page's status line is out of sight by then.
  const copyStatus = element('p');
  copyStatus.id = 'lab-copy-status';
  copyStatus.setAttribute('role', 'status');

  const results = element('section');
  results.hidden = true;
  results.setAttribute('aria-labelledby', 'lab-results-heading');
  const heading = element('h2', 'Results');
  heading.id = 'lab-results-heading';
  heading.tabIndex = -1;
  // Scrolls sideways on a narrow phone instead of widening the page, with the arrow keys too.
  const tableFrame = element('div');
  tableFrame.className = 'lab-table';
  tableFrame.tabIndex = 0;
  tableFrame.setAttribute('role', 'group');
  tableFrame.setAttribute('aria-labelledby', heading.id);
  tableFrame.append(table);
  results.append(
    heading,
    tableFrame,
    paragraph(copyButton),
    copyStatus,
    paragraph(jsonLabel),
    json,
  );

  options.container.append(
    paragraph(labelText, labelInput, labelHint),
    paragraph(runButton),
    status,
    results,
  );

  function showTable(content: ResultTable | null): void {
    table.replaceChildren();
    table.hidden = content === null;
    if (content === null) return;
    const row = (cells: readonly string[], tag: 'th' | 'td'): HTMLTableRowElement => {
      const tr = element('tr');
      tr.append(
        ...cells.map((cell, index) => {
          const node = element(index === 0 ? 'th' : tag, cell);
          if (node instanceof HTMLTableCellElement && node.tagName === 'TH')
            node.scope = tag === 'th' ? 'col' : 'row';
          return node;
        }),
      );
      return tr;
    };
    const head = element('thead');
    head.append(row(content.head, 'th'));
    const body = element('tbody');
    body.append(...content.rows.map((cells) => row(cells, 'td')));
    table.append(element('caption', content.caption), head, body);
  }

  async function run(): Promise<void> {
    runButton.disabled = true;
    results.hidden = true;
    copyStatus.textContent = '';
    const label = labelInput.value.trim();
    storeLabel(options.storage, label);
    status.textContent = 'Running…';
    try {
      const device = await options.device();
      let outcome: { results: Results } | { error: unknown };
      try {
        outcome = {
          results: await options.run((note) => {
            status.textContent = note;
          }),
        };
      } catch (error) {
        outcome = { error };
      }
      const report = labReport({
        spike: options.spike,
        build: options.build,
        label,
        measuredAt: options.clock(),
        device,
        outcome,
      });
      json.value = reportJson(report);
      showTable('results' in outcome ? options.table(outcome.results) : null);
      results.hidden = false;
      status.textContent = report.error === null ? MESSAGES.done : MESSAGES.failed(report.error);
      // Run lost the focus when it was disabled: go on where the results are.
      if (doc.activeElement === doc.body) heading.focus({ preventScroll: true });
    } catch (error) {
      // Describing the device failed, so there is no report to copy.
      status.textContent = MESSAGES.failed(String(error));
    } finally {
      runButton.disabled = false;
    }
  }

  runButton.addEventListener('click', () => {
    void run();
  });
  if (options.autoRun === true) void run();
  copyButton.addEventListener('click', () => {
    void copyText(json.value, json, options.clipboard).then((outcome) => {
      copyStatus.textContent = MESSAGES[outcome];
      copyStatus.scrollIntoView({ block: 'nearest' });
    });
  });
}
