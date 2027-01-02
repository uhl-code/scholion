# Architecture

## Constraints that shape everything

- **Local-first, no backend.** All logic runs on the user's device. The only network traffic is loading/updating the static app, and features the user explicitly enables (metadata lookup, sync providers, optional AI providers).
- **Every platform from one codebase.** A web app (PWA) is the product; desktop and mobile apps are shells around the same build.
- **Data safety above all.** Conflict-free merging across devices and sync tools, full history, crash-safe writes, open formats.
- **Production quality.** Strict types, tests at every level, measurable budgets, documented decisions ([../decisions](../decisions)).

## Layers

```
┌───────────────────────────── UI (apps/web, React 19) ───────────────────────────────┐
│ Views: Sketch · Text · Split · Canvas · Sources · Notes · Objects · Checks · History │
│ Editors: ProseMirror (Tiptap) node views · Canvas (xyflow) · PDF.js reader            │
└────────────────▲─────────────────────────────────────────────────▲───────────────────┘
                 │ commands, subscriptions                         │
┌────────────────┴────────────────── Application layer ────────────┴───────────────────┐
│ Command bus (named, undoable commands) · undo grouping · view & selection state       │
│ (Zustand) · services (export, lookup, AI packs) · feature flags                       │
└────────────────▲──────────────────────────────────────────────────────────────────────┘
                 │ pure functions over a LoroDoc
┌────────────────┴────────────────── Domain core (packages/core) ──────────────────────┐
│ Schema + invariants · operations · numbering · sentence ledger · provenance           │
│ checks engine · change sets + three-way merge · discipline packs (data)               │
└──────▲─────────────▲──────────────▲───────────────▲──────────────▲───────────────────┘
       │             │              │               │              │
  packages/vault packages/sync packages/markdown packages/citations packages/export
  storage, logs, providers      dialect parse/   CSL, citeproc,    document model,
  mirror,                       serialize        lookups, legal    writers, workers
  archives                                       packages/ai-interop: packs, change protocol
       │
  packages/crypto: file envelope, key hierarchy, Argon2id — used by vault, sync and apps/mcp
       │
  Adapters: OPFS (browser worker) · File System Access (Chromium) · Tauri FS · memory (tests)
  Apps: apps/web (PWA) · apps/desktop (Tauri 2) · apps/mcp (MCP server) · apps/mobile (M11)
```

## Repository layout

```
scholion/
├── apps/
│   ├── web/          the app (React PWA)
│   ├── desktop/      Tauri 2 shell (src-tauri/) around the web build
│   ├── mcp/          MCP server CLI (Node) on top of core + vault
│   └── mobile/       created in M11 according to ADR-005
├── packages/
│   ├── core/         domain model, operations, ledger, checks, packs, change sets — no DOM, no I/O
│   ├── vault/        storage adapters, update logs, snapshots, Markdown/YAML mirror, archives
│   ├── sync/         folder sync, cloud providers
│   ├── crypto/       encryption envelope, key hierarchy, Argon2id worker (Web Crypto only); reference/: the same in Python, for tests
│   ├── markdown/     "Scholion Markdown" dialect (micromark/remark extensions)
│   ├── editor/       ProseMirror schema, Tiptap extensions, node views, Loro binding
│   ├── citations/    CSL data, citeproc wrapper, importers, identifier lookups, legal parsers
│   ├── export/       scholarly document model, writers, templates, WASM workers
│   ├── ai-interop/   context packs, change protocol, role presets
│   ├── ui/           design tokens and components (React Aria Components)
│   ├── i18n/         Lingui setup, catalogs, per-language typography and segmentation rules
│   └── test-utils/   domain-free test helpers: Vitest setup, network guards, engines, fixture loader, fake clock
├── fixtures/samples/ example projects (also tutorial content and test data)
├── fixtures/segmentation/ annotated sentences for the sentence segmentation
├── fixtures/crypto/  test vectors for the encryption (Wycheproof, suite 1, passphrases, wrapped keys)
├── e2e/              Playwright tests (workspace package `@scholion/e2e`, quality.md)
├── scripts/          repository checks and build scripts (licences, budgets) with their tests
├── docs/             specifications
└── .claude/          Claude Code configuration
```

