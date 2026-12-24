// A Python environment of its own for the reference decryptor, in node_modules/.cache/. Its
// packages come from PyPI once per version, each file checked against the hash in requirements.txt.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { devNull } from 'node:os';
import path from 'node:path';
import { REPO_ROOT } from '../workspace.ts';

export const REFERENCE = path.join(REPO_ROOT, 'packages/crypto/reference');
const REQUIREMENTS = path.join(REFERENCE, 'requirements.txt');
const CACHE = path.join(REPO_ROOT, 'node_modules/.cache/crypto-reference');
const WINDOWS = process.platform === 'win32';

/** No bytecode next to the sources, no question to PyPI about a newer pip, no settings of the user's. */
const ENVIRONMENT = {
  ...process.env,
  PIP_CONFIG_FILE: devNull,
  PYTHONPATH: '',
  PYTHONDONTWRITEBYTECODE: '1',
  PYTHONNOUSERSITE: '1',
  PYTHONUTF8: '1',
  PIP_DISABLE_PIP_VERSION_CHECK: '1',
  PIP_NO_INPUT: '1',
};

export interface Run {
  readonly status: number | null;
  readonly output: string;
}

/** Runs a program in the reference's folder and returns what it wrote. */
export function run(program: string, args: readonly string[], input = ''): Run {
  const { status, error, stdout, stderr } = spawnSync(program, args, {
    cwd: REFERENCE,
    encoding: 'utf8',
    env: ENVIRONMENT,
    input,
  });
  if (error !== undefined) throw new Error(`${program} did not start: ${error.message}`);
  return { status, output: `${stdout}${stderr}` };
}

export function mustRun(program: string, args: readonly string[]): string {
  const { status, output } = run(program, args);
  if (status !== 0) throw new Error(`${program} ${args.join(' ')} failed:\n${output}`);
  return output;
}

/** The interpreter of the environment, which is made if it is not there yet. */
export function referencePython(): string {
  const python = process.env['SCHOLION_PYTHON'] ?? (WINDOWS ? 'python' : 'python3');
  const version = mustRun(python, ['-c', 'import sys; print(sys.version, sys.executable)']);
  const id = createHash('sha256').update(version).update(readFileSync(REQUIREMENTS)).digest('hex');
  const environment = path.join(CACHE, id.slice(0, 16));
  const interpreter = path.join(environment, WINDOWS ? 'Scripts/python.exe' : 'bin/python3');
  const complete = path.join(environment, 'complete');
  if (existsSync(complete)) return interpreter;
  // What an interrupted run left behind.
  rmSync(environment, { recursive: true, force: true });
  mustRun(python, ['-m', 'venv', environment]);
  mustRun(interpreter, [
    ...['-m', 'pip', 'install', '--quiet', '--no-deps'],
    // Wheels only: a source package would run its own build code.
    ...['--require-hashes', '--only-binary', ':all:', '--requirement', REQUIREMENTS],
  ]);
  // Without its dependencies, pip did not look whether the versions fit together.
  mustRun(interpreter, ['-m', 'pip', 'check']);
  writeFileSync(complete, '');
  return interpreter;
}
