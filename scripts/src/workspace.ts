import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

/** Absolute path of the repository root. */
export const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

export interface WorkspacePackage {
  /** Directory relative to the workspace root with forward slashes; `.` for the root itself. */
  readonly dir: string;
  readonly manifest: Readonly<Record<string, unknown>>;
}

function readManifest(file: string): Record<string, unknown> {
  const value: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${file} does not contain a JSON object`);
  }
  return value as Record<string, unknown>;
}

/** The settings in `pnpm-workspace.yaml`. */
export function readWorkspaceConfig(root: string = REPO_ROOT): Record<string, unknown> {
  const file = path.join(root, 'pnpm-workspace.yaml');
  const config: unknown = parse(readFileSync(file, 'utf8'));
  if (typeof config !== 'object' || config === null || Array.isArray(config)) {
    throw new Error(`${file} does not contain a mapping`);
  }
  return config as Record<string, unknown>;
}

/** The `packages` globs of `pnpm-workspace.yaml`. */
export function workspacePatterns(root: string): string[] {
  const patterns = readWorkspaceConfig(root)['packages'];
  if (!Array.isArray(patterns) || !patterns.every((p): p is string => typeof p === 'string')) {
    throw new Error('pnpm-workspace.yaml: "packages" must be a list of globs');
  }
  // Exclusions would need the same matching rules as pnpm; fail loudly instead of guessing.
  const exclusion = patterns.find((pattern) => pattern.startsWith('!'));
  if (exclusion !== undefined) {
    throw new Error(`pnpm-workspace.yaml: exclusion "${exclusion}" is not supported yet`);
  }
  return patterns;
}

/** The root package followed by every workspace package, sorted by directory. */
export function listWorkspacePackages(root: string = REPO_ROOT): WorkspacePackage[] {
  const dirs = globSync(
    workspacePatterns(root).map((pattern) => `${pattern}/package.json`),
    { cwd: root, exclude: ['**/node_modules/**'] },
  )
    .map((file) => path.dirname(file).split(path.sep).join('/'))
    .sort();
  return [
    { dir: '.', manifest: readManifest(path.join(root, 'package.json')) },
    ...dirs.map((dir) => ({ dir, manifest: readManifest(path.join(root, dir, 'package.json')) })),
  ];
}

/** Directories of workspace packages whose `license` field is not `expected`. */
export function packagesWithoutLicense(
  root: string = REPO_ROOT,
  expected: string = 'MPL-2.0',
): string[] {
  return listWorkspacePackages(root)
    .filter(({ manifest }) => manifest['license'] !== expected)
    .map(({ dir }) => dir);
}
