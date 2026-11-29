# Workflow model

Scholion supports the whole path from a first question to the moment the text moves into Word, LaTeX or Typst for final layout. The path has seven phases. They are **lenses, not gates**: users move freely between them, and the UI never forces an order (see [research-foundations.md](research-foundations.md), finding 2).

## The seven phases

| Phase | Goal | Core objects | Main views | Typical actions |
|---|---|---|---|---|
| **1. Ask** (Fragen) | Know what the work must answer and within which limits | Brief: research question, thesis, audience, scope, constraints | Sketch header | Write the question; set deadline, word or page limit, citation style, template |
| **2. Collect** (Sammeln) | Gather material without losing it | Sources, excerpts, PDF highlights, inbox items, parking lot | Sources, Inbox | Add DOI/ISBN, import BibTeX, highlight PDFs, quick capture on the phone |
| **3. Think** (Durchdenken) | Understand, argue, derive | Notes, debates, derivations, argument reconstructions, canvas | Canvas, object views, Notes | Map positions and arguments, justify each derivation step, link notes, cluster ideas |
| **4. Structure** (Gliedern) | Decide the line of argument | Outline (sections), key statements, sketch blocks, word budgets | Sketch, Red thread | Build the Gliederung, write one key statement per section, move sections, check the red thread |
| **5. Write** (Ausformulieren) | Turn sketch into prose | Prose paragraphs, footnotes, citations, formulas, tables, figures | Text, Split view | Send sketch blocks to the text, formulate, cite with pinpoints, insert formulas |
| **6. Revise** (Überarbeiten) | Improve and verify | Sentence history, variants, snapshots, comments, checks, AI change sets | Text, Checks, History | Compare versions, try variants, run checks, request AI critique and review its changes |
| **7. Deliver** (Abschließen) | Hand over to final layout or submission | Export presets, templates, submission check | Export dialog | Run the submission check, export to Word/LaTeX/Typst/PDF, create a review package |

## Core objects and how they relate

```
Project
├── Brief ─────────────── question, thesis, audience, scope, constraints
├── Outline (tree of Sections)
│   └── Section ──────── title, number, status, target words, key statement
│       ├── Sketch layer ── blocks: thought, question, claim, pro, contra, evidence,
│       │                    definition, example, quote, formula, todo, note-to-self, embed
│       └── Prose layer ─── paragraphs → sentences (each with id, history, variants)
├── Library ───────────── Sources (CSL-JSON), Excerpts (with pinpoints), files (PDF)
├── Notes ─────────────── atomic notes with [[links]] and backlinks
├── Debates ───────────── question → positions → arguments (pro/contra) → own view
├── Derivations ───────── assumptions → steps (expression + justification + refs) → result
├── Boards (canvas) ───── cards referencing any object, edges, ink
├── Glossary ──────────── terms, definitions, abbreviations
├── Inbox & parking lot ─ captured items waiting to be sorted
├── History ───────────── sentence ledger, snapshots ("Fassungen"), experiments
└── Change sets ───────── proposed changes from AI, external edits or imports, awaiting review
```

Every object can be referenced from the sketch, the prose and the canvas. An object looks the same wherever it appears (same chip, same colour, same icon).

## Journeys

### Lena's Hausarbeit (law, six weeks)

1. **Day 1, 5 minutes, iPad.** Opens the app from the home screen. Types the case question as the first line. Chooses the template "Juristische Hausarbeit (Gutachten)" from the empty-state chips. The outline fills with the typical structure (A. Strafbarkeit des T … I. … 1. Objektiver Tatbestand …).
2. **Days 2–10, laptop.** Adds sources by pasting citations and importing her Zotero BibTeX export. Excerpts commentary passages with *Rn.* pinpoints. Creates a debate "Vermögensverfügung bei § 255 StGB?" with two positions; the app asks whether the positions lead to different results in her case — they do, so the dispute must be decided.
3. **Days 11–30.** Fills the sketch per section, then sends blocks to the text ("Ausformulieren"). Writes in *Gutachtenstil* with the section template's prompts (Obersatz, Definition, Subsumtion, Ergebnis). Cites with `@` and *Rn.*; footnotes appear automatically because the citation style is a note style.
4. **Days 31–40.** Uses sentence variants for difficult transitions, runs checks (claims without sources, quotes without pinpoint, undefined abbreviations), asks an AI chat for a critical review via "Copy for AI", pastes the answer back, accepts two of seven proposed changes.
5. **Days 41–42.** Submission check: word limit without footnotes, Literaturverzeichnis without case law, Abkürzungsverzeichnis generated. Exports to Word with the faculty preset; final layout tweaks in Word.

### Amir's paper (physics, LaTeX)

DOI and arXiv import → derivations with justified steps → canvas to cluster results → outline in IMRaD → text with display equations and cross-references → LaTeX + BibLaTeX export → continues in his LaTeX editor; later re-exports after edits in Scholion.

### Claire's monograph (history, multilingual, years)

Library of primary and secondary sources with excerpts in three languages → notes with links → outline across chapters with word budgets → long-term progress tracking → snapshots per chapter submission → Chicago notes export to Word for the publisher.

### Capture on the go (any user)

Phone share sheet or the in-app quick capture → item lands in the inbox with source URL and timestamp → later sorted by dragging into a section or onto the canvas.

### AI-assisted review (any user)

Select a section → "Copy for AI" with role "Critical reviewer" → paste into any chat AI (free tier is enough) → copy the answer → paste into Scholion → review dialog shows each proposed change as a diff with the AI's reason → accept, edit or reject each → accepted sentences carry the provenance "AI-suggested, accepted on …".

## The first ten minutes (golden path)

1. App opens on an empty page with one large line: "Welche Frage soll die Arbeit beantworten?" / "What question should this work answer?"
2. The user types the question and presses Enter. The question settles into the header; a first empty bullet appears.
3. The user types thoughts; Enter makes new bullets, Tab indents.
4. A quiet row offers: *Templates and examples*, *Import existing work*, *60-second tour*. Ignoring it costs nothing.
5. Typing `/` shows the eight most useful block types with one-line descriptions.
6. Typing `@` opens the source picker, which also accepts a DOI or ISBN pasted directly.
7. After five minutes of activity, one hint appears once: "Switch to Text when you are ready to formulate (Ctrl+2)."

Nothing in this path requires a dialog, an account or a decision the user does not want to make yet.
