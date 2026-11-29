import { describe, expect, it } from 'vitest';
import { isAllowed } from './policy.ts';
import { type LicenceExpression, parseLicenceExpression, satisfies } from './spdx.ts';

function parse(text: string): LicenceExpression {
  const result = parseLicenceExpression(text);
  if (!result.ok) throw new Error(`"${text}" did not parse: ${result.reason}`);
  return result.expression;
}

const inApp = (text: string): boolean => satisfies(parse(text), (term) => isAllowed(term, 'app'));

describe('SPDX licence expressions', () => {
  it('M00-03c parses WITH before AND before OR, and parentheses first', () => {
    expect(parse('MIT OR Apache-2.0 AND BSD-3-Clause')).toEqual({
      kind: 'or',
      left: { kind: 'licence', id: 'MIT' },
      right: {
        kind: 'and',
        left: { kind: 'licence', id: 'Apache-2.0' },
        right: { kind: 'licence', id: 'BSD-3-Clause' },
      },
    });
    expect(parse('(MIT OR Apache-2.0) AND GPL-2.0-only WITH Classpath-exception-2.0')).toEqual({
      kind: 'and',
      left: {
        kind: 'or',
        left: { kind: 'licence', id: 'MIT' },
        right: { kind: 'licence', id: 'Apache-2.0' },
      },
      right: { kind: 'licence', id: 'GPL-2.0-only', exception: 'Classpath-exception-2.0' },
    });
  });

  it('M00-03c an OR needs one allowed side, an AND needs both', () => {
    expect(inApp('MIT OR GPL-3.0-only')).toBe(true);
    expect(inApp('GPL-3.0-only OR MIT')).toBe(true);
    expect(inApp('MIT AND GPL-3.0-only')).toBe(false);
    expect(inApp('(MIT OR GPL-3.0-only) AND Apache-2.0')).toBe(true);
    expect(inApp('MIT OR GPL-3.0-only AND AGPL-3.0-only')).toBe(true);
    expect(inApp('(MIT OR GPL-3.0-only) AND AGPL-3.0-only')).toBe(false);
  });

  it('M00-03c a trailing + is judged by its licence, an exception only when reviewed', () => {
    expect(inApp('Apache-2.0 WITH LLVM-exception')).toBe(true);
    expect(inApp('apache-2.0 with llvm-exception')).toBe(true);
    expect(inApp('Apache-2.0 WITH Commons-Clause')).toBe(false);
    expect(inApp('MIT WITH Commons-Clause OR GPL-3.0-only')).toBe(false);
    expect(inApp('GPL-2.0-only WITH Classpath-exception-2.0')).toBe(false);
    expect(inApp('MPL-2.0+')).toBe(true);
    expect(inApp('LGPL-2.1+')).toBe(false);
  });

  it('M00-03c compares identifiers and operators without regard to case', () => {
    expect(inApp('mit or apache-2.0')).toBe(true);
    expect(inApp('isc And bsd-2-clause')).toBe(true);
    expect(inApp('0bsd')).toBe(true);
  });

  it('M00-03c never allows a LicenseRef', () => {
    expect(inApp('LicenseRef-Proprietary')).toBe(false);
    expect(inApp('DocumentRef-spdx:LicenseRef-MIT')).toBe(false);
  });

  it.each([
    '',
    '   ',
    'MIT OR',
    'OR MIT',
    '(MIT',
    'MIT)',
    '()',
    'MIT Apache-2.0',
    'Apache License 2.0',
    'MIT/X11',
    'MIT WITH',
    'WITH MIT',
    '(MIT OR Apache-2.0) WITH LLVM-exception',
    'MIT, Apache-2.0',
  ])('M00-03c rejects the malformed expression "%s"', (text) => {
    expect(parseLicenceExpression(text).ok).toBe(false);
  });
});
