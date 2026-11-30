// The Vitest projects, which test files each one runs, and the guard that no test file is left
// without a project its package runs (docs/tech/quality.md#test-levels).
import { globSync } from 'node:fs';
import path from 'node:path';
import type { WorkspacePackage } from '../workspace.ts';

/** Test projects and the file names that put a test into each. */
export const PROJECTS = {
  unit: { include: ['**/*.test.ts'], exclude: ['**/*.prop.test.ts', '**/*.browser.test.ts'] },
  prop: { include: ['**/*.prop.test.ts'], exclude: [] },
  component: { include: ['**/*.test.tsx'], exclude: ['**/*.browser.test.tsx'] },
  browser: { include: ['**/*.browser.test.ts', '**/*.browser.test.tsx'], exclude: [] },
} as const satisfies Record<string, { include: readonly string[]; exclude: readonly string[] }>;

export type ProjectName = keyof typeof PROJECTS;

/** Never searched for tests: dependencies and build output. */
export const IGNORED = ['**/node_modules/**', '**/dist/**', '**/.turbo/**'];

/** The package script that runs each project: `test` runs two, the others one. */
export const SCRIPT_PROJECTS = {
  test: ['unit', 'component'],
  'test:prop': ['prop'],
  'test:browser': ['browser'],
} as const satisfies Record<string, readonly ProjectName[]>;

/** Anything named like a test, so that a file no project includes is still found. */
const ANY_TEST = '**/*.test.*';

/** Workspace path of the shared configuration that every package script passes to Vitest. */
export const CONFIG_PATH = 'scripts/src/vitest/config.ts';

/** The projects whose patterns take `file`, a path relative to its package. */
export function projectsOf(file: string): ProjectName[] {
  const matches = (patterns: readonly string[]): boolean =>
    patterns.some((pattern) => path.matchesGlob(file, pattern));
  return (Object.keys(PROJECTS) as ProjectName[]).filter(
    (name) => matches(PROJECTS[name].include) && !matches(PROJECTS[name].exclude),
  );
}

/**
 * The files a project runs: its tests, or — for the self-tests of the guards, which run the shared
 * configuration on files that must fail — the fixtures named like them, `.fixture.` for `.test.`.
 */
export function filesOf(
  project: ProjectName,
  kind: 'tests' | 'fixtures',
): { include: string[]; exclude: string[] } {
  const named = (patterns: readonly string[]): string[] =>
    kind === 'tests'
      ? [...patterns]
      : patterns.map((pattern) => pattern.replace('.test.', '.fixture.'));
  return {
    include: named(PROJECTS[project].include),
    exclude: [...IGNORED, ...named(PROJECTS[project].exclude)],
  };
}

/** The script line that runs `projects` with the shared configuration from package `dir`. */
export function expectedScript(dir: string, projects: readonly ProjectName[]): string {
  const config = path.posix.relative(dir, CONFIG_PATH);
  return ['vitest run', `--config ${config}`, ...projects.map((name) => `--project ${name}`)].join(
    ' ',
  );
}

/**
 * Problems that would leave a test unrun or a run without tests: a file no project or several
 * projects take, a project with files but no script, a script without the shared configuration,
 * or a `test:prop`/`test:browser` script without files (Vitest fails on an empty run).
 */
export function testGaps(root: string, pkg: WorkspacePackage): string[] {
  const scripts = (pkg.manifest['scripts'] ?? {}) as Readonly<Record<string, unknown>>;
  const files = globSync(ANY_TEST, { cwd: path.join(root, pkg.dir), exclude: IGNORED })
    .map((file) => file.split(path.sep).join('/'))
    .sort();
  const gaps: string[] = [];
  const used = new Set<ProjectName>();

  for (const file of files) {
    const projects = projectsOf(file);
    if (projects.length !== 1) {
      gaps.push(
        `${pkg.dir}/${file}: ${projects.length === 0 ? 'no test project takes this file; name it *.test.ts, *.prop.test.ts, *.test.tsx or *.browser.test.ts' : `taken by several projects (${projects.join(', ')})`}`,
      );
    }
    for (const project of projects) used.add(project);
  }

  for (const [script, projects] of Object.entries(SCRIPT_PROJECTS)) {
    const needed = script === 'test' || projects.some((project) => used.has(project));
    const actual = scripts[script];
    const expected = expectedScript(pkg.dir, projects);
    if (needed && actual !== expected) {
      gaps.push(`${pkg.dir}: script "${script}" must be "${expected}"`);
    } else if (!needed && actual !== undefined) {
      gaps.push(`${pkg.dir}: script "${script}" runs a project without test files; remove it`);
    }
  }
  return gaps;
}
