import { sectionLines, tableRows } from '../markdown.ts';
import type { LicenceTerm } from './spdx.ts';

/**
 * Where a dependency is used: `app` when the production code of any workspace package can reach
 * it (it may end up in a bundle or in the MCP server), `tools` when only development tools can.
 */
export type DependencyScope = 'app' | 'tools';

export interface LicenceRule {
  /** SPDX identifier, spelled as in the SPDX licence list. */
  readonly id: string;
  /** The widest scope the licence is allowed in: `app` covers development tools as well. */
  readonly scope: DependencyScope;
}

/**
 * The allowlist of the dependency policy (docs/tech/architecture.md#dependency-policy); a test keeps
 * it equal to the table there. The development-tool licences were decided by the maintainer on
 * 2026-11-29 (M00-03c).
 */
export const LICENCE_POLICY: readonly LicenceRule[] = [
  { id: 'MIT', scope: 'app' },
  { id: 'ISC', scope: 'app' },
  { id: 'BSD-2-Clause', scope: 'app' },
  { id: 'BSD-3-Clause', scope: 'app' },
  { id: '0BSD', scope: 'app' },
  { id: 'Apache-2.0', scope: 'app' },
  { id: 'MPL-2.0', scope: 'app' },
  { id: 'Zlib', scope: 'app' },
  { id: 'OFL-1.1', scope: 'app' },
  { id: 'BlueOak-1.0.0', scope: 'tools' },
  { id: 'CC0-1.0', scope: 'tools' },
  { id: 'CC-BY-4.0', scope: 'tools' },
];

/**
 * The licence exceptions accepted after `WITH`, wherever their licence is allowed. Each only adds
 * permissions; any other text after `WITH` may take rights away (the Commons Clause forbids selling)
 * and fails until it is reviewed. A test keeps the list equal to architecture.md.
 */
export const LICENCE_EXCEPTIONS: readonly string[] = ['LLVM-exception'];

const sameId = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** Whether the exception after `WITH` is one the policy accepts. */
export function isKnownException(id: string): boolean {
  return LICENCE_EXCEPTIONS.some((known) => sameId(known, id));
}

/** Whether a licence, with its exception if any, is allowed in `scope`. SPDX ids ignore case. */
export function isAllowed(
  { id, exception }: LicenceTerm,
  scope: DependencyScope,
  policy: readonly LicenceRule[] = LICENCE_POLICY,
): boolean {
  const rule = policy.find((candidate) => sameId(candidate.id, id));
  if (rule === undefined || (rule.scope === 'tools' && scope === 'app')) return false;
  return exception === undefined || isKnownException(exception);
}

const SCOPES: Readonly<Record<string, DependencyScope>> = {
  'the app and development tools': 'app',
  'development tools only': 'tools',
};

const POLICY_HEADING = '## Dependency policy';
const CRATES_SENTENCE = 'Rust libraries inside a package may also be under';
const EXCEPTIONS_SENTENCE = 'After `WITH`, only these licence exceptions are accepted';

/** The identifiers in backticks right after `<sentence>:`, separated by commas or "and". */
function listedAfter(markdown: string, sentence: string): string[] {
  const list = sectionLines(markdown, POLICY_HEADING, 'architecture.md')
    .find((text) => text.includes(sentence))
    ?.split(sentence)[1]
    ?.match(/^[^:]*:((?:\s*(?:,|and)?\s*`[^`]+`)+)/)?.[1];
  if (list === undefined) {
    throw new Error(`architecture.md: the dependency policy lacks "${sentence}: …."`);
  }
  return [...list.matchAll(/`([^`]+)`/g)].map(([, id]) => id ?? '');
}

/** Reads the exception sentence of docs/tech/architecture.md into the shape of `LICENCE_EXCEPTIONS`. */
export const parseLicenceExceptions = (markdown: string): string[] =>
  listedAfter(markdown, EXCEPTIONS_SENTENCE);

/** The licences that architecture.md allows besides for Rust libraries inside a package. */
export const parseCrateLicences = (markdown: string): string[] =>
  listedAfter(markdown, CRATES_SENTENCE);

/** Reads the licence table of docs/tech/architecture.md into the shape of `LICENCE_POLICY`. */
export function parseLicenceTable(markdown: string): LicenceRule[] {
  const rows = tableRows(sectionLines(markdown, POLICY_HEADING, 'architecture.md'));
  return rows.flatMap((cells) => {
    const [ids, allowedIn] = cells;
    // The second column may go on after the scope, e.g. with the date of a decision.
    const scope = Object.entries(SCOPES).find(([text]) => allowedIn?.startsWith(text))?.[1];
    if (cells.length !== 2 || ids === undefined || scope === undefined) {
      throw new Error(`architecture.md: unexpected licence table row "| ${cells.join(' | ')} |"`);
    }
    return [...ids.matchAll(/`([^`]+)`/g)].map(([, id]) => ({ id: id ?? '', scope }));
  });
}
