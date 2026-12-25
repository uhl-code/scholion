// Which file of the build answers which address, as Cloudflare Workers static assets decides it, for
// `vite preview` (headers.ts): the addresses inside the app, which `_redirects` rewrites to the page,
// a missing file, and the files Cloudflare keeps to itself. The answers were compared with
// Cloudflare's own asset worker, which wrangler carries (M00-05c). Only what this app's build uses is
// understood; anything else is refused, so that the tests never see another site than the visitors.
import { readdirSync } from 'node:fs';
import path from 'node:path';

/** Whether a pattern matches a path: `*` stands for any characters, `/` included. */
export function matches(pattern: string, pathname: string): boolean {
  const source = pattern
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${source}$`).test(pathname);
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
  // No browser sends a raw `#`; Vite's file server ends the path there as well.
  const raw = url.split(/[?#]/, 1)[0] ?? '';
  if (raw !== '' && !raw.startsWith('/')) return undefined;
  try {
    return path.posix.normalize(`/${decodeURIComponent(raw)}`);
  } catch {
    return undefined;
  }
}

/**
 * Whether Cloudflare keeps a file or folder of the build to itself: a deployment file, or ignored;
 * without case, as wrangler's ignore rules compare names.
 */
function isWithheld(file: string, ignored: readonly string[]): boolean {
  const segments = file.slice(1).toLowerCase().split('/');
  return (
    (segments.length === 1 && DEPLOYMENT_FILES.includes(segments[0] ?? '')) ||
    ignored.some((name) => segments.includes(name.toLowerCase()))
  );
}

/**
 * The patterns of a `_redirects` file whose addresses are the app's own: `/name/* / 200` answers
 * each of them with the page, without a redirect. The target is `/`, because wrangler drops a rule
 * to `/index.html`, which leads to `/` by itself, as an endless loop.
 */
export function parseRedirects(text: string): string[] {
  const patterns = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'))
    .map((line) => {
      const pattern = /^((?:\/[\w-]+)+\/\*)\s+\/\s+200$/.exec(line)?.[1];
      // Redirects and other targets are not needed yet, so they are refused.
      if (pattern === undefined) {
        throw new Error(`_redirects: only rules like "/name/* / 200" are supported, not "${line}"`);
      }
      // Cloudflare follows a rule even where a file has the address: no script would load any more.
      if (pattern.startsWith('/assets/'))
        throw new Error(`_redirects: ${pattern} hides the assets`);
      return pattern;
    });
  if (new Set(patterns).size < patterns.length) throw new Error('_redirects names a path twice');
  return patterns;
}

/** The page of the app, and the one Cloudflare sends with status 404 (`404-page` in wrangler.jsonc). */
const PAGE = '/index.html';
const NOT_FOUND_PAGE = '/404.html';
/** Where Cloudflare serves the two, and the other spellings, which it redirects there. */
const PAGES = [
  { file: PAGE, address: '/', spellings: [PAGE, '/index'] },
  { file: NOT_FOUND_PAGE, address: '/404', spellings: [NOT_FOUND_PAGE, '/404/'] },
] as const;

/** The files of a build that Cloudflare gets, as absolute paths. */
export function deployedFiles(outDir: string, ignored: readonly string[]): Set<string> {
  const files = new Set<string>();
  const walk = (folder: string): void => {
    for (const entry of readdirSync(path.join(outDir, folder), { withFileTypes: true })) {
      const pathname = folder + entry.name;
      if (isWithheld(pathname, ignored)) continue;
      if (entry.isDirectory()) walk(`${pathname}/`);
      else if (entry.isFile()) files.add(pathname);
    }
  };
  walk('/');
  for (const file of files) {
    // Cloudflare serves every page without its ending, and `index.html` at its folder.
    if (file.endsWith('.html') && file !== PAGE && file !== NOT_FOUND_PAGE) {
      throw new Error(`${file}: the addresses of further pages are not supported yet`);
    }
  }
  return files;
}

export type Answer =
  | { readonly status: 200; readonly file: string }
  | { readonly status: 307; readonly location: string }
  /** With the page for missing files, if the build has one. */
  | { readonly status: 404; readonly file: string | undefined };

/** What Cloudflare answers for a path (from `requestPath`). */
export function answerFor(
  pathname: string | undefined,
  rewrites: readonly string[],
  files: ReadonlySet<string>,
): Answer {
  if (pathname !== undefined) {
    // Before the files, as on Cloudflare.
    if (rewrites.some((pattern) => matches(pattern, pathname))) return { status: 200, file: PAGE };
    for (const { file, address, spellings } of PAGES) {
      if (!files.has(file)) continue;
      if (pathname === address) return { status: 200, file };
      if (spellings.some((spelling) => spelling === pathname)) {
        return { status: 307, location: address };
      }
    }
    if (files.has(pathname)) return { status: 200, file: pathname };
  }
  return { status: 404, file: files.has(NOT_FOUND_PAGE) ? NOT_FOUND_PAGE : undefined };
}
