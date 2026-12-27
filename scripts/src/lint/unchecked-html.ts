import type { Rule } from 'eslint';

/**
 * Names that take text and make it part of the page: React's two properties, the setters of an
 * element and a frame. Reading them is harmless, so only writes count.
 */
const HTML_PROPERTIES: ReadonlySet<string> = new Set([
  'dangerouslySetInnerHTML',
  'innerHTML',
  'outerHTML',
  'srcDoc',
  'srcdoc',
]);

/**
 * Methods that do the same; no other API of the platform has these names. `parseFromString` only
 * reads, but its elements are one `append` away from the page.
 */
const HTML_METHODS: ReadonlySet<string> = new Set([
  'createContextualFragment',
  'insertAdjacentHTML',
  'parseFromString',
  'parseHTMLUnsafe',
  'setHTMLUnsafe',
]);

/** `write` is also a method of streams and files, so these count only on a document. */
const DOCUMENT_METHODS: ReadonlySet<string> = new Set(['write', 'writeln']);
const DOCUMENTS: ReadonlySet<string> = new Set(['document', 'contentDocument', 'ownerDocument']);

/** `setAttribute('srcdoc', …)` and its variant with a namespace in front. */
const ATTRIBUTE_METHODS: ReadonlySet<string> = new Set(['setAttribute', 'setAttributeNS']);

/**
 * The parts of a syntax node this rule reads. ESLint's types know neither TypeScript's nor JSX's
 * nodes, and `expression` is another node in some of them and a boolean in a function.
 */
interface Node {
  readonly type: string;
  readonly name?: unknown;
  readonly value?: unknown;
  readonly computed?: unknown;
  readonly expression?: unknown;
  readonly object?: unknown;
  readonly property?: unknown;
  readonly quasis?: readonly { readonly value: { readonly cooked?: string | null | undefined } }[];
}

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && 'type' in value;

/** The text of a literal, also of a template without values. */
function literalText(node: unknown): string | undefined {
  if (!isNode(node)) return undefined;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'TemplateLiteral' && node.quasis?.length === 1) {
    return node.quasis[0]?.value.cooked ?? undefined;
  }
  return undefined;
}

/** The name behind `key`, `'key'` or `['key']`; undefined when only the running program knows it. */
function nameOf(key: unknown, computed: unknown): string | undefined {
  if (computed === true || !isNode(key) || key.type !== 'Identifier') return literalText(key);
  return typeof key.name === 'string' ? key.name : undefined;
}

/** Without what TypeScript adds around a value: `x!`, `x as T`, `x satisfies T`; and `a?.b`. */
function bare(node: unknown): Node | undefined {
  let inner = node;
  while (
    isNode(inner) &&
    /^(?:TS(?:NonNull|As|Satisfies|TypeAssertion)|ChainExpression)/.test(inner.type)
  ) {
    inner = inner.expression;
  }
  return isNode(inner) ? inner : undefined;
}

/** The last name of `document`, `frame.contentDocument` or `window['document']`. */
function lastName(node: unknown): string | undefined {
  const inner = bare(node);
  if (inner?.type === 'MemberExpression') return nameOf(inner.property, inner.computed);
  return inner?.type === 'Identifier' ? nameOf(inner, false) : undefined;
}

/**
 * No text becomes HTML without DOMPurify (docs/tech/security-privacy-legal.md, "Input handling").
 * The rule reads names, not types: what it cannot see (`element[name] = text`) is what enforced
 * Trusted Types stop in the browser from M12 on.
 */
export const uncheckedHtml: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow turning text into HTML without the sanitizer' },
    // Methods that a group of files may call: tests read pages of our own with `parseFromString`.
    schema: [
      {
        type: 'object',
        properties: { allow: { type: 'array', items: { enum: [...HTML_METHODS] } } },
        additionalProperties: false,
      },
    ],
    defaultOptions: [{ allow: [] }],
    messages: {
      unchecked:
        '{{name}} turns text into HTML unchecked: build elements instead; foreign HTML goes through DOMPurify (docs/tech/security-privacy-legal.md, Input handling).',
    },
  },
  create(context) {
    const [{ allow }] = context.options as [{ allow: readonly string[] }];
    const report = (node: Rule.Node, name: string): void => {
      if (allow.includes(name)) return;
      context.report({ node, messageId: 'unchecked', data: { name } });
    };
    const checkName = (node: Rule.Node, name: string | undefined): void => {
      if (name !== undefined && HTML_PROPERTIES.has(name)) report(node, name);
    };

    return {
      JSXAttribute: (node: Rule.Node & { readonly name?: Node }) => {
        if (typeof node.name?.name === 'string') checkName(node, node.name.name);
      },
      // Properties that are handed on: `createElement('div', { dangerouslySetInnerHTML })`,
      // `Object.assign(element, { innerHTML })`. Not a pattern, which only reads.
      'ObjectExpression > Property': (
        node: Rule.Node & { readonly key?: Node; readonly computed?: boolean },
      ) => {
        checkName(node, nameOf(node.key, node.computed));
      },
      AssignmentExpression: (node) => {
        const target = bare(node.left);
        if (target?.type === 'MemberExpression') {
          checkName(node, nameOf(target.property, target.computed));
        }
      },
      CallExpression: (node) => {
        const callee = bare(node.callee);
        if (callee?.type !== 'MemberExpression') return;
        const method = nameOf(callee.property, callee.computed);
        if (method === undefined) return;
        const onDocument = DOCUMENTS.has(lastName(callee.object) ?? '');
        if (HTML_METHODS.has(method) || (DOCUMENT_METHODS.has(method) && onDocument)) {
          report(node, method);
        } else if (ATTRIBUTE_METHODS.has(method)) {
          const attribute = node.arguments
            .slice(0, method === 'setAttribute' ? 1 : 2)
            .map((argument) => literalText(argument)?.toLowerCase())
            .find((text) => text === 'srcdoc');
          checkName(node, attribute);
        }
      },
    };
  },
};
