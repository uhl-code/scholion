// The deployed spike lab (M00-15e): its headers keep the app's policy where the lab needs the same,
// and are stricter everywhere else; `vite preview` serves them too; the Worker uploads only the
// built lab and keeps no logs.
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import type { UserConfig } from 'vite';
import { describe, expect, it } from 'vitest';
import viteConfig from '../vite.config.ts';
import { labHeaders, parseLabHeaders } from './headers.ts';

const read = (relative: string): string => readFileSync(new URL(relative, import.meta.url), 'utf8');

/** The headers in the code block of the app's policy, continuation lines joined. */
function appPolicy(): Map<string, string> {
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

const directives = (policy: string | undefined): string[] =>
  (policy ?? '')
    .split(';')
    .map((directive) => directive.trim().replace(/\s+/g, ' '))
    .filter((directive) => directive !== '');

const headers = labHeaders();
const app = appPolicy();

describe('the headers of the deployed lab', () => {
  it('M00-15e every response carries these headers and no others', () => {
    expect(Object.keys(headers)).toEqual([
      'Content-Security-Policy',
      'Referrer-Policy',
      'Permissions-Policy',
      'X-Content-Type-Options',
      'Cross-Origin-Opener-Policy',
      'Cross-Origin-Embedder-Policy',
      'Cross-Origin-Resource-Policy',
      'Strict-Transport-Security',
      'NEL',
      'X-Robots-Tag',
    ]);
  });

  it('M00-15e the headers the app specifies carry the app’s values, HSTS without preload as on the beta', () => {
    for (const name of [
      'Referrer-Policy',
      'Permissions-Policy',
      'X-Content-Type-Options',
      'Cross-Origin-Opener-Policy',
      'Cross-Origin-Resource-Policy',
      // Without it Cloudflare adds its own NEL and Report-To on workers.dev (M00-15c).
      'NEL',
    ]) {
      expect(app.get(name), name).toBeDefined();
      expect(headers[name], name).toBe(app.get(name));
    }
    expect(directives(headers['Strict-Transport-Security'])).toEqual(
      directives(app.get('Strict-Transport-Security')).filter((part) => part !== 'preload'),
    );
  });

  it('M00-15e the content security policy allows the lab’s own files and nothing else, Trusted Types enforced', () => {
    const policy = directives(headers['Content-Security-Policy']);
    expect(policy).toEqual([
      "default-src 'none'",
      "script-src 'self' 'wasm-unsafe-eval'",
      "style-src 'self'",
      "img-src 'self' data:",
      "font-src 'self'",
      "connect-src 'self'",
      "worker-src 'self'",
      "base-uri 'none'",
      "form-action 'none'",
      "frame-ancestors 'none'",
      'upgrade-insecure-requests',
      "require-trusted-types-for 'script'",
      'trusted-types lab-worker',
    ]);
    // No other host, no inline code, no blob: anywhere.
    const sources = policy.flatMap((directive) => directive.split(' ').slice(1));
    expect(new Set(sources)).toEqual(
      new Set(["'none'", "'self'", "'wasm-unsafe-eval'", 'data:', "'script'", 'lab-worker']),
    );
  });

  it('M00-15e the lab is cross-origin isolated, for timers of microseconds, and kept out of search engines', () => {
    expect(headers['Cross-Origin-Opener-Policy']).toBe('same-origin');
    expect(headers['Cross-Origin-Embedder-Policy']).toBe('require-corp');
    expect(headers['X-Robots-Tag']).toBe('noindex, nofollow');
  });

  it('M00-15e vite preview serves the same headers, the dev server only the isolating pair', () => {
    const config: UserConfig = viteConfig;
    // Over plain HTTP on loopback, upgrade-insecure-requests would have WebKit ask for https://.
    // no-store: Vite answers a revalidation without any of these headers (M00-09a).
    expect(config.preview?.headers).toEqual({
      ...headers,
      'Cache-Control': 'no-store',
      'Content-Security-Policy': directives(headers['Content-Security-Policy'])
        .filter((directive) => directive !== 'upgrade-insecure-requests')
        .join('; '),
    });
    expect(config.server?.headers).toEqual({
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    });
  });

  it('M00-15e the reader of _headers takes the one rule /* and refuses anything else', () => {
    expect(parseLabHeaders('# note\n/*\n  A: b: c\n')).toEqual({ A: 'b: c' });
    expect(() => parseLabHeaders('/*\n  A: 1\n/assets/*\n  B: 2\n')).toThrow(/one rule/);
    expect(() => parseLabHeaders('/assets/*\n  B: 2\n')).toThrow(/one rule/);
    expect(() => parseLabHeaders('/*\n  A: 1\n  a: 2\n')).toThrow(/twice/);
    expect(() => parseLabHeaders('  A: 1\n')).toThrow(/unexpected/);
    expect(() => parseLabHeaders('/*\n  ! A\n')).toThrow(/unexpected/);
  });
});

describe('the lab Worker', () => {
  it('M00-15e serves only the built lab, without previews, metrics or request logs', () => {
    // TypeScript's reader of JSON with comments, as tsconfig files use it; it returns `any`.
    const parsed: { config?: unknown; error?: unknown } = ts.parseConfigFileTextToJson(
      'wrangler.jsonc',
      read('../wrangler.jsonc'),
    );
    expect(parsed.error).toBeUndefined();
    expect(parsed.config).toEqual({
      $schema: './node_modules/wrangler/config-schema.json',
      name: 'scholion-lab',
      compatibility_date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) as unknown,
      workers_dev: true,
      preview_urls: false,
      send_metrics: false,
      observability: { enabled: false },
      assets: { directory: './dist', not_found_handling: 'none' },
    });
  });
});
