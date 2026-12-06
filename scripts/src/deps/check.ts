import { existsSync } from 'node:fs';
import path from 'node:path';
import {
  cruise,
  getAvailableTranspilers,
  type ICruiseOptions,
  type ICruiseResult,
  type IForbiddenRuleType,
} from 'dependency-cruiser';
import { REPO_ROOT } from '../workspace.ts';
import { createDependencyRules } from './rules.ts';

export interface DependencyViolation {
  readonly rule: string;
  /** Importing module, relative to the root. */
  readonly from: string;
  /** Imported module as resolved, or as written when it does not resolve. */
  readonly to: string;
}

export interface DependencyReport {
  readonly violations: readonly DependencyViolation[];
  /** Number of modules dependency-cruiser looked at, npm packages included. */
  readonly modules: number;
}

/** The folders that hold workspace packages. */
const SOURCE_DIRS = ['apps', 'packages', 'spikes', 'e2e', 'scripts'];

function cruiseOptions(root: string, rules: IForbiddenRuleType[]): ICruiseOptions {
  return {
    baseDir: root,
    validate: true,
    ruleSet: { forbidden: rules },
    // Type-only imports count, so that "types only" rows can be checked at all.
    tsPreCompilationDeps: true,
    // Anchored to whole path segments: a source file such as node_modules_shim.ts is still followed.
    doNotFollow: { path: '(^|/)node_modules(/|$)' },
    exclude: { path: '^(apps|packages|spikes)/[^/]+/(dist|coverage)/' },
    moduleSystems: ['es6', 'cjs'],
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      extensions: ['.ts', '.tsx', '.d.ts', '.js', '.mjs', '.cjs', '.json'],
      mainFields: ['module', 'main', 'types'],
    },
  };
}

/**
 * dependency-cruiser loads TypeScript from wherever Node finds it (here: the root
 * devDependency). Without it, type-only imports look like runtime imports and every
 * "types only" rule would report false positives, so a missing compiler is a setup error.
 */
function assertTypeScriptAvailable(): void {
  const typescript = getAvailableTranspilers().find(({ name }) => name === 'typescript');
  if (typescript?.available !== true) {
    throw new Error(
      `dependency-cruiser cannot load a supported TypeScript compiler (${typescript?.version ?? 'unknown range'})`,
    );
  }
}

/** Checks the dependency rules of docs/tech/architecture.md for the workspace at `root`. */
export async function checkDependencies(
  root: string = REPO_ROOT,
  rules: IForbiddenRuleType[] = createDependencyRules(),
): Promise<DependencyReport> {
  assertTypeScriptAvailable();
  const dirs = SOURCE_DIRS.filter((dir) => existsSync(path.join(root, dir)));
  const { output } = await cruise(dirs, cruiseOptions(root, rules));
  if (typeof output === 'string') {
    throw new Error('dependency-cruiser returned text instead of a cruise result');
  }
  return {
    violations: violationsOf(output),
    modules: output.summary.totalCruised,
  };
}

function violationsOf(result: ICruiseResult): DependencyViolation[] {
  return result.summary.violations
    .map(({ rule, from, to }) => ({ rule: rule.name, from, to }))
    .sort(
      (a, b) =>
        a.from.localeCompare(b.from) || a.rule.localeCompare(b.rule) || a.to.localeCompare(b.to),
    );
}

/** One line per violation, with the rule's explanation. */
export function formatViolations(
  violations: readonly DependencyViolation[],
  rules: readonly IForbiddenRuleType[] = createDependencyRules(),
): string {
  const comments = new Map(rules.map(({ name, comment }) => [name, comment]));
  return violations
    .map(({ rule, from, to }) => {
      const comment = comments.get(rule);
      return `${rule}: ${from} → ${to}${comment === undefined ? '' : `\n  ${comment}`}`;
    })
    .join('\n');
}
