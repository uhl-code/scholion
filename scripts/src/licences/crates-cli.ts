// `pnpm licenses:loro`: writes packages/core/loro-crates.json, the Rust libraries inside the
// installed version of loro-crdt with their licences. Needs Rust's `cargo` and the network
// (crates.io). `cargo metadata` resolves and downloads, it builds nothing; cargo is started outside the
// downloaded folders, because it would run what a `.cargo/config.toml` in its folder names.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { REPO_ROOT } from '../workspace.ts';
import { crateExpression, CRATES_FILE, type CrateList, cratesNamedIn, LORO } from './crates.ts';

/**
 * The crate that holds Loro itself. The thin layer around it for JavaScript is not published as a
 * crate; what it needs from others (`wasm-bindgen`, `js-sys`) comes with the feature `wasm`.
 */
const CORE = 'loro-internal';
const FEATURES = 'wasm,counter,jsonpath,logging,low-memory,compact-map';
const TARGET = 'wasm32-unknown-unknown';

const metadata = z.object({
  packages: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      version: z.string(),
      license: z.string(),
      authors: z.array(z.string()),
      manifest_path: z.string(),
      targets: z.array(z.object({ kind: z.array(z.string()) })),
    }),
  ),
  resolve: z.object({
    root: z.string(),
    nodes: z.array(
      z.object({
        id: z.string(),
        deps: z.array(
          z.object({
            pkg: z.string(),
            dep_kinds: z.array(z.object({ kind: z.string().nullable() })),
          }),
        ),
      }),
    ),
  }),
});
type Crate = z.infer<typeof metadata>['packages'][number];

const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

/** Every program in Rust contains parts of it; the Unicode tables in it are under Unicode-3.0. */
const standardLibrary = (rustc: string, unicodeLicence: string): CrateList['crates'][number] => ({
  name: 'rust-standard-library',
  version: rustc,
  licence: '(MIT OR Apache-2.0) AND Unicode-3.0',
  source: 'https://github.com/rust-lang/rust',
  text: [
    'Copyright (c) The Rust Project Developers (see https://thanks.rust-lang.org)',
    MIT,
    'The tables of Unicode in it:',
    unicodeLicence,
  ].join('\n\n'),
});

