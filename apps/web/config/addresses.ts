// Which file of the build answers which address, as Cloudflare Workers static assets decides it, for
// `vite preview` (headers.ts): the addresses inside the app, which `_redirects` rewrites to the page,
// a missing file, and the files Cloudflare keeps to itself. The answers were compared with
// Cloudflare's own asset worker, which wrangler carries (M00-05c). Only what this app's build uses is
// understood; anything else is refused, so that the tests never see another site than the visitors.
// The messages quote what they refuse as JSON: in CI the files are a pull request's, and no line break
// of theirs belongs into the log.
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
      throw new Error(`.assetsignore: only plain names are supported, not ${JSON.stringify(name)}`);
    }
  }
  return names;
}

/** Files that configure the deployment and are never served. */
const DEPLOYMENT_FILES = ['_headers', '_redirects', '.assetsignore'];

/**
 * The address a request names, as Cloudflare reads it: `.` and `..` resolved, everything else still
 * encoded; undefined for a target that is not a path (such as `http://host/…`).
 */
export function requestAddress(target: string): URL | undefined {
  // Not as a relative address, or `//name` would be a host.
  return target.startsWith('/') ? (URL.parse(`http://localhost${target}`) ?? undefined) : undefined;
}

/** A path decoded name by name, without repeated slashes; what does not decode stays as it is. */
function decodePath(pathname: string): string {
  return pathname
    .split('/')
    .map((name) => {
      try {
        return decodeURIComponent(name);
      } catch {
        return name;
      }
    })
    .join('/')
    .replace(/\/+/g, '/');
}

const encodePath = (pathname: string): string =>
  pathname.split('/').map(encodeURIComponent).join('/');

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
        throw new Error(
          `_redirects: only rules like "/name/* / 200" are supported, not ${JSON.stringify(line)}`,
        );
      }
      // Cloudflare follows a rule even where a file has the address: no script would load any more.
      if (pattern.startsWith('/assets/'))
        throw new Error(`_redirects: ${pattern} hides the assets`);
      return pattern;
    });
  if (new Set(patterns).size < patterns.length) throw new Error('_redirects names a path twice');
  return patterns;
}

/** The page of the app, which Cloudflare serves at `/`. */
const PAGE = '/index.html';
/** The page for missing files (`404-page` in wrangler.jsonc): the nearest one above the address. */
const NOT_FOUND_PAGE = '/404.html';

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
    // One spelling in the address, in the log and for Vite's file server.
    if (!/^[\w./-]+$/.test(file)) {
      throw new Error(`only plain file names are supported, not ${JSON.stringify(file)}`);
    }
    // More pages would work by the same rules; the tests compare only these with Cloudflare.
    if (file.endsWith('.html') && file !== PAGE && !file.endsWith(NOT_FOUND_PAGE)) {
      throw new Error(`the addresses of further pages are not supported: ${file}`);
    }
  }
  return files;
}

/** Cloudflare serves a page without its ending and redirects these other spellings there. */
function otherSpellings(files: ReadonlySet<string>): Map<string, string> {
  const others = new Map<string, string>();
  for (const file of files) {
    if (!file.endsWith('.html')) continue;
    const address = file.slice(0, -'.html'.length);
    for (const ending of ['.html', '/', '/index', '/index.html']) {
      others.set(address + ending, address);
    }
  }
  if (files.has(PAGE)) for (const name of ['/index', PAGE]) others.set(name, '/');
  return others;
}

function nearestNotFoundPage(pathname: string, files: ReadonlySet<string>): string | undefined {
  for (let folder = pathname; folder !== '';) {
    folder = folder.slice(0, folder.lastIndexOf('/'));
    if (files.has(folder + NOT_FOUND_PAGE)) return folder + NOT_FOUND_PAGE;
  }
  return undefined;
}

export type Answer =
  | { readonly status: 200; readonly file: string }
  | { readonly status: 307; readonly location: string }
  /** With the page for missing files, if the build has one. */
  | { readonly status: 404; readonly file: string | undefined };

/** What Cloudflare answers for the path of an address (from `requestAddress`). */
export function answerFor(
  pathname: string,
  rewrites: readonly string[],
  files: ReadonlySet<string>,
): Answer {
  // Before the files, as on Cloudflare, and for the path as it was sent.
  if (rewrites.some((pattern) => matches(pattern, pathname))) return { status: 200, file: PAGE };
  const decoded = decodePath(pathname);
  const location = otherSpellings(files).get(decoded);
  if (location !== undefined) return { status: 307, location };

  const found = [decoded, decoded === '/' ? PAGE : `${decoded}.html`].find((file) =>
    files.has(file),
  );
  const missing = nearestNotFoundPage(decoded, files);
  // Every file has one spelling, and so has the address of a missing one if a page answers there.
  const canonical = encodePath(decoded);
  if ((found ?? missing) !== undefined && canonical !== pathname) {
    return { status: 307, location: canonical };
  }
  return found === undefined ? { status: 404, file: missing } : { status: 200, file: found };
}
