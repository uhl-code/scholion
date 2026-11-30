import { sectionLines, tableRows } from '../markdown.ts';
import type { PackageRow } from './rules.ts';

function dirOf(name: string): string {
  return name.includes('/') || name === 'scripts' || name === 'e2e' ? name : `packages/${name}`;
}

/**
 * Reads the dependency table of docs/tech/architecture.md into the shape of `DEPENDENCY_TABLE`.
 * Backticked names in the second column are packages when the table has a row for them and npm
 * packages otherwise; "(types…)" after a name, "all packages", "any workspace package",
 * "nothing else" and "never React" carry the rest. Anything else in a row is description.
 */
export function parseDependencyTable(markdown: string): PackageRow[] {
  const rows = tableRows(sectionLines(markdown, '### Dependency rules', 'architecture.md'));

  const names = rows.map(([first]) => /^`([^`]+)`$/.exec(first ?? '')?.[1]);
  const libraries = new Set(names.filter((name) => name !== undefined && !name.includes('/')));

  return rows.map((cells, index) => {
    const name = names[index];
    const text = cells[1];
    if (cells.length !== 2 || name === undefined || text === undefined) {
      throw new Error(
        `architecture.md: unexpected dependency table row "| ${cells.join(' | ')} |"`,
      );
    }
    const mentioned = [...text.matchAll(/`([^`]+)`(\s*\(types)?/g)];
    const packages = mentioned.filter(([, token]) => token !== undefined && libraries.has(token));
    const externals = mentioned
      .map(([, token]) => token ?? '')
      .filter((token) => !libraries.has(token) && token !== 'scripts');
    const typesOnly = packages.filter(([, , types]) => types !== undefined).map(([, t]) => t ?? '');

    return {
      dir: dirOf(name),
      mayImport: /all packages|any workspace package/.test(text)
        ? 'all'
        : packages.map(([, token]) => token ?? ''),
      ...(typesOnly.length > 0 ? { typesOnly } : {}),
      ...(text.includes('nothing else') ? { onlyExternals: externals } : {}),
      ...(text.includes('never React') ? { neverReact: true } : {}),
    };
  });
}
