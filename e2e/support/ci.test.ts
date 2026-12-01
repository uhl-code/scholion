// The CI jobs name their Playwright projects instead of running all of them, because `perf` runs
// nightly only (docs/tech/quality.md#end-to-end-tests). This test keeps that selection complete:
// a project added later is either selected by a pull-request job or the test fails.
import { readFileSync } from 'node:fs';
import { ENGINES } from '@scholion/test-utils/engines';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { z } from 'zod';
import { BROWSER_SERVER } from './browser-server.ts';
import { projects } from './projects.ts';

const Workflow = z.object({
  jobs: z.record(
    z.string(),
    z.object({
      strategy: z
        .object({ matrix: z.record(z.string(), z.array(z.string())).optional() })
        .optional(),
      steps: z.array(
        z.object({
          run: z.string().optional(),
          env: z.record(z.string(), z.string()).optional(),
        }),
      ),
    }),
  ),
});

function workflow(name: string): z.infer<typeof Workflow> {
  const file = new URL(`../../.github/workflows/${name}`, import.meta.url);
  return Workflow.parse(parse(readFileSync(file, 'utf8')));
}

const MATRIX_VALUE = /^\$\{\{\s*matrix\.([\w-]+)\s*\}\}$/;

/**
 * The `--project` arguments of every `pnpm e2e` step, once per matrix value: an environment
 * variable set from `${{ matrix.x }}` is replaced in unquoted and double-quoted words, as the
 * shell would; single-quoted words stay as written.
 */
function selections(name: string): string[] {
  return Object.values(workflow(name).jobs).flatMap((job) =>
    job.steps.flatMap(({ run, env }) => {
      if (run?.startsWith('pnpm e2e') !== true) return [];
      const variables = Object.entries(env ?? {}).flatMap(([variable, value]) => {
        const key = MATRIX_VALUE.exec(value)?.[1];
        return key === undefined ? [] : [{ variable, values: job.strategy?.matrix?.[key] ?? [] }];
      });
      if (variables.length > 1) throw new Error(`Expand one matrix variable, not several: ${run}`);
      const [variable] = variables;
      if (variable === undefined) return projectArguments(run, {});
      return variable.values.flatMap((value) =>
        projectArguments(run, { [variable.variable]: value }),
      );
    }),
  );
}

function projectArguments(command: string, variables: Readonly<Record<string, string>>): string[] {
  const words = [...command.matchAll(/'([^']*)'|"([^"]*)"|(\S+)/g)].map(
    ([, single, double, bare]) =>
      single ??
      (double ?? bare ?? '').replace(
        /\$\{?(\w+)\}?/g,
        (whole, name: string) => variables[name] ?? whole,
      ),
  );
  return words.flatMap((word, index) => {
    if (word === '--project') return [words[index + 1] ?? ''];
    return word.startsWith('--project=') ? [word.slice('--project='.length)] : [];
  });
}

const all = projects(ENGINES, BROWSER_SERVER);
const names = all.flatMap(({ name }) => (name === undefined ? [] : [name]));

/** Playwright's rule for `--project`: case-insensitive, `*` matches any run of characters. */
function matching(pattern: string): string[] {
  const source = pattern
    .split('*')
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  const expression = new RegExp(`^${source}$`, 'i');
  return names.filter((name) => expression.test(name));
}

/** The selected projects plus the setup projects they depend on and their teardowns. */
function run(patterns: readonly string[]): string[] {
  const selected = new Set(patterns.flatMap(matching));
  for (const name of selected) {
    const project = all.find((candidate) => candidate.name === name);
    for (const next of [...(project?.dependencies ?? []), project?.teardown ?? '']) {
      if (next !== '') selected.add(next);
    }
  }
  return [...selected].sort();
}

describe('the Playwright projects in CI', () => {
  it('M00-14 pull requests run every Playwright project except perf', () => {
    expect(run(selections('ci.yml'))).toEqual(names.filter((name) => name !== 'perf').sort());
  });

  it('M00-14 the nightly run measures performance', () => {
    expect(run(selections('nightly.yml'))).toEqual(['perf']);
  });

  it('M00-14 every selection names at least one project', () => {
    for (const pattern of [...selections('ci.yml'), ...selections('nightly.yml')]) {
      expect(matching(pattern), pattern).not.toEqual([]);
    }
  });
});
