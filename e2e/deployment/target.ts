// What the deployment test checks against (docs/tech/quality.md#deployment-tests): the deployed
// origin from SCHOLION_DEPLOYMENT_URL, and the local model of the deployment — `vite preview`
// serving the same build with the headers of its `_headers`, as the end-to-end tests see it — plus
// the pure helpers that compare the two. Kept free of Playwright so that unit tests cover them.
import { z } from 'zod';

export const DEPLOYMENT_VARIABLE = 'SCHOLION_DEPLOYMENT_URL';

/** A port of its own: 4390 serves the end-to-end tests, 4391 the browser container (ADR-0015). */
export const LOCAL_PORT = 4392;
export const LOCAL_ORIGIN = `http://127.0.0.1:${String(LOCAL_PORT)}`;

/** Cloudflare's diagnostics page of every site it serves: plain `key=value` lines. */
export const TRACE_PATH = '/cdn-cgi/trace';

/**
 * The origin to test, from an `https:` address without path, query, credentials or port, so that
 * the test can never be pointed at plain HTTP or at a page other than the site's root.
 */
export function deploymentOrigin(value: string | undefined): string {
  const parsed = z.url({ protocol: /^https$/ }).safeParse(value);
  const url = parsed.success ? new URL(parsed.data) : undefined;
  if (
    url?.pathname !== '/' ||
    url.search !== '' ||
    url.hash !== '' ||
    url.username !== '' ||
    url.password !== '' ||
    url.port !== ''
  ) {
    throw new Error(
      `${DEPLOYMENT_VARIABLE} must be the https:// address of a deployment, such as ` +
        `https://scholion-beta.<subdomain>.workers.dev, not ${JSON.stringify(value ?? null)}`,
    );
  }
  return url.origin;
}

/**
 * The line that makes GitHub's runner read no commands from the log of a step until it sees the
 * token, which must be unguessable; none outside GitHub, where the line would only be noise.
 */
export function stopCommands(
  env: Readonly<Record<string, string | undefined>>,
  token: string,
): string | undefined {
  return env['GITHUB_ACTIONS'] === 'true' ? `::stop-commands::${token}` : undefined;
}

/**
 * Headers each server sets by itself for transport and caching validators; `_headers` sets none of
 * them, and Node's server and Cloudflare's differ in all of them.
 */
const SERVER_HEADERS = new Set([
  'accept-ranges',
  'connection',
  'content-encoding',
  'content-length',
  'content-type',
  'date',
  'etag',
  'keep-alive',
  'last-modified',
  'transfer-encoding',
  'vary',
]);

export interface Header {
  readonly name: string;
  readonly value: string;
}

/** Headers by lower-case name, repeated ones joined with a comma as HTTP allows. */
export function headerMap(headers: readonly Header[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const { name, value } of headers) {
    const key = name.toLowerCase();
    const earlier = map.get(key);
    map.set(key, earlier === undefined ? value : `${earlier}, ${value}`);
  }
  return map;
}

/** The headers of the local model that a deployment must send as well: all but the server's own. */
export function policyHeaders(local: readonly Header[]): Map<string, string> {
  return new Map([...headerMap(local)].filter(([name]) => !SERVER_HEADERS.has(name)));
}

const UPGRADE = 'upgrade-insecure-requests';

/**
 * What the deployment must send for the model's headers: the same, except that its content
 * security policy keeps `upgrade-insecure-requests`, which the model leaves out over plain HTTP
 * (apps/web/config/headers.ts, `forPlainHttp`); it ends the policy, as in `_headers`.
 */
export function expectedOnDeployment(model: ReadonlyMap<string, string>): Map<string, string> {
  const expected = new Map(model);
  const policy = model.get('content-security-policy');
  if (policy !== undefined) expected.set('content-security-policy', `${policy}; ${UPGRADE}`);
  return expected;
}

/** The directives of a content security policy by name, each with its sources. */
export function policyDirectives(policy: string): Map<string, string[]> {
  return new Map(
    policy
      .split(';')
      .map((directive) => directive.trim().split(/\s+/))
      .filter(([name]) => name !== undefined && name !== '')
      .map(([name = '', ...sources]) => [name.toLowerCase(), sources]),
  );
}

/** `max-age` in seconds and whether `includeSubDomains` is set, from a Strict-Transport-Security value. */
export function parseHsts(value: string): { maxAge: number; includeSubDomains: boolean } {
  const directives = value.split(';').map((directive) => directive.trim().toLowerCase());
  const maxAge = directives.find((directive) => directive.startsWith('max-age='));
  return {
    maxAge: Number(maxAge?.slice('max-age='.length).replaceAll('"', '') ?? Number.NaN),
    includeSubDomains: directives.includes('includesubdomains'),
  };
}

/**
 * Report groups that a response gives an address: the groups of `Report-To` (JSON objects joined
 * by commas) and the endpoint names of `Reporting-Endpoints` (a structured-field dictionary).
 */
export function reportGroups(headers: ReadonlyMap<string, string>): string[] {
  const groups: string[] = [];
  const reportTo = headers.get('report-to');
  if (reportTo !== undefined) {
    const parsed: unknown = JSON.parse(`[${reportTo}]`);
    const entries = z.array(z.object({ group: z.string().optional() })).parse(parsed);
    // A Report-To entry without a group name configures the group `default`.
    groups.push(...entries.map(({ group }) => group ?? 'default'));
  }
  const endpoints = headers.get('reporting-endpoints');
  if (endpoints !== undefined) {
    groups.push(
      ...endpoints
        .split(',')
        .map((member) => member.split('=')[0]?.trim() ?? '')
        .filter((name) => name !== ''),
    );
  }
  return groups;
}

/** The `key=value` lines of Cloudflare's trace page. */
export function parseTrace(text: string): Map<string, string> {
  return new Map(
    text
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.includes('='))
      .map((line): [string, string] => {
        const at = line.indexOf('=');
        return [line.slice(0, at), line.slice(at + 1)];
      }),
  );
}

/**
 * The first hashed script that a built `index.html` loads. Only Vite's file names are taken: the
 * name ends up in step titles and messages of a CI log, where a line break from a pull request's
 * page could start a workflow command.
 */
export function firstScript(html: string): string | undefined {
  return /<script\b[^>]*\bsrc="(\/assets\/[\w.-]+\.js)"/.exec(html)?.[1];
}

/** A path that no build has, below a folder of its own files and at the root. */
export const MISSING = ['/assets/deployment-test-missing.js', '/deployment-test-missing'] as const;

/**
 * One address below each path that the build's `_redirects` hands to the app. `vite preview` has
 * already refused every other rule; here only plain names are taken, because the addresses end up in
 * messages of a CI log, like the script above.
 */
export function appAddresses(redirects: string): string[] {
  return [...redirects.matchAll(/^[ \t]*((?:\/[\w-]+)+\/)\*[ \t]+\/[ \t]+200[ \t\r]*$/gm)].map(
    ([, folder = '/']) => `${folder}deployment-test/deeper`,
  );
}
