// Browsers of the visual projects run in Playwright's own container image, so that the laptop and
// CI render the same pixels: same browser builds, fonts, FreeType and fontconfig (ADR-0015). Only
// the browsers run there; the test runner, its guards and the app server stay on the host, and the
// container shares the host's network so that both sides meet on 127.0.0.1.
//
// `node support/browser-server.ts pull` fetches the image once; test runs never pull it.
import { spawn } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { connect } from 'node:net';
import { dirname, join } from 'node:path';

/** Playwright's image for exactly the installed version, pinned by the digest of its index. */
export const BROWSER_IMAGE =
  'mcr.microsoft.com/playwright:v1.65.1-noble@sha256:1507cbfc550a63a6b7396791ca4f00df17beb56342d2447b3f106c306f525579';

/** Next to the e2e server's 4390. */
export const BROWSER_SERVER_PORT = 4391;

/**
 * Loopback only. playwright-core refuses connections whose Host or Origin header is not loopback,
 * so web pages cannot reach it; programs on this machine can, as they can reach any local port.
 */
export const BROWSER_SERVER = `ws://127.0.0.1:${String(BROWSER_SERVER_PORT)}/`;

/** One name, so that a container left by an aborted run is found and replaced. */
export const BROWSER_CONTAINER = 'scholion-e2e-browsers';

/** A container outlives an aborted run by at most this long. */
const LIFETIME_SECONDS = 3600;

/** What run-server prints once it has bound its port; no other program can hold it then. */
const LISTENING = `Listening on ${BROWSER_SERVER}`;

/**
 * Playwright lets these variables point every project at another browser server, and with
 * `PW_TEST_CONNECT_EXPOSE_NETWORK` that server replaces the trap proxy by its own, so the guards
 * would no longer see what the browsers send. The configuration refuses to load with them.
 */
const CONNECT_OVERRIDES = [
  'PW_TEST_CONNECT_WS_ENDPOINT',
  'PW_TEST_CONNECT_EXPOSE_NETWORK',
  'PW_TEST_CONNECT_HEADERS',
];

export function refuseConnectOverrides(env: NodeJS.ProcessEnv = process.env): void {
  const set = CONNECT_OVERRIDES.filter((name) => env[name] !== undefined);
  if (set.length > 0) {
    throw new Error(
      `${set.join(', ')} would connect the tests to another browser server and around the network guard (docs/tech/quality.md); unset it.`,
    );
  }
}

/** The arguments of `docker run`: the browser server of the installed playwright-core. */
export function dockerRunArguments(playwrightCore: string): string[] {
  return [
    'run',
    '--detach',
    '--rm',
    '--pull=never',
    `--name=${BROWSER_CONTAINER}`,
    '--network=host',
    '--init',
    '--user=pwuser',
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges',
    // Chromium keeps shared memory in /dev/shm, which Docker limits to 64 MB.
    '--shm-size=1g',
    `--volume=${playwrightCore}:/opt/playwright-core:ro`,
    BROWSER_IMAGE,
    'timeout',
    String(LIFETIME_SECONDS),
    'node',
    '/opt/playwright-core/cli.js',
    'run-server',
    '--host=127.0.0.1',
    `--port=${String(BROWSER_SERVER_PORT)}`,
  ];
}

/**
 * Docker's API must be on this machine: a remote Docker host would receive the run's traffic
 * outside the Node guard (which does not see child processes), and its browsers would not be on
 * this machine's loopback.
 */
export function isLocalDockerEndpoint(endpoint: string): boolean {
  return endpoint.startsWith('unix://') || endpoint.startsWith('npipe://');
}

/** The folder of the playwright-core that @playwright/test runs here; its version is the image's. */
export function playwrightCoreFolder(): string {
  const fromHere = createRequire(import.meta.url);
  const playwrightTest = fromHere.resolve('@playwright/test/package.json');
  const playwright = createRequire(playwrightTest).resolve('playwright/package.json');
  const core = createRequire(playwright).resolve('playwright-core/package.json');
  return realpathSync(dirname(core));
}

