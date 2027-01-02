// The licence texts of everything from npm that ends up in the build, as a file next to the app
// (docs/tech/security-privacy-legal.md, "Third-party notices"; M00-05b). Whatever cannot be traced
// to its package stops the build, so that no licence goes missing unnoticed.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import loroCrates from '@scholion/core/loro-crates.json' with { type: 'json' };
import { type Plugin, preprocessCSS, type ResolvedConfig, type Rolldown } from 'vite';
import { z } from 'zod';

export const NOTICES_FILE = 'third-party-notices.txt';

const manifestSchema = z.object({ name: z.string(), version: z.string(), license: z.string() });

/**
 * Copyright lines that a package's own licence file leaves out, for exactly this version: an update
 * stops the build until someone has compared the line with the font again.
 */
const COPYRIGHT: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  // From the name table of the font files.
  '@fontsource-variable/source-serif-4': {
    '5.3.2':
      "© 2014 - 2021 Adobe Systems Incorporated (http://www.adobe.com/), with Reserved Font Name 'Source'.",
  },
  // From LICENSE.txt of the project the font comes from (github.com/IBM/plex).
  '@fontsource/ibm-plex-mono': {
    '5.3.2': 'Copyright © 2017 IBM Corp. with Reserved Font Name "Plex"',
  },
};

/** Vite's licence file goes on with those of its own tools, which never reach the build. */
const VITE_TOOLS = '# Licenses of bundled dependencies';

/** The libraries compiled into a package, which bring no packages of their own (M01-01). */
const COMPILED_IN: Readonly<Record<string, typeof loroCrates>> = {
  [loroCrates.package]: loroCrates,
};

interface Notice {
  readonly name: string;
  readonly version: string;
  readonly licence: string;
  readonly text: string;
}

/** The folder of the npm package a file belongs to; none for the repository's own files. */
export function packageFolder(file: string): string | undefined {
  // The innermost one: pnpm's store has `node_modules/.pnpm/<id>/node_modules/<name>/…`.
  return /^.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/@.][^\\/]*(?=[\\/])/.exec(file)?.[0];
}

function readNotice(folder: string): Notice {
  const { name, version, license } = manifestSchema.parse(
    JSON.parse(readFileSync(path.join(folder, 'package.json'), 'utf8')),
  );
  const texts = readdirSync(folder)
    .filter((file) => /^(?:licen[cs]e|copying|notice)(?:[.-]|$)/i.test(file))
    .sort()
    .map((file) => readFileSync(path.join(folder, file), 'utf8'))
    .map((text) => (name === 'vite' ? (text.split(VITE_TOOLS)[0] ?? '') : text).trim());
  if (texts.length === 0) {
    throw new Error(
      `${name}@${version} is in the build but brings no licence text. Add it in apps/web/config/notices.ts.`,
    );
  }
  const copyright = COPYRIGHT[name];
  const line = copyright?.[version];
  if (copyright !== undefined && line === undefined) {
    throw new Error(
      `${name} is now ${version}: compare its copyright line and update apps/web/config/notices.ts.`,
    );
  }
  return {
    name,
    version,
    licence: license,
    text: [...(line === undefined ? [] : [line]), ...texts, ...compiledIn(name, version)].join(
      '\n\n',
    ),
  };
}

/** The notices of the libraries inside a package, with the place where their source is. */
function compiledIn(name: string, version: string): string[] {
  const list = COMPILED_IN[name];
  if (list === undefined) return [];
  if (list.version !== version) {
    throw new Error(
      `${name} is now ${version}: run \`pnpm licenses:loro\` for the libraries compiled into it.`,
    );
  }
  return list.crates.map((crate) => {
    const title = `In ${name}: ${crate.name} ${crate.version} (${crate.licence})`;
    return `${title}\n${'-'.repeat(title.length)}\n\n${crate.source}\n\n${crate.text}`;
  });
}

