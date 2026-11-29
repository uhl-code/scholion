// SPDX licence expressions (SPDX 2.3, annex D), as far as a licence gate needs them: identifiers
// with an optional `+`, `WITH` an exception, `AND`, `OR` and parentheses. `WITH` binds tighter than
// `AND`, which binds tighter than `OR`.

export type LicenceExpression =
  | { readonly kind: 'licence'; readonly id: string; readonly exception?: string }
  | {
      readonly kind: 'and' | 'or';
      readonly left: LicenceExpression;
      readonly right: LicenceExpression;
    };

export type ParseResult =
  | { readonly ok: true; readonly expression: LicenceExpression }
  | { readonly ok: false; readonly reason: string };

// LicenseRef and DocumentRef identifiers parse, but no policy names them, so they never pass.
const IDENTIFIER = /^(?:DocumentRef-[A-Za-z0-9.-]+:)?[A-Za-z0-9][A-Za-z0-9.-]*\+?$/;
const OPERATORS = new Set(['AND', 'OR', 'WITH']);

class ExpressionError extends Error {}

function tokenize(text: string): string[] {
  return text
    .replace(/[()]/g, ' $& ')
    .split(/\s+/)
    .filter((token) => token !== '');
}

/** Parses an SPDX licence expression. Operators are accepted in any case, as npm writes them. */
export function parseLicenceExpression(text: string): ParseResult {
  const tokens = tokenize(text);
  let position = 0;

  const peekOperator = (): string | undefined => {
    const token = tokens[position]?.toUpperCase();
    return token !== undefined && OPERATORS.has(token) ? token : undefined;
  };

  const identifier = (what: string): string => {
    const token = tokens[position];
    if (token === undefined || !IDENTIFIER.test(token) || OPERATORS.has(token.toUpperCase())) {
      throw new ExpressionError(
        token === undefined ? `${what} missing at the end` : `"${token}" is not ${what}`,
      );
    }
    position += 1;
    return token;
  };

  const primary = (): LicenceExpression => {
    if (tokens[position] === '(') {
      position += 1;
      const inner = or();
      if (tokens[position] !== ')') throw new ExpressionError('")" missing');
      position += 1;
      return inner;
    }
    const id = identifier('a licence identifier');
    if (peekOperator() !== 'WITH') return { kind: 'licence', id };
    position += 1;
    return { kind: 'licence', id, exception: identifier('an exception identifier') };
  };

  const and = (): LicenceExpression => {
    let left = primary();
    while (peekOperator() === 'AND') {
      position += 1;
      left = { kind: 'and', left, right: primary() };
    }
    return left;
  };

  const or = (): LicenceExpression => {
    let left = and();
    while (peekOperator() === 'OR') {
      position += 1;
      left = { kind: 'or', left, right: and() };
    }
    return left;
  };

  try {
    if (tokens.length === 0) throw new ExpressionError('the expression is empty');
    const expression = or();
    const rest = tokens[position];
    if (rest !== undefined) throw new ExpressionError(`unexpected "${rest}"`);
    return { ok: true, expression };
  } catch (error) {
    if (error instanceof ExpressionError) return { ok: false, reason: error.message };
    throw error;
  }
}

export interface LicenceTerm {
  /** The licence identifier without a trailing `+` ("this version or later"). */
  readonly id: string;
  /** The identifier after `WITH`, if any. */
  readonly exception?: string;
}

/**
 * Whether an expression is satisfied when only the terms `allowed` accepts may be used: one side of
 * `OR` suffices, `AND` needs both. `X+` is judged as `X`; whether an exception is acceptable is the
 * caller's decision, because the text after `WITH` can take rights away as well as grant them.
 */
export function satisfies(
  expression: LicenceExpression,
  allowed: (term: LicenceTerm) => boolean,
): boolean {
  switch (expression.kind) {
    case 'licence': {
      const id = expression.id.replace(/\+$/, '');
      return allowed(
        expression.exception === undefined ? { id } : { id, exception: expression.exception },
      );
    }
    case 'and':
      return satisfies(expression.left, allowed) && satisfies(expression.right, allowed);
    case 'or':
      return satisfies(expression.left, allowed) || satisfies(expression.right, allowed);
  }
}
