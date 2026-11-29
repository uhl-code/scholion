/**
 * The lines below the first heading that starts with `heading`, up to the next heading of any
 * level. Throws when the heading is missing, because the specs and the checks must not drift apart.
 */
export function sectionLines(markdown: string, heading: string, file: string): string[] {
  const lines = markdown.split('\n');
  const start = lines.findIndex((line) => line.startsWith(heading));
  if (start === -1) throw new Error(`${file} has no heading "${heading}"`);
  const end = lines.findIndex((line, index) => index > start && line.startsWith('#'));
  return lines.slice(start + 1, end === -1 ? undefined : end);
}

/**
 * The rows of a Markdown table, which may be indented into a list item: one array of trimmed cells
 * per line, header and separator dropped.
 */
export function tableRows(lines: readonly string[]): string[][] {
  return lines
    .map((line) => line.trim())
    .filter((line) => line.startsWith('|'))
    .map((line) =>
      line
        .slice(1, line.endsWith('|') ? -1 : undefined)
        .split('|')
        .map((cell) => cell.trim()),
    )
    .slice(2);
}