### Workspace conventions

- Every app and package — `e2e/` and `scripts/` included — is a private ES module with `"license": "MPL-2.0"`; a test in `scripts/` checks this for the whole workspace.
- Packages are consumed as TypeScript source: `exports` points to `./src/index.ts` (a subpath such as `@scholion/test-utils/engines` or `@scholion/ui/tokens.css` points to another file in `src/`; the exceptions are two files of data: `@scholion/ui/tokens.json`, the source of the design tokens, from which the web app makes its icons, and `@scholion/core/loro-crates.json`, the libraries inside Loro, which its notices name), and only apps have a build step (Vite bundles the packages they use). This keeps the graph free of stale build output and makes "go to definition" land in source.
- Relative imports end in `.ts`, and only erasable TypeScript syntax is allowed (no `enum`, `namespace` or parameter properties). Node can then run any source file directly through type stripping — scripts and the MCP server in development need no extra loader. `tsconfig.base.json` enforces the syntax (`erasableSyntaxOnly`, `verbatimModuleSyntax`) and permits the endings (`allowImportingTsExtensions`). The endings are required by the type check wherever code runs in Node — `scripts/`, `e2e/`, `apps/mcp` and the Vite configuration use `module: nodenext`, which also covers every package source they import — and by the lint rule `scholion/import-extension` everywhere else.
- `packages/core` has three entries: `@scholion/core` without Loro, for the first screen; `@scholion/core/document`, which makes, opens and reads a project and brings Loro's WebAssembly along (M01-01); and `@scholion/core/commands`, which changes it (M01-02). Time and randomness reach them only as an argument (`Environment`).
- `APP_NAME` lives in `packages/core`. `ui` and `i18n` must not import domain packages, so they receive the name as a prop or a message argument.
- `tsconfig.base.json` is strict, with `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and `noPropertyAccessFromIndexSignature` (a key that may be missing is read as `record['key']`), and loads no global `@types` packages (`types: []`). `packages/core` compiles without DOM types, so a DOM API there is a type error; `apps/mcp` and `scripts/` get Node types instead. `packages/test-utils` gets both, because its helpers run in Node (engine choice, fixture loader) and in browsers (browser mode), and so does `e2e/`, whose specs run in Node and hand callbacks to `page.evaluate` that run in the browser. JSX compiles with the automatic runtime (`jsx: react-jsx`), so `.tsx` files need no React import.
- ESLint runs per package with one shared flat config, `scripts/src/lint/config.ts`: typescript-eslint (strict and stylistic, with type information through the project service), react-hooks, jsx-a11y (through `@eslint/compat`, ADR-0014), lingui (with its rule against unlocalized strings, [i18n.md](i18n.md#ui-translation)) and eslint-comments, plus the repository's own guards — no global clock or randomness in `packages/core`, relative imports with their ending, no `eval`, no text turned into HTML (React's `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `srcdoc`, `insertAdjacentHTML`, `document.write`, `DOMParser` and their newer relatives; tests included, which may only read with `DOMParser`; the module around DOMPurify will be the one exception), no `.only`/`.skip`/`.fixme` in tests, nothing but `argon2id` from `hash-wasm` in `packages/crypto`, and no dynamic import there whose name is computed, no console output in apps and packages other than `console.warn` and `console.error`, Playwright's `test` and its bare browser and request objects in `e2e/` only through `e2e/support/test.ts` (which adds the guards of [quality.md](quality.md#end-to-end-tests)) and, for the deployment test, `e2e/deployment/test.ts` — the Lighthouse run's `e2e/lighthouse/run.ts` may import `chromium` alone, for the path of the browser ([quality.md](quality.md#lighthouse)) —, a reason on every disabled rule. The guards against `eval`, against unchecked HTML and against clock or randomness in the core cannot be disabled by a comment at all, and rules are never configured in comments. The rules that see to this are rules themselves, so a comment that names them too would silence both; a test refuses every source that writes their name. The root `eslint.config.js` only loads it, because ESLint 10 reads an `eslint.config.ts` only through the jiti loader or behind the unstable flag `unstable_native_nodejs_ts_config`, which every script and editor would have to pass. Packages run plain `eslint .`, not `--config`, because a config passed that way resolves its `files` patterns against the package folder and would drop the guards of `packages/core`; since ESLint therefore uses the config nearest to each file, a test keeps the root file the only ESLint config, and another keeps apps, packages and `e2e/` free of JavaScript, `.mts` and `.cts` sources, which the rules would not see. A fixture test in `scripts/src/lint/` proves that each guard reports. An app whose files need different compiler settings has a solution-style `tsconfig.json` that references them (`apps/web`, `packages/i18n`: `tsconfig.app.json`, `tsconfig.node.json`), so that the project service finds every file.
- Tests run per package with the one Vitest configuration in `scripts/src/vitest/config.ts`, passed with `--config`, so that Vitest's root is the package and no package needs a configuration file with Node types of its own; the file name chooses the test project ([quality.md](quality.md#test-levels)). Turborepo's `test`, `test:prop` and `test:browser` tasks list that configuration, the setup files in `packages/test-utils/src/vitest/` and the network guards they install (`packages/test-utils/src/network/`) and Lingui's configuration (`packages/i18n/lingui.config.ts`) as inputs, and the variables that change a run (`FC_NUM_RUNS`, `FC_SEED`, `CI`, `SCHOLION_WEBKIT`) as part of the cache key; the web app's build also keys on `SCHOLION_TEST_AIDS` ([platforms-release.md](platforms-release.md#test-aids)).
- External versions are pinned exactly in the default catalog of `pnpm-workspace.yaml` and referenced as `catalog:`. The same file holds the supply-chain settings ([security-privacy-legal.md](security-privacy-legal.md#supply-chain)): no dependency install scripts unless listed in `allowBuilds`, no release younger than three days, no release with weaker provenance than its predecessors.
- The message catalogs have an entry of their own, `@scholion/i18n/catalogs`, because only a build with Lingui's Vite plugin can read `.po` files; the package's main entry works in every build. The shared Vitest configuration has the plugin too, and Tailwind's, so that browser tests measure components with their real styles.
- The design tokens live in `packages/ui/tokens.json`; `pnpm tokens:generate` (`scripts/src/tokens/`) writes `packages/ui/src/tokens.css`, `theme.css`, `fonts.css` and `font-stand-ins.css` from it. All four are committed, so that the app, the tests and the page of the reference screens read them without a build step, and a test fails while they are not what the generator writes. The stylesheets name the font files by a path relative to `packages/ui/node_modules/`, which the bundler and a browser on the raw page both resolve.
- Turborepo runs `build`, `typecheck`, `lint` and `test` per package; a `transit` task makes each package's cache depend on the source of the packages it imports; those of `i18n` and `crypto` also name `fixtures/segmentation/` and `fixtures/crypto/`, which their test support reads. The tests in `scripts/` read the whole repository, so they are never served from the cache. `pnpm verify:fast` limits itself to affected packages through this content-hash cache: a task whose inputs did not change — its package's files, the source of the packages it imports, and root files named in its `inputs` such as `eslint.config.js` — replays from the local cache instead of running. Turborepo's `--affected` flag is not used, because it maps changed paths to package folders only and so misses a change to a root file like `eslint.config.js` (tried in M00-04). Turborepo's anonymous telemetry is switched off in every root script (`TURBO_TELEMETRY_DISABLED=1`; pnpm's built-in shell makes that work on Windows too), and its update check and agent-instruction writer in `turbo.json`; a test in `scripts/` checks these and the supply-chain settings.
- Declared workspace dependencies form no cycle, development dependencies included. Every task depends on `transit`, which depends on `^transit`, and Turborepo refuses to run any task over a cycle of such dependencies ("Cyclic dependency detected"; tried with Turborepo 2.11.13 in M00-13c, also for a cycle through a devDependency and with `--filter`). Because the tests of every package use `test-utils`, it sits below all of them: it declares and imports no workspace package, not even for types, and holds only domain-free helpers: its fixture loader returns files and bytes (parsing a sample project is the job of `@scholion/vault/testing`), and its fake clock matches the clock interface of `core` by shape alone. A helper that builds or inspects the values of a package — a fast-check arbitrary, the synthetic project generator, the multi-device simulator — lives in that package's `src/testing/` and is exported as the subpath `@scholion/<package>/testing`. The package's own tests use it, and so does the test code of every package whose row in the dependency table names that package; it may import `test-utils` and the test support of the packages its row names. Test support is test code: it may use development dependencies such as fast-check, and production code never imports it. The one exception are the pages below `/dev/` (`apps/web/src/dev/`), which no build for the public contains ([test aids](platforms-release.md#test-aids)): `/dev/storage` runs the checks of the storage on the device it is opened on (`@scholion/vault/device-check`).

### Dependency rules (enforced with dependency-cruiser in CI)

| Package | May depend on |
|---|---|
| `core` | `loro-crdt`, `zod` and small pure utilities, each named in this row — nothing else |
| `markdown` | `core` (types), micromark/remark |
| `crypto` | Web Crypto, `zod` for the schema of the key file, and `hash-wasm` for Argon2id (ADR-0012) — nothing else |
| `vault` | `core`, `markdown`, `crypto`, `zod` for the messages between windows |
| `sync` | `core`, `vault`, `crypto` |
| `editor` | `core`, `markdown`, ProseMirror/Tiptap |
| `citations` | `core`, citeproc-js, citation-js |
| `export` | `core`, `markdown`, `citations` |
| `ai-interop` | `core`, `markdown`, `vault` (types only) |
| `ui` | React, React Aria, Lucide (icons), tokens — no domain packages |
| `i18n` | Lingui — no domain packages |
| `test-utils` | no workspace package, because the tests of every package use it; only test code and the test tooling in scripts import it |
| `apps/web` | all packages |
| `apps/mcp` | `core`, `vault`, `crypto`, `markdown`, `citations`, `ai-interop` — never React |
| `e2e` | `test-utils`, `core` (for `APP_NAME`); the app only through the browser, never by import |
| `scripts` | any workspace package (to check it), Node built-ins, tooling |

No package or e2e test imports from an app or from `scripts`. UI components never touch storage directly; they call commands.

`pnpm depcruise` checks these rules with dependency-cruiser. The rules live as data in `scripts/src/deps/rules.ts`, and a test keeps them equal to this table: a name in backticks is a workspace package when the table has a row for it and an npm package otherwise, "(types)" means type imports only, and in a row that ends in "nothing else" every npm package is named and Node built-ins are forbidden. Beyond the table the check rejects import cycles (cycles made only of type imports are erased by the compiler and allowed), imports that resolve to no file (except Vite's `virtual:` plugin modules, which exist only inside the build, and the URLs of the workers that an app starts, whose Vite query the resolver does not understand), npm packages the importing package does not declare, development dependencies in production code, relative imports into another package (import it by its name, so that its `exports` and rules apply), production code that imports a test file, test support or build configuration, an app that imports another app, `hash-wasm` anywhere but in the Argon2id module of `packages/crypto`, an import of that module or of its worker, which an app starts by its URL (`@scholion/crypto/argon2id-worker?worker&url`), that URL or the one of the storage worker (`@scholion/vault/storage-worker?worker&url`) anywhere but in `apps/`, the URL of the worker of the storage checks (`@scholion/vault/device-check-worker?worker&url`) anywhere but in `apps/web/src/dev/`, and React reachable from the production code of `apps/mcp` through workspace code (npm packages are not followed, so React pulled in by an npm dependency is a review matter). Test files (`*.test.ts`, `*.prop.test.ts`, `*.test.tsx`, `*.browser.test.ts(x)`), test support (`src/testing/`, see [Workspace conventions](#workspace-conventions)) and build configuration (`config/`, `*.config.ts`) are not production code: the "(types)" marks and the npm lists of "nothing else" rows apply to production code only, and they may use development dependencies and Node built-ins. They still import only the packages their row names; tests and test support may also import `test-utils`, build configuration may not. Production code and build configuration never import test support, the pages below `/dev/` excepted (`apps/web/src/dev/`). Everything in `e2e/` is test code in this sense; its row limits only which workspace packages it imports, and no file there may import an app. Fixture tests in `scripts/src/deps/` prove that each rule reports.

## Technology stack

Major versions as checked on 2026-11-29 ([ADR-0014](../decisions/0014-toolchain-baseline-2026-11.md)). Exact versions are pinned in the lockfile; the versions checked on that date are listed in `PROGRESS.md`. Renovate proposes updates, and a new major version is merged only when every plugin that depends on it supports it (ADR-0014).

| Concern | Choice | Decision |
|---|---|---|
| Language | TypeScript 6.0 (strict; 7 once typescript-eslint and eslint-plugin-lingui support it), Rust only inside the Tauri shell | ADR-002, ADR-0014 |
| Runtime for tooling | Node.js 26 LTS (`engines`: minimum 26) | ADR-0014 |
| Workspace | pnpm 12 workspaces (dependency install scripts only by allowlist) + Turborepo | ADR-002, ADR-0014 |
| Build | Vite 8 | ADR-002, ADR-0014 |
| UI | React 19 | ADR-002 |
| Accessible primitives | React Aria Components, each imported from its own entry point (`react-aria-components/Button`): a test that imports the package's root loads over 1,300 files, a single component needs 8 to 365 of them (version 1.23). Lint enforces it; only `RouterProvider`, which the app takes once, has no entry point of its own | ADR-002 |
| Styling | Tailwind CSS 4 with CSS custom-property tokens | ADR-002 |
| Routing | TanStack Router | ADR-002 |
| View state | Zustand | ADR-002 |
| Document state | Loro (`loro-crdt`) | ADR-003 |
| Editor | ProseMirror via Tiptap 3 (open-source extensions only), bound to Loro by our own code | ADR-004 |
| Mathematics | KaTeX (render), MathLive (visual input), mhchem; LaTeX → MathML → OMML for Word | ADR-007 |
| Citations | citeproc-js (rendering), citation-js (parsing, identifiers) | ADR-007 |
| PDF reading | PDF.js | — |
| Canvas | @xyflow/react, perfect-freehand (ink) | — |
| Search | MiniSearch in a worker | — |
| Export | `docx` library, own LaTeX/Typst/Markdown/HTML writers, typst.ts (WASM) for PDF, optional pandoc.wasm | ADR-007 |
| Archives | fflate | — |
| Text diff | diff-match-patch | — |
| Validation | zod; every module of the app that defines a schema calls `z.config({ jitless: true })` before it, because zod otherwise generates code, which the content security policy forbids and reports | — |
| Encryption | Web Crypto (AES-256-GCM, HKDF, HMAC), Argon2id in WASM (hash-wasm) | ADR-0012 |
| Internationalisation | Lingui 6 (ICU MessageFormat, PO catalogs) | ADR-009, ADR-0014, ADR-0017 |
| Offline/PWA | Own service worker, built with Vite, no library | ADR-005, ADR-0018 |
| Desktop/mobile shell | Tauri 2.x (stay on 2.x until 3.0 is stable and its migration is documented) | ADR-005 |
| MCP | `@modelcontextprotocol/sdk` (TypeScript), stdio transport | ADR-008 |
| Tests | Vitest 5, Playwright, axe-core, fast-check | [quality.md](quality.md), ADR-0014 |
| Lint/format | ESLint 10 (flat config: typescript-eslint with type information, react-hooks, jsx-a11y through `@eslint/compat`, lingui, eslint-comments), Prettier 3 | ADR-002, ADR-0014 |

## Threads and workers

| Thread | Responsibilities |
|---|---|
| Main | React, ProseMirror, the live `LoroDoc`, command bus, sentence ledger (in idle time slices ≤ 8 ms) |
| Storage worker | OPFS access with synchronous access handles, append-only update files, snapshots, archives, checksums; encryption and decryption of encrypted projects with non-extractable keys |
| Argon2id worker | One derivation from a passphrase, started by the storage worker and ended after its answer ([encryption.md](encryption.md#cryptography)); one request and one answer, no RPC layer |
| Index worker | Full-text index (MiniSearch), backlinks, citation usage |
| Export worker | Building the document model, citeproc runs for long documents, docx/LaTeX/Typst generation, Typst and Pandoc WASM |

The other workers communicate through a small typed RPC layer; binary data is transferred, not copied; only what is written is copied once before, because the caller keeps its bytes. For the storage worker the layer is our own (`connect-storage.ts` and `serve-storage.ts` in `packages/vault`, M00-09e) instead of Comlink: about a hundred lines, which also answer every call once the worker has failed with an error, where Comlink would wait for ever. A worker that ends without one is noticed from M01-03a on.

## Data flow of an edit

1. The user types; ProseMirror applies the transaction; the editor's binding writes its steps into the `LoroDoc` ([editor.md](editor.md)).
2. `doc.subscribe` notifies subscribers:
   - **Persistence** (debounced 300 ms, max wait 1 s): exports what this session has written since the last update file and sends it to the storage worker, which writes it as the next one ([storage-sync.md](storage-sync.md)).
   - **Ledger** (on sentence commit, see [versioning.md](versioning.md)): updates sentence identities and versions.
   - **Mirror** (folder projects only, debounced 2 s): regenerates the affected Markdown/YAML files ([vault-format.md](vault-format.md)).
   - **Index** (debounced 1 s): sends changed objects to the index worker.
   - **Derived UI state**: numbering, counts, checks (lazy).
3. Commands from other sources (AI change sets, MCP proposals, external file edits, sync imports) go through the same doc and therefore the same subscribers, tagged with their origin.

## Instant start

The first keystroke must not wait for WebAssembly or storage.

- The app shell (≤ 180 KB gzip JavaScript, critical CSS inline) renders the last-known screen from a tiny cache (project titles, last view) or the first-run page.
- On first run, the question line is a plain controlled input; keystrokes are buffered in memory. Loro WASM loads with `WebAssembly.instantiateStreaming` in parallel, through the package's `loro-crdt/web` entry: its default entry fetches and compiles the WASM with a synchronous request in browsers and would block input (M00-10). When ready, the project is created and the buffer is committed as the question.
- For returning users the last project's newest snapshot loads first, then remaining update files; the editor becomes editable once those that are there are imported, in slices, so that the last words written here are in the text ([ADR-0003](../decisions/0003-crdt-loro.md#importing-updates-m00-11n-one-by-one-not-in-one-batch)).
- Heavy modules load lazily: Typst, Pandoc, MathLive, PDF.js, citeproc styles, canvas, Mermaid.

## Resilience

- **Error boundaries** per view; the document is never lost when a view crashes.
- **Write safety**: update files are written to a temporary name, flushed, then renamed; each file carries a checksum; corrupted files are skipped on load and reported, never deleted.
- **Integrity check** on load: version vectors of snapshots and update files are verified; gaps are reported.
- **Recovery mode** (start with `?recovery=1` or from the error screen): opens projects read-only and exports everything as an archive, bypassing views.
- **Migrations**: `formatVersion` in the manifest and the document root; migrations are pure, tested functions; an automatic snapshot and archive backup is taken before migrating; older formats remain readable forever.

## Feature flags

Local, per installation, stored in settings. Experimental features ship behind "Labs" in settings and are off by default. Flags are typed constants; removing a flag is a tracked task.

## Dependency policy

- Allowed licences of npm dependencies (SPDX identifiers):

  | Licence | Allowed in |
  |---|---|
  | `MIT`, `ISC`, `BSD-2-Clause`, `BSD-3-Clause`, `0BSD`, `Apache-2.0`, `MPL-2.0`, `Zlib` | the app and development tools |
  | `OFL-1.1` | the app and development tools; meant for fonts (M00-05b), which the check cannot tell from code |
  | `BlueOak-1.0.0`, `CC0-1.0`, `CC-BY-4.0` | development tools only ([D-09](../decisions/README.md#maintainer-decisions): they came with ESLint plugins and dependency-cruiser; in the app each needs a new decision) |

  Word lists are data inside a package or a file of ours, not packages: for them alone CC0-1.0, CC-BY-4.0 and ODC-By-1.0 are allowed in the app as well ([D-16](../decisions/README.md#maintainer-decisions)), for suggested passphrases and for estimating how strong one is. The notices of the app name each list, its source and its licence. The check below reads the licence of a package, not of the data in it, so each list is checked by hand when it is added (M01-22c).

  Rust libraries inside a package may also be under: `BSL-1.0` and `Unicode-3.0`, both as free as MIT (M01-01). They are compiled into a WebAssembly file, as 84 of them are into that of `loro-crdt`, and npm knows nothing about them. `packages/core/loro-crates.json` lists them with licence, source and text; `pnpm licenses:loro` writes it, and a new version of `loro-crdt` fails the check until it has. The list comes from the `Cargo.lock` with which Loro's core crate `loro-internal` is published, for the target and the features of the npm package. The thin layer that connects it with JavaScript is not published as a crate, so a test compares the list with the names the WebAssembly file itself holds (25 in version 1.21.4, none of them missing).

  CSL styles and locales under CC BY-SA (attributed) are allowed as bundled files; when one arrives as an npm package, its licence joins the table, as that of the fonts did. GPL code only as the optional, separately downloaded Pandoc module (ADR-007).
- `pnpm licenses:check` (`scripts/src/licences/`; `pnpm verify` runs it from M00-04, CI from M00-14) checks every entry of `pnpm-lock.yaml`, both of its YAML documents, so the package manager is included. A package is in the app when the `dependencies` or `optionalDependencies` of any workspace package reach it, directly or through other packages; everything reached only through `devDependencies`, the package manager or the `dependencies` of `packages/test-utils` (only tests import it, which the dependency rules enforce; its dependencies are the test runner, fast-check and Testing Library) is a development tool. The licence is read from the package's `package.json` as an SPDX expression: one side of `OR` suffices, `AND` needs both, `X+` counts as `X`; the deprecated `licenses` list needs every entry allowed, each parsed on its own; a missing licence, `UNLICENSED`, `SEE LICENSE IN …` or text that is not SPDX fails, and so does a lockfile entry no workspace package reaches. After `WITH`, only these licence exceptions are accepted, because each merely adds permissions to an allowed licence: `LLVM-exception`. Any other exception fails until it is reviewed and added here, since text after `WITH` can also take rights away (the Commons Clause forbids selling). Installed packages are read from pnpm's virtual store, that is from the tarballs pnpm verified, and a manifest counts only in the store folder named after its own name and version. Binaries for other platforms, which an install skips, are read from the npm registry's metadata for the exact version, accepted only when its integrity equals the lockfile's (no redirects, at most 1 MB), and kept in `node_modules/.cache/licences/` (published versions never change), so the check needs the network once per new version and then runs offline. The registry metadata is what the publisher uploaded, not the tarball itself: the integrity proves which tarball the metadata describes, not that its licence field matches the tarball's `package.json`. That gap (manifest confusion) is accepted as a residual risk for these platform binaries. CI must not share that cache between branches, so that a pull request cannot plant an answer for `main`. Fixture tests in `scripts/src/licences/` prove that each rule reports.
- A package's optional platform binaries that the project never runs and whose licence the table does not allow are left out with `ignoredOptionalDependencies` in `pnpm-workspace.yaml`, with a comment why, so they never enter the lockfile: since M00-15 the `@img/*` packages of `sharp` (libvips under LGPL-3.0), which wrangler's local runtime brings and a static-asset deployment never loads. The same goes for an optional package that carries others inside its archive (`bundledDependencies`), which none of these checks sees: since M00-05a Tailwind's WebAssembly compiler `@tailwindcss/oxide-wasm32-wasi`, whose native binaries exist for every platform we build on; a test refuses such entries in the lockfile. A regular dependency that the app never reaches and whose licence the table does not allow is removed with `overrides` (`'-'`), with a comment why: since M00-08 the Babel macros of Lingui, since M00-05d `isbot` (Unlicense), which TanStack Router uses only to render on a server. A package version with a known advisory that a dependency pins exactly is raised through `overrides` in the same file, with a comment naming the advisory and when to remove the entry.
- Each new runtime dependency needs a line in the PR/commit message: purpose, size impact, licence, maintenance status. Dependencies over 50 KB gzip in the initial bundle need an ADR.
- No analytics or telemetry SDKs, no third-party CDNs, no remote fonts, no runtime code from the network.
