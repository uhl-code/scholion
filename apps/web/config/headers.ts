// `_headers` as Cloudflare Workers static assets applies it, for `vite preview`: the end-to-end
// tests then run under the policy the beta serves
// (docs/tech/security-privacy-legal.md#headers-and-content-security-policy), and the files Cloudflare
// keeps to itself answer 404 there too. Only what this app's `_headers` and `.assetsignore` use is
// understood; anything else is refused, so a new rule can never be misread into a weaker policy.
import { existsSync, readFileSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import path from 'node:path';
import type { Connect, Plugin } from 'vite';

/** Header rules by path pattern, in file order; header names in lower case. */
export type HeaderRules = ReadonlyMap<string, ReadonlyMap<string, string>>;

const HEADER_NAME = /^[A-Za-z0-9-]+$/;

/** Rules of a `_headers` file: an unindented path pattern, then its indented `Name: value` lines. */
export function parseHeaders(text: string): HeaderRules {
  const rules = new Map<string, Map<string, string>>();
  let current: Map<string, string> | undefined;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    if (!/^\s/.test(raw)) {
      // Cloudflare also knows host rules and `:placeholder` segments; this app uses neither.
      if (!line.startsWith('/') || line.includes(':')) {
        throw new Error(`_headers: only path patterns with * are supported, not "${line}"`);
      }
      if (rules.has(line)) throw new Error(`_headers names ${line} twice`);
      current = new Map();
      rules.set(line, current);
      continue;
    }
    // Cloudflare's `! Name` removes a header of an earlier rule; nothing here needs it yet.
    if (line.startsWith('!'))
      throw new Error(`_headers: removing a header is not supported: "${line}"`);
    const colon = line.indexOf(':');
    const name = line.slice(0, Math.max(colon, 0)).trim();
    if (current === undefined || !HEADER_NAME.test(name)) {
      throw new Error(`_headers: unexpected line "${line}"`);
    }
    // Cloudflare joins repeated headers with a comma; a rule here names each header once.
    if (current.has(name.toLowerCase())) throw new Error(`_headers sets ${name} twice in one rule`);
    current.set(name.toLowerCase(), line.slice(colon + 1).trim());
  }
  return rules;
}

