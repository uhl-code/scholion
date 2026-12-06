import type { ESLint, Rule } from 'eslint';

/** Endings a relative import may name: TypeScript sources and the assets that Vite imports. */
const ALLOWED_ENDINGS: ReadonlySet<string> = new Set([
  '.ts',
  '.tsx',
  '.css',
  '.json',
  '.svg',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.avif',
  '.gif',
  '.ico',
  '.woff2',
  '.wasm',
  '.txt',
  '.md',
  // Read as text with `?raw`, as the spike lab's tests read its pages.
  '.html',
  '.po',
]);

const SCRIPT_ENDING = /\.(?:js|jsx|mjs|cjs|mts|cts)$/i;

export type ImportEndingProblem = 'missingEnding' | 'scriptEnding';

/**
 * What is wrong with an import specifier, or `undefined` when nothing is: a relative specifier
 * must name the file with a TypeScript or asset ending; bare specifiers (packages) are not checked.
 */
export function importEndingProblem(specifier: string): ImportEndingProblem | undefined {
  const relative =
    specifier === '.' ||
    specifier === '..' ||
    specifier.startsWith('./') ||
    specifier.startsWith('../');
  if (!relative) return undefined;
  // A Vite query (`?url`, `?raw`, `?worker`) or a hash follows the file name.
  const file = specifier.replace(/[?#][\s\S]*$/, '');
  const ending = /\.[^./]+$/.exec(file)?.[0].toLowerCase();
  if (ending !== undefined && ALLOWED_ENDINGS.has(ending)) return undefined;
  return SCRIPT_ENDING.test(file) ? 'scriptEnding' : 'missingEnding';
}

interface SourceNode {
  readonly type: string;
  readonly value?: unknown;
}

const importExtension: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Require relative imports to name the file with its ending, so that Node can run every source file directly',
    },
    schema: [],
    messages: {
      missingEnding:
        "Name the file with its ending, for example '{{specifier}}.ts': relative imports end in .ts (docs/tech/architecture.md, Workspace conventions).",
      scriptEnding:
        "Import the TypeScript source with its .ts or .tsx ending instead of '{{specifier}}'.",
    },
  },
  create(context) {
    function check(source: SourceNode | null | undefined, node: Rule.Node): void {
      if (source?.type !== 'Literal' || typeof source.value !== 'string') return;
      const problem = importEndingProblem(source.value);
      if (problem === undefined) return;
      context.report({ node, messageId: problem, data: { specifier: source.value } });
    }

    return {
      ImportDeclaration: (node) => {
        check(node.source, node);
      },
      ExportAllDeclaration: (node) => {
        check(node.source, node);
      },
      ExportNamedDeclaration: (node) => {
        check(node.source, node);
      },
      ImportExpression: (node) => {
        check(node.source, node);
      },
      // `typeof import('./x')` in a type position; a TypeScript node, so ESLint's types lack it.
      TSImportType: (node: Rule.Node & { readonly source?: SourceNode }) => {
        check(node.source, node);
      },
    };
  },
};

/** Rules of this repository that no published plugin offers. */
export const scholionPlugin = {
  meta: { name: 'scholion' },
  rules: { 'import-extension': importExtension },
} satisfies ESLint.Plugin;
