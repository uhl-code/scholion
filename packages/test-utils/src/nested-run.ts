// Nested test runs for the self-tests of the guards (docs/tech/quality.md): a child Node process
// that runs fixture tests which must fail, with only the environment it needs.
import { spawn } from 'node:child_process';

/**
 * What a nested run inherits: the engine choice, where the browsers and temporary files are, and
 * what each OS needs to start them. Nothing else, so that a variable set for the outer run
 * (VITEST_POOL_ID, FC_SEED, PW_TEST_CONNECT_WS_ENDPOINT, PW_TEST_REUSE_CONTEXT, a report file)
 * cannot redirect it.
 */
export const PASSED_ENV = [
  'CI',
  'SCHOLION_WEBKIT',
  'PLAYWRIGHT_BROWSERS_PATH',
  'PLAYWRIGHT_TRANSFORM_CACHE_DIR',
  'PATH',
  'HOME',
  'TMPDIR',
  'XDG_CACHE_HOME',
  'XDG_RUNTIME_DIR',
  'DISPLAY',
  'WAYLAND_DISPLAY',
  // Mesa's software renderer, where its default one does not run on the processor (CLAUDE.md).
  'GALLIUM_DRIVER',
  'LANG',
  // Windows
  'SystemRoot',
  'USERPROFILE',
  'LOCALAPPDATA',
  'TEMP',
  'TMP',
] as const;

export interface NestedRun {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
  /** The run was killed because it took longer than `timeout`. */
  readonly timedOut: boolean;
}

export interface NestedRunOptions {
  readonly cwd?: string;
  /** Variables the run needs on top of PASSED_ENV. */
  readonly env?: Readonly<Record<string, string>>;
  /** Milliseconds until the run is killed, so that a hanging fixture never outlives its test. */
  readonly timeout: number;
}

/** Runs `node <args>` and collects its output; colours are off, so output can be parsed. */
export function runNested(
  args: readonly string[],
  { cwd, env = {}, timeout }: NestedRunOptions,
): Promise<NestedRun> {
  const childEnv: NodeJS.ProcessEnv = { FORCE_COLOR: '0' };
  for (const name of PASSED_ENV) {
    if (process.env[name] !== undefined) childEnv[name] = process.env[name];
  }
  Object.assign(childEnv, env);
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      ...(cwd === undefined ? {} : { cwd }),
      env: childEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    // Vitest and Playwright end their workers when their main process dies.
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeout);
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    });
  });
}
