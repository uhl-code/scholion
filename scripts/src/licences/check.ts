import { readFileSync } from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../workspace.ts';
import { crateProblems, type CrateList, CRATES_FILE, LORO, readCrateList } from './crates.ts';
import { type LockedPackage, readLockfile } from './lockfile.ts';
import {
  type DependencyScope,
  isAllowed,
  isKnownException,
  LICENCE_POLICY,
  type LicenceRule,
} from './policy.ts';
import {
  type DeclaredLicence,
  defaultCacheFile,
  type LicenceLookup,
  readInstalledLicences,
  readRegistryLicences,
} from './sources.ts';
import { type LicenceExpression, parseLicenceExpression, satisfies } from './spdx.ts';

export interface LicenceProblem {
  /** `name@version` from the lockfile. */
  readonly id: string;
  readonly scope?: DependencyScope;
  readonly via: readonly string[];
  /**
   * `licence`: the declared licence is not allowed; `lookup`: the licence could not be read;
   * `unused`: no workspace package reaches the entry. Both of the first also for the libraries
   * inside Loro's WebAssembly.
   */
  readonly kind: 'licence' | 'lookup' | 'unused';
  readonly message: string;
}

export interface LicenceReport {
  readonly packages: number;
  /** Rust libraries inside Loro's WebAssembly (crates.ts). */
  readonly crates: number;
  /** Packages whose licence came from the registry or its cache because they are not installed. */
  readonly fromRegistry: number;
  readonly problems: readonly LicenceProblem[];
}

export interface CheckOptions {
  /** Repository root holding `pnpm-lock.yaml` and `node_modules`. */
  readonly root?: string;
  readonly fetch?: typeof fetch;
  /** Where registry answers are kept between runs; `null` keeps nothing. */
  readonly cacheFile?: string | null;
  readonly policy?: readonly LicenceRule[];
}

type Declared =
  | { readonly ok: true; readonly text: string; readonly expression: LicenceExpression }
  | { readonly ok: false; readonly message: string };

function legacyType(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null && 'type' in value) {
    return typeof value.type === 'string' ? value.type : undefined;
  }
  return undefined;
}

/** One declared licence text as an SPDX expression. */
function expressionOf(text: string): Declared {
  const trimmed = text.trim();
  if (trimmed.toUpperCase() === 'UNLICENSED') {
    return { ok: false, message: 'licence "UNLICENSED": its author grants no licence' };
  }
  if (/^SEE LICEN[CS]E IN\b/i.test(trimmed)) {
    return {
      ok: false,
      message: `licence "${trimmed}" points to a file instead of naming an SPDX licence`,
    };
  }
  const parsed = parseLicenceExpression(trimmed);
  return parsed.ok
    ? { ok: true, text: trimmed, expression: parsed.expression }
    : { ok: false, message: `licence "${trimmed}" is not an SPDX expression (${parsed.reason})` };
}

/**
 * The declared licence as one SPDX expression. The deprecated forms `{ "type": "MIT" }` and
 * `"licenses": [...]` are read as well; a list does not say whether it offers a choice, so every
 * licence in it must be allowed. Each entry is parsed on its own, so that no entry can change how
 * the others read.
 */
export function declaredExpression(declared: DeclaredLicence): Declared {
  const { license, licenses } = declared;
  if (license === undefined && licenses === undefined) {
    return { ok: false, message: 'declares no licence' };
  }
  const texts =
    license !== undefined
      ? [legacyType(license)]
      : Array.isArray(licenses) && licenses.length > 0
        ? licenses.map(legacyType)
        : [undefined];
  if (!texts.every((text): text is string => text !== undefined)) {
    const field = license === undefined ? 'licenses' : 'license';
    return { ok: false, message: `the "${field}" field has a shape the check does not know` };
  }
  const parts: (Declared & { ok: true })[] = [];
  for (const text of texts) {
    const part = expressionOf(text);
    if (!part.ok) return part;
    parts.push(part);
  }
  const [only] = parts;
  if (parts.length === 1 && only !== undefined) return only;
  return {
    ok: true,
    text: parts.map(({ text }) => `(${text})`).join(' AND '),
    expression: parts
      .map(({ expression }) => expression)
      .reduce((left, right) => ({ kind: 'and', left, right })),
  };
}

