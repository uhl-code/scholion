// The CI configuration as data, for the tests that keep its rules (docs/tech/platforms-release.md
// #continuous-integration): the workflows, the shared composite action and every step in them.
import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import { z } from 'zod';
import { REPO_ROOT } from '../workspace.ts';

export const Step = z.object({
  name: z.string().optional(),
  if: z.string().optional(),
  uses: z.string().optional(),
  run: z.string().optional(),
  shell: z.string().optional(),
  with: z.record(z.string(), z.unknown()).optional(),
  env: z.record(z.string(), z.string()).optional(),
});
export type Step = z.infer<typeof Step>;

export const Job = z.object({
  name: z.string().optional(),
  if: z.string().optional(),
  /** The GitHub environment whose secrets the job receives. */
  environment: z.string().optional(),
  needs: z.union([z.string(), z.array(z.string())]).optional(),
  permissions: z.unknown().optional(),
  env: z.record(z.string(), z.string()).optional(),
  container: z.object({ image: z.string(), options: z.string().optional() }).optional(),
  concurrency: z.object({ group: z.string(), 'cancel-in-progress': z.boolean() }).optional(),
  strategy: z
    .object({
      'fail-fast': z.boolean().optional(),
      matrix: z.record(z.string(), z.array(z.string())).optional(),
    })
    .optional(),
  steps: z.array(Step),
});
export type Job = z.infer<typeof Job>;

const Workflow = z.object({
  on: z.record(z.string(), z.unknown()),
  permissions: z.unknown(),
  env: z.record(z.string(), z.string()).optional(),
  jobs: z.record(z.string(), Job),
});

const Action = z.object({
  runs: z.object({ using: z.literal('composite'), steps: z.array(Step) }),
});

export interface Source<T> {
  readonly file: string;
  readonly text: string;
  readonly content: T;
}

export function readSources<T>(
  pattern: string,
  schema: z.ZodType<T>,
  parseText: (text: string) => unknown,
): Source<T>[] {
  const files = globSync(pattern, { cwd: REPO_ROOT }).sort();
  return files.map((file): Source<T> => {
    const text = readFileSync(path.join(REPO_ROOT, file), 'utf8');
    return { file, text, content: schema.parse(parseText(text)) };
  });
}

export const workflows = readSources('.github/workflows/*.{yml,yaml}', Workflow, parse);
export const actions = readSources('.github/actions/*/action.{yml,yaml}', Action, parse);

export interface PlacedStep {
  readonly file: string;
  /** The job's name; undefined for a step of a composite action. */
  readonly job: string | undefined;
  readonly text: string;
  readonly step: Step;
}

/** Every step of every workflow job and every composite action, with where it is. */
export const steps: readonly PlacedStep[] = [
  ...workflows.flatMap(({ file, text, content }) =>
    Object.entries(content.jobs).flatMap(([job, { steps: jobSteps }]) =>
      jobSteps.map((step) => ({ file, job, text, step })),
    ),
  ),
  ...actions.flatMap(({ file, text, content }) =>
    content.runs.steps.map((step) => ({ file, job: undefined, text, step })),
  ),
];

/** The jobs of one workflow by name; empty when the workflow does not exist. */
export function jobsOf(name: string): Record<string, Job> {
  return workflows.find(({ file }) => file === `.github/workflows/${name}`)?.content.jobs ?? {};
}

/** The commands of one workflow, in the order of its jobs and steps. */
export function commandsOf(name: string): string[] {
  return Object.values(jobsOf(name)).flatMap((job) =>
    job.steps.flatMap(({ run }) => (run === undefined ? [] : [run.trim()])),
  );
}