export function playwrightCoreVersion(folder: string = playwrightCoreFolder()): string {
  const { version } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as {
    version: string;
  };
  return version;
}

/** Starts the browser server and waits until it listens. */
export async function startBrowserServer(): Promise<void> {
  const fromEnvironment = process.env['DOCKER_HOST'];
  const context = await docker(['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}']);
  const endpoint = (fromEnvironment ?? context.output).trim();
  if (context.status === null) {
    throw new Error(
      `The visual projects render in Playwright's container and need Docker, which is not installed or not on the PATH:\n${context.output}\nRun other projects only (pnpm e2e --project 'chromium-*').`,
    );
  }
  if (!isLocalDockerEndpoint(endpoint)) {
    throw new Error(
      `Docker's API is at "${endpoint}"; the visual projects use Docker on this machine only.`,
    );
  }
  const version = await docker(['version', '--format', '{{.Server.Version}}']);
  if (version.status !== 0) {
    throw new Error(
      `The visual projects render in Playwright's container and need Docker, which did not answer:\n${version.output}\nStart Docker, or run other projects only (pnpm e2e --project 'chromium-*').`,
    );
  }
  const label = await docker([
    'image',
    'inspect',
    '--format',
    '{{index .Config.Labels "org.opencontainers.image.version"}}',
    BROWSER_IMAGE,
  ]);
  if (label.status !== 0) {
    throw new Error(
      `Playwright's container image is not here yet. Fetch it once (about 2 GB):\npnpm --filter @scholion/e2e exec node support/browser-server.ts pull`,
    );
  }
  const folder = playwrightCoreFolder();
  if (label.output.trim() !== playwrightCoreVersion(folder)) {
    throw new Error(
      `The container image is Playwright ${label.output.trim()}, but ${playwrightCoreVersion(folder)} is installed: raise tag and digest of BROWSER_IMAGE together with Playwright.`,
    );
  }
  await stopBrowserServer();
  if (await accepts(BROWSER_SERVER_PORT)) {
    throw new Error(
      `Port ${String(BROWSER_SERVER_PORT)} is taken by another program; the browser server needs it.`,
    );
  }
  const run = await docker(dockerRunArguments(folder));
  if (run.status !== 0) throw new Error(`The browser server did not start:\n${run.output}`);
  const deadline = Date.now() + 30_000;
  for (;;) {
    const logs = await docker(['logs', BROWSER_CONTAINER]);
    if (
      logs.output.includes(LISTENING) &&
      (await running()) &&
      (await accepts(BROWSER_SERVER_PORT))
    ) {
      return;
    }
    if (Date.now() > deadline || !(await running())) {
      await stopBrowserServer();
      throw new Error(`The browser server did not come up:\n${logs.output}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

/** Stops and removes the container, if there is one. */
export async function stopBrowserServer(): Promise<void> {
  await docker(['rm', '--force', BROWSER_CONTAINER]);
}

async function running(): Promise<boolean> {
  const inspect = await docker([
    'container',
    'inspect',
    '--format',
    '{{.State.Running}}',
    BROWSER_CONTAINER,
  ]);
  return inspect.status === 0 && inspect.output.trim() === 'true';
}

function accepts(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: '127.0.0.1', port });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => {
      resolve(false);
    });
  });
}

interface Result {
  /** Exit status; null when docker could not be started at all. */
  readonly status: number | null;
  readonly output: string;
}

function docker(args: readonly string[], inherit = false): Promise<Result> {
  return new Promise((resolve) => {
    const child = spawn('docker', args, { stdio: inherit ? 'inherit' : 'pipe' });
    let output = '';
    child.stdout?.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.stderr?.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.once('error', (error) => {
      resolve({ status: null, output: error.message });
    });
    child.once('close', (status) => {
      resolve({ status, output });
    });
  });
}

if (import.meta.main) {
  if (process.argv[2] !== 'pull') {
    console.error('Usage: node support/browser-server.ts pull');
    process.exit(2);
  }
  const { status } = await docker(['pull', BROWSER_IMAGE], true);
  process.exit(status ?? 1);
}
