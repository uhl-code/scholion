// Reads the lab's public/_headers, so that `vite preview` serves what Cloudflare serves.
import { readFileSync } from 'node:fs';

const HEADER_NAME = /^[A-Za-z0-9-]+$/;

/**
 * The headers of the one rule `/*` of a `_headers` file. The lab needs no other rule; anything
 * else in the file fails here, so that preview and deployment never differ unnoticed.
 */
export function parseLabHeaders(text: string): Record<string, string> {
  const headers: Record<string, string> = {};
  let rule: string | undefined;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    if (!/^\s/.test(raw)) {
      if (rule !== undefined || line !== '/*') {
        throw new Error(`_headers: the lab has one rule, /*, not "${line}"`);
      }
      rule = line;
      continue;
    }
    const colon = line.indexOf(':');
    const name = line.slice(0, Math.max(colon, 0)).trim();
    if (rule === undefined || !HEADER_NAME.test(name)) {
      throw new Error(`_headers: unexpected line "${line}"`);
    }
    if (Object.keys(headers).some((known) => known.toLowerCase() === name.toLowerCase())) {
      throw new Error(`_headers sets ${name} twice`);
    }
    headers[name] = line.slice(colon + 1).trim();
  }
  return headers;
}

export function labHeaders(): Record<string, string> {
  return parseLabHeaders(readFileSync(new URL('../public/_headers', import.meta.url), 'utf8'));
}
