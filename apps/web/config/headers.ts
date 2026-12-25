// `_headers` as Cloudflare Workers static assets applies it, for `vite preview`: the end-to-end
// tests then run under the policy the beta serves
// (docs/tech/security-privacy-legal.md#headers-and-content-security-policy), and every address gets
// the answer it gets there (addresses.ts). Only what this app's `_headers` uses is understood;
// anything else is refused, so a new rule can never be misread into a weaker policy.
import { existsSync, readFileSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import path from 'node:path';
import type { Connect, Plugin } from 'vite';
import {
  answerFor,
  deployedFiles,
  matches,
  parseAssetsIgnore,
  parseRedirects,
  requestAddress,
} from './addresses.ts';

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
      // Cloudflare also knows host rules and `:placeholder` segments; this app uses neither. It takes
      // one `*` for each rule; more would also make `matches` slow.
      if (!/^\/[^:*]*\*?[^:*]*$/.test(line)) {
        throw new Error(
          `_headers: only path patterns with one * are supported, not ${JSON.stringify(line)}`,
        );
      }
      if (rules.has(line)) throw new Error(`_headers names ${JSON.stringify(line)} twice`);
      current = new Map();
      rules.set(line, current);
      continue;
    }
    // Cloudflare's `! Name` removes a header of an earlier rule; nothing here needs it yet.
    if (line.startsWith('!'))
      throw new Error(`_headers: removing a header is not supported: ${JSON.stringify(line)}`);
    const colon = line.indexOf(':');
    const name = line.slice(0, Math.max(colon, 0)).trim();
    if (current === undefined || !HEADER_NAME.test(name)) {
      throw new Error(`_headers: unexpected line ${JSON.stringify(line)}`);
    }
    // Cloudflare joins repeated headers with a comma; a rule here names each header once.
    if (current.has(name.toLowerCase())) throw new Error(`_headers sets ${name} twice in one rule`);
    current.set(name.toLowerCase(), line.slice(colon + 1).trim());
  }
  return rules;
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

/** What Cloudflare sends with a file for which no rule sets a Cache-Control. */
const DEFAULT_CACHE = 'public, max-age=0, must-revalidate';

/** The built site: its folder, the rules of `_headers` and `_redirects`, the names to keep out. */
export interface Site {
  readonly outDir: string;
  readonly rules: HeaderRules;
  readonly rewrites: readonly string[];
  readonly ignored: readonly string[];
}

/**
 * Sets the rules' headers on every response, sends the redirects and the answers without a file
 * itself, and leaves the files to Vite's file server, under the one name each has in the build.
 */
export function deploymentMiddleware(site: Site): Connect.NextHandleFunction {
  return (request, response: ServerResponse, next) => {
    const address = requestAddress(request.url ?? '/');
    const headers = headersFor(site.rules, address?.pathname ?? '/');
    for (const [name, value] of headers) response.setHeader(name, value);
    if (address === undefined) {
      response.statusCode = 404;
      response.end();
      return;
    }
    // Read for each request, because a new build may have replaced the files.
    const files = deployedFiles(site.outDir, site.ignored);
    const answer = answerFor(address.pathname, site.rewrites, files);
    // Vite's file server would answer any method with the file.
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.statusCode = answer.status === 404 && answer.file === undefined ? 404 : 405;
      response.end();
      return;
    }
    if (answer.status === 307) {
      response.statusCode = 307;
      response.setHeader('location', answer.location + address.search);
      response.end();
      return;
    }
    if (answer.file !== undefined && !headers.has('cache-control')) {
      response.setHeader('cache-control', DEFAULT_CACHE);
    }
    if (answer.status === 200) {
      request.url = answer.file + address.search;
      next();
      return;
    }
    response.statusCode = 404;
    if (answer.file === undefined) {
      response.end();
      return;
    }
    const page = readFileSync(path.join(site.outDir, answer.file));
    response.setHeader('content-type', 'text/html; charset=utf-8');
    response.setHeader('content-length', page.length);
    response.end(request.method === 'HEAD' ? undefined : page);
  };
}

/**
 * `vite preview` with the built `_headers`, `_redirects` and `.assetsignore`, applied as Cloudflare
 * applies them (over plain HTTP see `forPlainHttp`). Without a `_headers` in the build the preview
 * refuses to start rather than serve no policy. Cloudflare sends no CORS headers, so neither does
 * the preview. The dev server is left alone: Vite's dev client needs inline scripts that the policy
 * forbids, and it answers every address with the page.
 */
export function deploymentHeaders(): Plugin {
  let outDir = '';
  return {
    name: 'scholion:deployment-headers',
    config(_config, env) {
      // `mpa`: Vite would answer a missing file with index.html otherwise.
      return env.isPreview ? { appType: 'mpa', preview: { cors: false } } : undefined;
    },
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    configurePreviewServer(server) {
      const read = (name: string): string | undefined => {
        const file = path.join(outDir, name);
        return existsSync(file) ? readFileSync(file, 'utf8') : undefined;
      };
      const headers = read('_headers');
      if (headers === undefined) {
        throw new Error(`${outDir}/_headers is missing: build the app first (pnpm build)`);
      }
      const rules = parseHeaders(headers);
      const site: Site = {
        outDir,
        rules: server.config.preview.https ? rules : forPlainHttp(rules),
        rewrites: parseRedirects(read('_redirects') ?? ''),
        ignored: parseAssetsIgnore(read('.assetsignore') ?? ''),
      };
      // A build this reader does not understand stops the start, not the first request.
      deployedFiles(outDir, site.ignored);
      // Added here, before Vite's own file server, so that every response carries the headers.
      server.middlewares.use(deploymentMiddleware(site));
    },
  };
}