/** The text of the file for all npm packages that `files` belong to, in alphabetical order. */
export function thirdPartyNotices(files: Iterable<string>): string {
  const folders = new Set<string>();
  for (const file of files) {
    const folder = packageFolder(file);
    if (folder !== undefined) folders.add(folder);
  }
  // The same version can be reached through the folders of several packages.
  const notices = new Map(
    [...folders].map((folder) => {
      const notice = readNotice(folder);
      return [`${notice.name}@${notice.version}`, notice] as const;
    }),
  );
  return [...notices.values()]
    .sort((a, b) => (`${a.name}@${a.version}` < `${b.name}@${b.version}` ? -1 : 1))
    .map(({ name, version, licence, text }) => {
      const title = `${name} ${version} (${licence})`;
      return `${title}\n${'='.repeat(title.length)}\n\n${text}\n`;
    })
    .join('\n\n');
}

const vite = createRequire(import.meta.url).resolve('vite/package.json');
/** Code the build tools add themselves, by the start of its module ID. */
const TOOLS: Readonly<Record<string, string>> = {
  'vite/': vite,
  'rolldown/': createRequire(vite).resolve('rolldown/package.json'),
};

/** The file a module comes from, without the marks Rollup and Vite add to its ID. */
function moduleFile(id: string): string {
  const file = id.replace(/^\0/, '').replace(/\?.*$/, '');
  if (existsSync(file)) return file;
  const tool = Object.entries(TOOLS).find(([prefix]) => file.startsWith(prefix))?.[1];
  if (tool === undefined) throw new Error(`Where does the module "${id}" come from?`);
  return tool;
}

/**
 * Writes the notices of a production build. Vite builds every worker on its own and inlines the
 * stylesheets named in `@import`, so both are recorded on their way into the build. Tailwind inlines
 * them too, before Vite sees them and without a trace, so every stylesheet goes through Vite's own
 * steps once before Tailwind gets it, only for the record.
 */
export function notices(): Plugin {
  let config: ResolvedConfig | undefined;
  const files = new Set<string>();
  const workerOutput = new Set<string>();

  const record = (bundle: Rolldown.OutputBundle): void => {
    for (const output of Object.values(bundle)) {
      if (output.type === 'chunk') {
        for (const id of output.moduleIds) files.add(moduleFile(id));
      } else if (output.originalFileNames.length > 0) {
        // Fonts, images and WebAssembly that a stylesheet or a module names, relative to the root.
        for (const file of output.originalFileNames)
          files.add(path.resolve(config?.root ?? '', file));
      } else if (/\.(?:m?js|wasm)$/.test(output.fileName) && !workerOutput.has(output.fileName)) {
        throw new Error(`Where does ${output.fileName} in the build come from?`);
      }
    }
  };

  return {
    name: 'scholion:notices',
    apply: 'build',
    config: () => ({
      css: {
        postcss: {
          plugins: [
            {
              postcssPlugin: 'scholion:notices',
              OnceExit(sheet) {
                // Tailwind loads such a module itself and writes its CSS without a trace.
                sheet.walkAtRules(/^(?:plugin|config)$/, (rule) => {
                  throw rule.error(
                    `@${rule.name} brings styles that cannot be traced to their package: add its notice in apps/web/config/notices.ts first.`,
                  );
                });
                sheet.walk(({ source }) => {
                  const file = source?.input.file;
                  if (file !== undefined) files.add(file);
                });
              },
            },
          ],
        },
      },
      worker: {
        plugins: () => [
          {
            name: 'scholion:notices-worker',
            generateBundle(_, bundle) {
              record(bundle);
              for (const fileName of Object.keys(bundle)) workerOutput.add(fileName);
            },
          },
        ],
      },
    }),
    configResolved(resolved) {
      config = resolved;
    },
    transform: {
      // Before Tailwind, whatever the order of the plugins.
      order: 'pre',
      // What Tailwind takes, `?inline` included; the others are JavaScript by now.
      filter: {
        id: { include: /\.css(?:\?.*)?$/, exclude: /[?&](?:raw|url|worker|sharedworker)\b/ },
      },
      async handler(code, id) {
        if (config !== undefined) await preprocessCSS(code, id, config);
        return null;
      },
    },
    generateBundle(_, bundle) {
      record(bundle);
      const source = thirdPartyNotices(files);
      if (source !== '') this.emitFile({ type: 'asset', fileName: NOTICES_FILE, source });
    },
  };
}
