# Scholion

*Working title.* A free, private workspace in which scholars think a text through and write it — from the first question to the finished Word, LaTeX or PDF file.

**Status:** specification complete; the foundation (milestone M00) is built: an installable, still empty app. Writing starts with M01. Not usable yet.

## What it is for

Students and researchers in law, the sciences and the humanities who prepare theses, articles, books and essays. Scholion supports the work before and during writing: the question, the structure, the disputes, the derivations, the sources — and then the text itself.

## What it will do

- **Sketch** the work: a question, a key statement per section, and an outline of typed thought blocks — claims, questions, pros and cons, evidence, definitions, examples, formulas.
- **Think in structures:** disputes with positions, arguments and a "does this need deciding?" check; justified derivations; argument reconstructions; a canvas for spatial thinking.
- **Formulate** sketches into text with footnotes, LaTeX-style mathematics, tables, figures, cross-references and margin numbers.
- **Manage sources:** add by DOI, ISBN, arXiv ID or BibTeX; import from Zotero; cite in any CSL style, including German legal citation; read PDFs and collect excerpts.
- **Keep every version:** the history of each sentence, alternative formulations, named snapshots, experiments, and where each sentence came from (typed, pasted, AI).
- **Export** to Word, LaTeX, PDF (Typst), Markdown and HTML — or export a skeleton and finish the writing in Word or LaTeX.
- **Work with any AI** — ChatGPT, Claude, Gemini or a local model — without a paid integration: copy-paste context packs, plain project files, or a local MCP server. The author reviews every proposed change.
- **Feel at home:** the app remembers where you were and how you like to read; back and forward work everywhere; snippets, find and replace, previews of citations and links, and a calm interface built for long sessions.
- **Protect a project with strong encryption:** AES-256 for everything stored — on the device, in synced folders, in backups and archives — with a passphrase, a recovery key and auto-lock. Connections use HTTPS only, with post-quantum key exchange where the browser supports it.
- **Run everywhere:** in every modern browser and as an installable app on Linux, Windows, macOS, Android, iPadOS and iOS; offline; with sync through any folder-sync tool.
- **Speak the user's language:** English and German first, then French, Spanish, Italian, Portuguese, Dutch, Polish and more.

## Principles

Local-first: no account, no server, no tracking; the data stays on the user's devices in open formats. Free for everyone. Accessible (WCAG 2.2 AA). Calm and minimal: features appear when they are needed.

## Documentation

Specifications, decisions and the roadmap: [docs/README.md](docs/README.md).

## Contributing

Contributions open with the public beta. Security issues: see [SECURITY.md](SECURITY.md).

## Licence

- **Code** and everything else outside `docs/`: Mozilla Public License 2.0 — see [LICENSE](LICENSE).
  This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
- **Documentation** in `docs/`: Creative Commons Attribution 4.0 International (CC BY 4.0) — see [docs/LICENSE.md](docs/LICENSE.md).
- **Sample projects and template content:** CC0 1.0, free to build on without credit — see [fixtures/samples/LICENSE.md](fixtures/samples/LICENSE.md).
- Third-party components keep their own licences ([ADR-0010](docs/decisions/0010-license.md)).
