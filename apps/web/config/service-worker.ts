// Makes `/sw.js`, the service worker of the build (src/service-worker/, ADR-0018), once every other
// file has its final content: it carries the list of them with their hashes.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, type Plugin } from 'vite';
import type { Version } from '../src/service-worker/contract.ts';
import { deployedFiles, parseAssetsIgnore } from './addresses.ts';

const SOURCES = fileURLToPath(new URL('../src/service-worker/', import.meta.url));
export const SERVICE_WORKER_FILE = 'sw.js';

const sha256 = (content: string | Uint8Array): Buffer =>
  createHash('sha256').update(content).digest();

/**
 * Every file of the build that an address can reach, with its hash. The version is another one also
 * when only the headers have changed or the service worker itself (`code`): the browser keeps each
 * file with the headers it came with, the security policy among them.
 */
export function builtVersion(outDir: string, code: string): Version {
  const read = (name: string): string => {
    const file = path.join(outDir, name);
    return existsSync(file) ? readFileSync(file, 'utf8') : '';
  };
  const files: Record<string, string> = {};
  for (const file of [...deployedFiles(outDir, parseAssetsIgnore(read('.assetsignore')))].sort()) {
    // The answers for addresses without a file, and the service worker itself.
    if (file.endsWith('/404.html') || file === `/${SERVICE_WORKER_FILE}`) continue;
    // The host redirects the page's file name to its address.
    const address = file === '/index.html' ? '/' : file;
    files[address] = `sha256-${sha256(readFileSync(path.join(outDir, file))).toString('base64')}`;
  }
  const id = sha256(JSON.stringify([files, read('_headers'), code]))
    .toString('hex')
    .slice(0, 16);
  return { id, files };
}

/** The service worker as one script, without its list. */
async function bundle(): Promise<string> {
  const result = await build({
    configFile: false,
    logLevel: 'warn',
    publicDir: false,
    build: {
      write: false,
      rolldownOptions: {
        input: path.join(SOURCES, 'service-worker.ts'),
        output: { format: 'iife' },
      },
    },
  });
  const [chunk, ...others] = [result]
    .flat()
    .flatMap((part) => ('output' in part ? part.output : []));
  if (chunk?.type !== 'chunk' || others.length > 0) {
    throw new Error('the service worker is not one script');
  }
  // The licence notices of the app (notices.ts) would not know of a package in here.
  const foreign = chunk.moduleIds.filter((id) => !path.normalize(id).startsWith(SOURCES));
  if (foreign.length > 0) {
    throw new Error(`the service worker imports only its own files, not ${foreign.join(', ')}`);
  }
  return chunk.code;
}

export function serviceWorker(): Plugin {
  let outDir: string | undefined;
  return {
    name: 'scholion:service-worker',
    apply: 'build',
    configResolved(config) {
      // Tests build in memory (`write: false`): no folder then, or one from an earlier build.
      if (config.build.write) outDir = path.resolve(config.root, config.build.outDir);
    },
    // After everything is on the disk, the files of `public/` included.
    async closeBundle(error) {
      if (error !== undefined || outDir === undefined) return;
      const code = await bundle();
      // The list on a line of its own, as JSON: the tests of the deployment read it there.
      const version = `const __VERSION__ = ${JSON.stringify(builtVersion(outDir, code))};`;
      writeFileSync(path.join(outDir, SERVICE_WORKER_FILE), `${version}\n${code}`);
    },
  };
}
