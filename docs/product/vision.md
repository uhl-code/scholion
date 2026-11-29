# Product vision

> Working title: **Scholion** (a *scholion* is a scholar's note in the margin of a manuscript). The name is a placeholder until trademark and domain checks are done; it lives in one constant (`APP_NAME`) and the package scope `@scholion/*`.

## In one sentence

Scholion is a free, local-first workbench in which scholars think a work through — question, sources, arguments, structure — and carry it, sentence by sentence, into a finished manuscript for Word, LaTeX or PDF.

## The problem

- Preparation is scattered across tools: a notes app, a reference manager, a mind map, Word with comments, a chat AI. Every switch costs attention, ideas get lost, citations break, and nobody can later say where a sentence came from.
- The objects scholars actually think in have no home anywhere: a *Meinungsstreit* (legal dispute between positions), a derivation, a thesis with its supporting and opposing arguments, the one-sentence key statement of each section.
- Existing tools each cover a slice: Zotero (references), Obsidian (linked notes), Scrivener (drafting), Overleaf (LaTeX), Citavi (knowledge organisation, Windows-centred), chat AIs (no persistent structure, unclear provenance). None connects thinking, sources, structure and drafting with full history, on every device, for free, without an account.

## Who it is for

| Persona | Situation | What they need most |
|---|---|---|
| **Lena**, 3rd-semester law student | First *Hausarbeit*, six weeks, German *Gutachtenstil*, footnotes, iPad + laptop | Gliederung with legal numbering, Meinungsstreit tool, German legal citations, Word export with faculty formatting |
| **Amir**, postdoc in physics | Journal article, many derivations, Linux, LaTeX | Derivation tool with formulas, DOI/arXiv import, clean LaTeX + BibLaTeX export |
| **Claire**, historian | Monograph in French and German over three years, primary sources, Chicago notes | Excerpts with pinpoints, multilingual quotes, long-document performance, version history |
| **Kenji**, PhD candidate in sociology | Thesis chapters, APA, Windows + Android | Capture on the phone, structure on the desktop, progress against deadlines |
| **Maya**, master's student with dyslexia | Needs low cognitive load and accessible reading | Calm UI, adjustable typography, read-aloud, keyboard and screen reader support |

Secondary audiences: supervisors and peer reviewers (receive review packages), authors of commentaries (*Randnummern*), students preparing exams (outlines, disputes).

## Product principles

1. **Start in a second.** Open the app and type. No account, no setup dialog, no tour that blocks.
2. **Thinking first, formatting last.** Structure and arguments come before layout; layout happens at export.
3. **Everything traceable.** Every sentence has a history, every claim a source, every AI contribution a label.
4. **The user is the author.** AI helps as a reviewer and sparring partner; it never changes text silently.
5. **The data belongs to the user.** Local storage, open formats, complete export at any time, no lock-in.
6. **Calm software.** No notifications, no streaks, no badges, no dark patterns.
7. **Progressive power.** A simple surface; depth appears when it is needed.
8. **Same quality everywhere.** Phone, tablet, desktop, browser — online and offline.
9. **Free and private.** No fees, no tracking, no own servers.
10. **Disciplines are first-class.** Law, natural sciences and humanities each get native tools (see [discipline-packs.md](discipline-packs.md)).
11. **Comfort is a feature.** Fewer steps for everyday actions, remembered places and preferences, forgiving input, and a carefully crafted interface that is pleasant to spend hours in ([../ux/design-system.md](../ux/design-system.md)).

## Non-goals for 1.0

- Not a page-layout tool. Final layout is the job of Word, LaTeX or Typst; Scholion exports cleanly into them.
- No accounts, no own servers, no built-in paid AI.
- No real-time multi-user editing (the architecture is ready for it; see [../tech/storage-sync.md](../tech/storage-sync.md)).
- Not a replacement for very large reference libraries (> 20,000 items) — interoperate with Zotero instead.
- No statistics or data analysis, no plagiarism-checking service.

## Success criteria

Measured without telemetry, through tests and voluntary usability sessions:

- First keystroke possible less than 5 s after the first visit on a mid-range phone; no blocking dialog before it.
- First-time users complete the five core tasks of [../ux/onboarding-and-help.md](../ux/onboarding-and-help.md#usability-test-protocol) unaided in ≥ 80 % of attempts; System Usability Scale ≥ 80.
- Zero known data-loss defects at release (property tests for storage, sync, versioning).
- Lighthouse accessibility 100 and performance ≥ 95; WCAG 2.2 AA audit passed.
- Exports open without repair warnings in Word and LibreOffice; LaTeX output compiles; citations are identical across all formats.
