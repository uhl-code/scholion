// How large a table may be that the editor works with (M00-11m). prosemirror-tables keeps a map of
// every place in its grid and repairs what does not fit; both cost far more than the few bytes in
// which a file can ask for it.

/** What one cell may span. */
export const MAX_SPAN = 100;
/** The places in the grid of a table. The editor keeps a map of them all, with every key anew. */
const MAX_PLACES = 20_000;
/** The cells that filling the gaps and parting what lies on each other would put into a table. */
const MAX_MISSING = 1000;
/** Rows times cells: once one cell reaches down, all rows above are looked through for each row. */
const MAX_LOOKS = 2_000_000;

/** What a cell spans, whatever a file says. */
export const spanOf = (value: unknown): number =>
  Number.isInteger(value) ? Math.min(Math.max(value as number, 1), MAX_SPAN) : 1;

export type Span = readonly [colspan: number, rowspan: number];

/** The places in the widest row; a cell is wide in every row it reaches into. */
function widthOf(table: readonly (readonly Span[])[]): number {
  const steps = new Array<number>(table.length + 1).fill(0);
  for (const [index, row] of table.entries())
    for (const [colspan, rowspan] of row) {
      const end = Math.min(index + rowspan, table.length);
      steps[index] = (steps[index] ?? 0) + colspan;
      steps[end] = (steps[end] ?? 0) - colspan;
    }
  let [width, widest] = [0, 0];
  for (const step of steps) {
    width += step;
    widest = Math.max(widest, width);
  }
  return widest;
}

/** How many cells `fixTables` of prosemirror-tables would put in: it lays them out like this. */
function missingIn(table: readonly (readonly Span[])[], width: number): number {
  const isTaken = new Uint8Array(table.length * width);
  let [missing, place] = [0, 0];
  for (const [index, row] of table.entries()) {
    for (const [colspan, rowspan] of row) {
      while (isTaken[place] === 1) place += 1;
      for (let down = 0; down < Math.min(rowspan, table.length - index); down += 1)
        for (let across = 0; across < colspan; across += 1) {
          const at = place + down * width + across;
          // Two cells want the place, or it is beyond the last row.
          if (isTaken[at] !== 0) missing += rowspan * (colspan - across);
          isTaken[at] = 1;
        }
      place += colspan;
    }
    for (; place < (index + 1) * width; place += 1) if (isTaken[place] === 0) missing += 1;
  }
  return missing;
}

/** Whether the editor can work with a table of these rows of cells. */
export function isHandy(table: readonly (readonly Span[])[]): boolean {
  const cells = table.flat();
  if (cells.some((spans) => Math.max(...spans) > MAX_SPAN)) return false;
  const isDown = cells.some(([, rowspan]) => rowspan > 1);
  if (isDown && table.length * cells.length > MAX_LOOKS) return false;
  const width = widthOf(table);
  return width * table.length <= MAX_PLACES && missingIn(table, width) <= MAX_MISSING;
}