function run(program: string, args: readonly string[], cwd: string): string {
  const { status, error, stdout, stderr } = spawnSync(program, args, {
    ...{ cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  });
  if (error !== undefined) throw new Error(`${program} did not start: ${error.message}`);
  if (status !== 0) throw new Error(`${program} ${args.join(' ')} failed:\n${stderr}`);
  return stdout;
}

const loro = path.join(REPO_ROOT, 'packages/core/node_modules', LORO);
const { version } = z
  .object({ version: z.string() })
  .parse(JSON.parse(readFileSync(path.join(loro, 'package.json'), 'utf8')));
const wasm = readFileSync(path.join(loro, 'web/loro_wasm_bg.wasm'));

const folder = mkdtempSync(path.join(tmpdir(), 'scholion-crates-'));
try {
  const crates = await readCrates();
  const listed = new Set(crates.map((crate) => `${crate.name}@${crate.version}`));
  const missing = cratesNamedIn(wasm).filter((id) => !listed.has(id));
  if (missing.length > 0) {
    throw new Error(`The WebAssembly names what the list lacks: ${missing.join(', ')}`);
  }
  const list: CrateList = { package: LORO, version, crates };
  writeFileSync(path.join(REPO_ROOT, CRATES_FILE), `${JSON.stringify(list, null, 2)}\n`);
  console.log(`Loro ${version}: wrote ${String(crates.length)} Rust libraries to ${CRATES_FILE}`);
} finally {
  rmSync(folder, { recursive: true });
}

async function readCrates(): Promise<CrateList['crates']> {
  const archive = `${CORE}-${version}.crate`;
  const response = await fetch(`https://static.crates.io/crates/${CORE}/${archive}`);
  if (!response.ok) throw new Error(`crates.io has no ${CORE} ${version} (${response.statusText})`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (createHash('sha256').update(bytes).digest('hex') !== (await publishedChecksum())) {
    throw new Error(`${archive} is not what the index of crates.io names.`);
  }
  writeFileSync(path.join(folder, archive), bytes);
  run('tar', ['-xzf', archive], folder);
  const { packages, resolve } = metadata.parse(
    JSON.parse(
      run(
        'cargo',
        [
          ...['metadata', '--locked', '--format-version', '1'],
          ...['--filter-platform', TARGET, '--features', FEATURES],
          ...['--manifest-path', path.join(folder, `${CORE}-${version}`, 'Cargo.toml')],
        ],
        REPO_ROOT,
      ),
    ),
  );

  const byId = new Map(packages.map((crate) => [crate.id, crate]));
  const dependencies = new Map(
    resolve.nodes.map(({ id, deps }) => [
      id,
      // Build scripts and tests need others, and macros end with the compiler.
      deps.filter(({ dep_kinds }) => dep_kinds.some(({ kind }) => kind === null)),
    ]),
  );
  const reached = new Set<Crate>();
  const open = [resolve.root];
  for (let id = open.pop(); id !== undefined; id = open.pop()) {
    const crate = byId.get(id);
    if (crate === undefined) throw new Error(`cargo names no package ${id}`);
    if (reached.has(crate) || crate.targets.some(({ kind }) => kind.includes('proc-macro'))) {
      continue;
    }
    reached.add(crate);
    open.push(...(dependencies.get(id) ?? []).map(({ pkg }) => pkg));
  }

  const crates = [...reached].map((crate) => ({
    name: crate.name,
    version: crate.version,
    licence: crateExpression(crate.license),
    source: `https://crates.io/crates/${crate.name}/${crate.version}`,
    text: licenceText(crate),
  }));
  const unicode = [...reached].find(({ name }) => name === 'unicode-ident');
  if (unicode === undefined) throw new Error('Where is the text of Unicode-3.0 now?');
  const rustc = /\/rustc\/([0-9a-f]{40})\//.exec(wasm.toString('latin1'))?.[1];
  if (rustc === undefined) throw new Error('The WebAssembly does not name its compiler.');
  const unicodeFile = path.join(path.dirname(unicode.manifest_path), 'LICENSE-UNICODE');
  return [
    ...crates,
    standardLibrary(`of rustc ${rustc.slice(0, 9)}`, readFileSync(unicodeFile, 'utf8').trim()),
  ].sort((a, b) => (`${a.name}@${a.version}` < `${b.name}@${b.version}` ? -1 : 1));
}

/** The index has one line for each version of a crate. */
async function publishedChecksum(): Promise<string | undefined> {
  const place = `${CORE.slice(0, 2)}/${CORE.slice(2, 4)}/${CORE}`;
  const response = await fetch(`https://index.crates.io/${place}`);
  if (!response.ok) throw new Error(`The index has no ${CORE} (${response.statusText})`);
  const entry = z.object({ vers: z.string(), cksum: z.string() });
  return (await response.text())
    .split('\n')
    .filter(Boolean)
    .map((line) => entry.parse(JSON.parse(line)))
    .find(({ vers }) => vers === version)?.cksum;
}

/** The licence texts a crate brings, or that of MIT with the authors it names. */
function licenceText({ name, version, license, authors, manifest_path }: Crate): string {
  const folder = path.dirname(manifest_path);
  const files = readdirSync(folder)
    .filter((file) => /^(?:(?:un)?licen[cs]e|copying|copyright|notice)(?:[.-]|$)/i.test(file))
    .sort();
  // Where there is a choice, the short text is enough.
  const short = files.filter((file) => !/apache|unlicense/i.test(file));
  const chosen = short.length > 0 ? short : files;
  if (chosen.length > 0) {
    return chosen.map((file) => readFileSync(path.join(folder, file), 'utf8').trim()).join('\n\n');
  }
  const holders = authors.map((author) => author.replace(/\s*<[^>]*>/, '')).join(', ');
  if (!/\bMIT\b/.test(license) || holders === '') {
    throw new Error(`${name}@${version} brings no licence text and is not under MIT.`);
  }
  return `Copyright (c) ${holders}\n\n${MIT}`;
}
