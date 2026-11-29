# ADR-0004: Editor — ProseMirror via Tiptap; outliner approach

- **Status:** Proposed (confirm in M00 spike)
- **Date:** 2026-11-25
- **Related:** [../tech/editor.md](../tech/editor.md), SKZ-*, TXT-*

## Context

The app needs an outliner (sketch) and an academic prose editor with footnotes, citations, math, tables, figures, cross-references, IME support, accessibility and collaboration-ready data binding.

## Decision

- ProseMirror as engine, used through Tiptap 3 with **only MIT-licensed packages**; paid cloud/Pro features are not used.
- Sketch outliner as a ProseMirror document per section with nested list items carrying IDs and types; evaluate `prosemirror-flat-list` (MIT) as the outliner foundation in the spike.
- One editor instance per section and layer; virtualization by section.

## Alternatives considered

| Option | Pros | Cons |
|---|---|---|
| Lexical | Fast, Meta-maintained | Smaller extension ecosystem for footnotes/math; less mature collaboration binding for Loro |
| Slate | Flexible | Historically unstable APIs, performance issues on large docs |
| BlockNote | Notion-like blocks out of the box | Less control; advanced packages under GPL or commercial licence |
| CodeMirror (Markdown source) | Robust text editing | Not WYSIWYG; footnotes/citations/math UX worse for non-technical users |
| Per-block contenteditables (custom outliner) | Simple moves | Cross-block selection and copy/paste are hard; accessibility work |

## Consequences

- Custom nodes and node views are written in-house (citations, footnotes, math, theorems, figures).
- The outliner behaviour (keyboard, drag, zoom, collapse) must meet SKZ-01 acceptance criteria on touch and keyboard.

## Verification (M00 spike)

- Prototype sketch + prose editors bound to Loro with citation, footnote and inline math nodes.
- Typing latency p95 ≤ 16 ms in a 20,000-word section; IME composition (Japanese, Korean) without corruption; iPad Safari and Android Chrome selection and keyboard behave natively.
- Outliner: Enter/Tab/Shift+Tab/Alt+↑↓/collapse/zoom work with keyboard and touch; screen reader announces list structure and block types.
