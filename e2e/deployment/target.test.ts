import { describe, expect, it } from 'vitest';
import {
  appAddresses,
  deploymentOrigin,
  expectedOnDeployment,
  firstScript,
  headerMap,
  parseHsts,
  parseTrace,
  policyDirectives,
  policyHeaders,
  reportGroups,
  stopCommands,
} from './target.ts';

describe('the log of the deployment test', () => {
  it('M00-05c in CI a pull request’s text in the log starts no command', () => {
    const token = '0f5e1c3a-2b4d-4c6e-8f70-1a2b3c4d5e6f';
    expect(stopCommands({ GITHUB_ACTIONS: 'true' }, token)).toBe(`::stop-commands::${token}`);
    expect(stopCommands({}, token)).toBeUndefined();
  });
});

describe('the deployment under test', () => {
  it('M00-15c takes only the https origin of a deployment', () => {
    expect(deploymentOrigin('https://scholion-beta.example.workers.dev')).toBe(
      'https://scholion-beta.example.workers.dev',
    );
    expect(deploymentOrigin('https://pr-7-scholion-beta.example.workers.dev/')).toBe(
      'https://pr-7-scholion-beta.example.workers.dev',
    );
    for (const value of [
      undefined,
      '',
      'scholion-beta.example.workers.dev',
      'http://scholion-beta.example.workers.dev',
      'https://scholion-beta.example.workers.dev/assets/',
      'https://scholion-beta.example.workers.dev/?x=1',
      'https://scholion-beta.example.workers.dev/#top',
      'https://user:secret@scholion-beta.example.workers.dev',
      'https://scholion-beta.example.workers.dev:8443',
      'file:///etc/passwd',
    ]) {
      expect(() => deploymentOrigin(value), String(value)).toThrow(/SCHOLION_DEPLOYMENT_URL/);
    }
  });
});

describe('comparing the deployment with its local model', () => {
  it('M00-15c leaves out the headers each server sets by itself, joins repeated ones', () => {
    const model = policyHeaders([
      { name: 'Content-Type', value: 'text/html' },
      // The model compresses with gzip what is 1024 bytes or longer, Cloudflare with Brotli.
      { name: 'Content-Encoding', value: 'gzip' },
      { name: 'Date', value: 'Sat, 05 Dec 2026 19:44:05 GMT' },
      { name: 'Etag', value: 'W/"188"' },
      { name: 'Keep-Alive', value: 'timeout=5' },
      { name: 'Cache-Control', value: 'no-cache' },
      { name: 'x-content-type-options', value: 'nosniff' },
    ]);
    expect([...model]).toEqual([
      ['cache-control', 'no-cache'],
      ['x-content-type-options', 'nosniff'],
    ]);
    expect(
      headerMap([
        { name: 'NEL', value: '{"max_age":0}' },
        { name: 'nel', value: '{"report_to":"cf-nel"}' },
      ]).get('nel'),
    ).toBe('{"max_age":0}, {"report_to":"cf-nel"}');
  });

  it('M00-15c expects the policy of the model plus upgrade-insecure-requests on the deployment', () => {
    const expected = expectedOnDeployment(
      new Map([
        ['content-security-policy', "default-src 'self'; manifest-src 'self'"],
        ['referrer-policy', 'no-referrer'],
      ]),
    );
    expect(expected.get('content-security-policy')).toBe(
      "default-src 'self'; manifest-src 'self'; upgrade-insecure-requests",
    );
    expect(expected.get('referrer-policy')).toBe('no-referrer');
  });

  it('M00-15c reads directives, HSTS and the trace page', () => {
    const directives = policyDirectives(
      "default-src 'self'; connect-src 'self' https://doi.org;  upgrade-insecure-requests",
    );
    expect(directives.get('connect-src')).toEqual(["'self'", 'https://doi.org']);
    expect(directives.get('upgrade-insecure-requests')).toEqual([]);
    expect(parseHsts('max-age=63072000; includeSubDomains')).toEqual({
      maxAge: 63_072_000,
      includeSubDomains: true,
    });
    expect(parseHsts('max-age=300').includeSubDomains).toBe(false);
    expect(Number.isNaN(parseHsts('includeSubDomains').maxAge)).toBe(true);
    const trace = parseTrace('fl=1\nh=x.workers.dev\nkex=X25519MLKEM768\ntls=TLSv1.3\n');
    expect(trace.get('kex')).toBe('X25519MLKEM768');
    expect(trace.get('tls')).toBe('TLSv1.3');
  });

  it('M00-15c names every report group a response gives an address', () => {
    const headers = new Map([
      [
        'report-to',
        '{"group":"cf-nel","max_age":604800,"endpoints":[{"url":"https://a.example/r"}]}, {"max_age":1,"endpoints":[]}',
      ],
      ['reporting-endpoints', 'csp="https://a.example/csp", nowhere="https://b.example/"'],
    ]);
    expect(reportGroups(headers)).toEqual(['cf-nel', 'default', 'csp', 'nowhere']);
    expect(reportGroups(new Map())).toEqual([]);
  });

  it('M00-15c finds the hashed script of the built page', () => {
    expect(
      firstScript(
        '<head><script type="module" crossorigin src="/assets/index-P2Xu9kJm.js"></script></head>',
      ),
    ).toBe('/assets/index-P2Xu9kJm.js');
    expect(firstScript('<p>no script</p>')).toBeUndefined();
    // A line break would let the name start a workflow command in the CI log.
    expect(firstScript('<script src="/assets/x\n::error::forged\n.js"></script>')).toBeUndefined();
  });

  it('M00-05c takes one address below each path the build hands to the app', () => {
    expect(appAddresses('')).toEqual([]);
    expect(appAddresses('# the app\n/project/* / 200\n  /dev/gallery/*  /  200 \n')).toEqual([
      '/project/deployment-test/deeper',
      '/dev/gallery/deployment-test/deeper',
    ]);
    // As above: nothing but plain names reaches the log.
    expect(appAddresses('/::error::/* / 200\n/old /new 301\n/a%0Ab/* / 200')).toEqual([]);
  });
});
