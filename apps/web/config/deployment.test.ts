// The deployment configuration (docs/tech/platforms-release.md#web-app-pwa): the headers Cloudflare
// serves are the policy of docs/tech/security-privacy-legal.md, read from the spec itself, with the
// two deliberate steps on the way there; cache rules; nothing but the built app is uploaded; and
// wrangler sends no metrics and Cloudflare keeps no request logs.
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { matches, parseRedirects } from './addresses.ts';
import { parseHeaders } from './headers.ts';

const read = (relative: string): string => readFileSync(new URL(relative, import.meta.url), 'utf8');

/** The headers in the code block of the spec's section, continuation lines joined. */
function specHeaders(): Map<string, string> {
  const spec = read('../../../docs/tech/security-privacy-legal.md');
  const section = spec.slice(spec.indexOf('## Headers and Content Security Policy'));
  const block = /```\n([\s\S]*?)```/.exec(section)?.[1] ?? '';
  const headers = new Map<string, string>();
  let name = '';
  for (const line of block.split('\n')) {
    if (line.trim() === '') continue;
    const header = /^([A-Za-z-]+):\s*(.*)$/.exec(line);
    if (header?.[1] !== undefined) {
      name = header[1];
      headers.set(name, header[2] ?? '');
    } else {
      headers.set(name, `${headers.get(name) ?? ''} ${line.trim()}`.trim());
    }
  }
  return headers;
}

/** Directives of a policy, in order, without empty ones or extra spaces. */
function directives(policy: string | undefined): string[] {
  return (policy ?? '')
    .split(';')
    .map((directive) => directive.trim().replace(/\s+/g, ' '))
    .filter((directive) => directive !== '');
}

const TRUSTED_TYPES = "require-trusted-types-for 'script'";
const rules = parseHeaders(read('../public/_headers'));
const everywhere = rules.get('/*') ?? new Map<string, string>();
/** A header of every response; the parser keeps names in lower case. */
const served = (name: string): string | undefined => everywhere.get(name.toLowerCase());
const spec = specHeaders();

describe('the headers of the deployed app', () => {
  it('M00-15, ENC-09 every response carries the policy of security-privacy-legal.md', () => {
    expect([...spec.keys()]).toEqual([
      'Content-Security-Policy',
      'Referrer-Policy',
      'Permissions-Policy',
      'X-Content-Type-Options',
      'Cross-Origin-Opener-Policy',
      'Cross-Origin-Resource-Policy',
      'Strict-Transport-Security',
      // Without it Cloudflare adds its own NEL and Report-To on workers.dev (M00-15c).
      'NEL',
    ]);
    for (const [name, value] of spec) {
      if (name === 'Content-Security-Policy' || name === 'Strict-Transport-Security') continue;
      expect(served(name), name).toBe(value);
    }
    expect([...everywhere.keys()].sort()).toEqual(
      [...spec.keys(), 'Content-Security-Policy-Report-Only']
        .map((name) => name.toLowerCase())
        .sort(),
    );
  });

  it('M00-15 the content security policy is the specified one, Trusted Types reporting only until M12', () => {
    const specified = directives(spec.get('Content-Security-Policy'));
    expect(specified).toContain(TRUSTED_TYPES);
    expect(directives(served('Content-Security-Policy'))).toEqual(
      specified.filter((directive) => directive !== TRUSTED_TYPES),
    );
    // A report group without an address: the reports stay in the browser's console, nothing is
    // sent, and WebKit, which ignores a report-only policy without report-to, reads it too.
    expect(served('Content-Security-Policy-Report-Only')).toBe(
      `${TRUSTED_TYPES}; report-to nowhere`,
    );
    for (const headers of rules.values()) {
      expect(headers.has('reporting-endpoints'), 'no address for any report group').toBe(false);
      expect(headers.has('report-to')).toBe(false);
    }
  });

  it('M00-15, ENC-09 HSTS holds for two years, preloaded only once the own domain exists', () => {
    const specified = directives(spec.get('Strict-Transport-Security'));
    expect(specified).toContain('preload');
    expect(directives(served('Strict-Transport-Security'))).toEqual(
      specified.filter((directive) => directive !== 'preload'),
    );
  });

  it('M00-15 hashed assets are cached for good, the page and the service worker always checked', () => {
    expect(rules.get('/assets/*')?.get('cache-control')).toBe(
      'public, max-age=31536000, immutable',
    );
    for (const path of ['/', '/index.html', '/sw.js']) {
      expect(rules.get(path)?.get('cache-control'), path).toBe('no-cache');
    }
    // A Cache-Control for every path would be joined with the ones above.
    expect(everywhere.has('cache-control')).toBe(false);
  });
});

describe('the addresses inside the app', () => {
  const patterns = parseRedirects(read('../public/_redirects'));

  it('M00-05d the host answers every address of the router with the page', () => {
    const paths = [...read('../src/routes.ts').matchAll(/\bpath: '([^']+)'/g)].map(
      ([, address]) => address ?? '',
    );
    expect(paths).toContain('/project/$projectId');
    for (const address of paths.filter((path) => path !== '/')) {
      const sample = address.replaceAll(/\$\w*/g, 'x');
      expect(
        patterns.filter((pattern) => matches(pattern, sample)),
        address,
      ).toHaveLength(1);
    }
  });

  it('M00-05d the page is checked with the server at every one of them, like the page at /', () => {
    for (const pattern of patterns) {
      expect(rules.get(pattern)?.get('cache-control'), pattern).toBe('no-cache');
    }
  });
});

describe('what is deployed', () => {
  it('M00-15 the Vite manifest stays out of the deployment', () => {
    const ignored = read('../public/.assetsignore')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('#'));
    expect(ignored).toEqual(['.vite']);
  });

  it('M00-15 the Worker serves only the built files, without metrics or request logs', () => {
    // TypeScript's reader of JSON with comments, as tsconfig files use it; it returns `any`.
    const parsed: { config?: unknown; error?: unknown } = ts.parseConfigFileTextToJson(
      'wrangler.jsonc',
      read('../wrangler.jsonc'),
    );
    expect(parsed.error).toBeUndefined();
    expect(parsed.config).toEqual({
      $schema: './node_modules/wrangler/config-schema.json',
      name: 'scholion-beta',
      compatibility_date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) as unknown,
      workers_dev: true,
      preview_urls: true,
      send_metrics: false,
      observability: { enabled: false },
      assets: { directory: './dist', not_found_handling: '404-page' },
    });
  });
});