/** The exceptions after `WITH` in an expression that the policy does not accept. */
function unknownExceptions(expression: LicenceExpression): string[] {
  if (expression.kind !== 'licence') {
    return [...unknownExceptions(expression.left), ...unknownExceptions(expression.right)];
  }
  const { exception } = expression;
  return exception !== undefined && !isKnownException(exception) ? [exception] : [];
}

function judge(
  locked: LockedPackage,
  lookup: LicenceLookup | undefined,
  policy: readonly LicenceRule[],
): LicenceProblem | undefined {
  const { id, via, scope } = locked;
  if (scope === undefined) {
    return {
      id,
      via,
      kind: 'unused',
      message: 'no workspace package reaches it, so the check cannot tell where it is used',
    };
  }
  const base = { id, via, scope };
  if (lookup?.ok !== true) {
    return { ...base, kind: 'lookup', message: lookup?.reason ?? 'no licence information found' };
  }
  const declared = declaredExpression(lookup.declared);
  if (!declared.ok) return { ...base, kind: 'licence', message: declared.message };

  const allowedIn = (where: DependencyScope): boolean =>
    satisfies(declared.expression, (term) => isAllowed(term, where, policy));
  if (allowedIn(scope)) return undefined;
  // Name the exceptions when they alone make the difference.
  const exceptions = satisfies(declared.expression, ({ id }) => isAllowed({ id }, scope, policy))
    ? unknownExceptions(declared.expression).map((exception) => `"${exception}"`)
    : [];
  const message =
    scope === 'app' && allowedIn('tools')
      ? `licence "${declared.text}" is allowed in development tools only, but production code reaches it`
      : exceptions.length > 0
        ? `licence "${declared.text}" is not on the allowlist: the exception ${exceptions.join(', ')} has not been reviewed`
        : `licence "${declared.text}" is not on the allowlist`;
  return { ...base, kind: 'licence', message };
}

/** Checks the libraries inside each version of Loro that the lockfile holds. */
function judgeCrates(
  packages: readonly LockedPackage[],
  list: CrateList | undefined,
  policy: readonly LicenceRule[],
): LicenceProblem[] {
  return packages
    .filter(({ name }) => name === LORO)
    .flatMap(({ version, via }) => {
      const problems =
        list === undefined
          ? [{ id: `${LORO}@${version}`, message: `its Rust libraries belong in ${CRATES_FILE}` }]
          : crateProblems(list, version, policy);
      return problems.map((problem): LicenceProblem => ({
        ...problem,
        ...{ via: [...via, 'its WebAssembly'], scope: 'app', kind: 'licence' },
      }));
    });
}

/** Checks the licence of every lockfile entry against the dependency policy. */
export async function checkLicences(options: CheckOptions = {}): Promise<LicenceReport> {
  const root = options.root ?? REPO_ROOT;
  const policy = options.policy ?? LICENCE_POLICY;
  const packages = readLockfile(readFileSync(path.join(root, 'pnpm-lock.yaml'), 'utf8'));

  const installed = readInstalledLicences(root);
  const lookups = new Map<string, LicenceLookup>();
  for (const [id, declared] of installed) lookups.set(id, { ok: true, declared });
  const notInstalled = packages.filter(({ id }) => !installed.has(id));
  const fromRegistry = await readRegistryLicences(notInstalled, {
    fetch: options.fetch ?? fetch,
    cacheFile: options.cacheFile === undefined ? defaultCacheFile(root) : options.cacheFile,
  });
  for (const [id, lookup] of fromRegistry) lookups.set(id, lookup);

  const problems = packages.flatMap(
    (locked) => judge(locked, lookups.get(locked.id), policy) ?? [],
  );
  const crates = readCrateList(root);
  problems.push(...judgeCrates(packages, crates, policy));
  return {
    packages: packages.length,
    crates: crates?.crates.length ?? 0,
    fromRegistry: notInstalled.length,
    problems,
  };
}

/** One block per problem: the package and what is wrong, then where it is used and through what. */
export function formatProblems(problems: readonly LicenceProblem[]): string {
  return problems
    .map(({ id, scope, via, message }) => {
      const usage = scope === undefined ? 'unused' : scope === 'app' ? 'app' : 'development tools';
      return `✗ ${id}: ${message}\n  ${usage}: ${via.join(' → ') || id}`;
    })
    .join('\n');
}