/** Whether a pattern matches a path: `*` stands for any characters, `/` included. */
function matches(pattern: string, pathname: string): boolean {
  const source = pattern
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${source}$`).test(pathname);
}

/**
 * The headers of every rule whose pattern matches the path, the query left out; a header that more
 * than one of them sets gets their values joined with a comma, as on Cloudflare.
 */
export function headersFor(rules: HeaderRules, pathname: string): Map<string, string> {
  const headers = new Map<string, string>();
  for (const [pattern, ruleHeaders] of rules) {
    if (!matches(pattern, pathname)) continue;
    for (const [name, value] of ruleHeaders) {
      const earlier = headers.get(name);
      headers.set(name, earlier === undefined ? value : `${earlier}, ${value}`);
    }
  }
  return headers;
}

/** Names in `.assetsignore`; each keeps out every file or folder of that name, at any depth. */
export function parseAssetsIgnore(text: string): string[] {
  const names = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
  for (const name of names) {
    // gitignore's slashes, wildcards and negation are not needed yet, so they are refused.
    if (!/^[\w.-]+$/.test(name) || name === '.' || name === '..') {
      throw new Error(`.assetsignore: only plain names are supported, not "${name}"`);
    }
  }
  return names;
}

/** Files that configure the deployment and are never served. */
const DEPLOYMENT_FILES = ['_headers', '_redirects', '.assetsignore'];

/**
 * The path a request names, as a file server reads it and Cloudflare matches it: without the query,
 * decoded, with `.`, `..` and repeated slashes resolved; undefined for a target that is not a path
 * (such as `http://host/…`) or does not decode.
 */
export function requestPath(url: string): string | undefined {
  // Vite's file server ends the path at a raw `#` as well.
  const raw = url.split(/[?#]/, 1)[0] ?? '';
  if (raw !== '' && !raw.startsWith('/')) return undefined;
  try {
    // On Windows `\` separates folders too.
    return path.posix.normalize(`/${decodeURIComponent(raw).replaceAll('\\', '/')}`);
  } catch {
    return undefined;
  }
}

/**
 * A name as wrangler's ignore rules and the file systems of Windows and macOS compare it: without
 * case, and on Windows without trailing dots and spaces.
 */
const comparable = (name: string): string => name.replace(/[. ]+$/, '').toLowerCase();

/** Whether Cloudflare keeps a path (from `requestPath`) to itself: a deployment file, or ignored. */
export function isWithheld(pathname: string, ignored: readonly string[]): boolean {
  // Empty segments too: Vite's file server reads `/_headers/` as `/_headers`.
  const segments = pathname
    .split('/')
    .filter((segment) => segment !== '')
    .map(comparable);
  if (segments.length === 1 && DEPLOYMENT_FILES.includes(segments[0] ?? '')) return true;
  const names = ignored.map(comparable);
  return segments.some((segment) => names.includes(segment));
}

const UPGRADE = 'upgrade-insecure-requests';

/**
 * The rules for a server on plain HTTP: the same, without `upgrade-insecure-requests` in the
 * content security policy. Over HTTP that directive makes WebKit ask for every script of the page
 * on `https://127.0.0.1` (Chromium and Firefox spare loopback addresses), so no page would load
 * there; the deployment is HTTPS only, where it changes nothing for same-origin files.
 */
export function forPlainHttp(rules: HeaderRules): HeaderRules {
  return new Map(
    [...rules].map(([pattern, headers]) => {
      const policy = headers.get('content-security-policy');
      if (policy === undefined) return [pattern, headers];
      const kept = policy
        .split(';')
        .map((directive) => directive.trim())
        .filter((directive) => directive !== '' && directive !== UPGRADE);
      return [pattern, new Map(headers).set('content-security-policy', kept.join('; '))];
    }),
  );
}

/**
 * Sets the rules' headers on every response, and answers withheld paths with 404, as well as
 * targets `requestPath` cannot read, which name no file of the deployment.
 */
export function deploymentMiddleware(
  rules: HeaderRules,
  ignored: readonly string[],
): Connect.NextHandleFunction {
  return (request, response: ServerResponse, next) => {
    const pathname = requestPath(request.url ?? '/');
    for (const [name, value] of headersFor(rules, pathname ?? '/')) {
      response.setHeader(name, value);
    }
    if (pathname === undefined || isWithheld(pathname, ignored)) {
      response.statusCode = 404;
      response.end();
      return;
    }
    next();
  };
}

/**
 * `vite preview` with the built `_headers` and `.assetsignore`, applied as Cloudflare applies them
 * (over plain HTTP see `forPlainHttp`). Without a `_headers` in the build the preview refuses to
 * start rather than serve no policy, and with a `_redirects` too, whose rules it would not apply.
 * Cloudflare sends no CORS headers, so neither does the preview. The dev server is left alone:
 * Vite's dev client needs inline scripts that the policy forbids.
 */
export function deploymentHeaders(): Plugin {
  let outDir = '';
  return {
    name: 'scholion:deployment-headers',
    config(_config, env) {
      return env.isPreview ? { preview: { cors: false } } : undefined;
    },
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    configurePreviewServer(server) {
      const headersFile = path.join(outDir, '_headers');
      if (!existsSync(headersFile)) {
        throw new Error(`${headersFile} is missing: build the app first (pnpm build)`);
      }
      if (existsSync(path.join(outDir, '_redirects'))) {
        throw new Error('_redirects is not applied by the preview yet; teach config/headers.ts');
      }
      const ignoreFile = path.join(outDir, '.assetsignore');
      const ignored = existsSync(ignoreFile)
        ? parseAssetsIgnore(readFileSync(ignoreFile, 'utf8'))
        : [];
      const rules = parseHeaders(readFileSync(headersFile, 'utf8'));
      // Added here, before Vite's own file server, so that every response carries the headers.
      server.middlewares.use(
        deploymentMiddleware(server.config.preview.https ? rules : forPlainHttp(rules), ignored),
      );
    },
  };
}
