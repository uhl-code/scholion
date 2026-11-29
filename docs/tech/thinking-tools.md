# Thinking tools

Structured objects that make reasoning explicit. Each object has a structured editor, appears as an embed in the sketch, as a card on the canvas, and as a YAML file in the project folder ([vault-format.md](vault-format.md#structured-objects-yaml)).

## Debates (Meinungsstreit / Streitstand)

**Model:** question → positions (name, thesis, proponents with citations, result in the case) → arguments per position (pro/contra, kind, strength 1–3, citations, rebuts) → own view (chosen position or custom, with reasons) → decision state. See `Debate` in [data-model.md](data-model.md#entities).

**Editor:** a vertical document-like form, not a grid of cards:

```
Question  Setzt § 255 StGB eine Vermögensverfügung voraus?
Context   …
──────────────────────────────────────────────────────────
Rechtsprechung                                Result: §§ 253, 255 (+)
  Thesis  Keine Vermögensverfügung erforderlich …
  By      BGHSt 7, 252 · BGHSt 14, 386        (citation chips)
  + Wortlaut  „Duldung“ erfasst auch die Hinnahme der Wegnahme      ●●○
  + Telos     Vermeidung von Strafbarkeitslücken                    ●●○
  − System    Parallele zu § 263 StGB spricht dagegen               ●●●
Herrschende Lehre                             Result: § 255 (−)
  …
──────────────────────────────────────────────────────────
Decision  Required — the positions lead to different results.
Own view  Herrschende Lehre, because …
```

(The `·` between chips is part of the sketch, not a UI pattern; chips are separate elements.)

**Decision needed? (DEB-02).** The results of all positions are normalized (trim, case-fold, punctuation and whitespace removed, `(+)`/`(−)` preserved). All equal → suggest `not-required` with the explanation "All positions lead to the same result; deciding the dispute is not necessary." Any different → `required`. Any empty → `unknown`. The user can override; the check rule "dispute without own view" fires only when `required`.

**Argument kinds** come from the active pack: law: wording, system, history, purpose, practicability, constitutional; sciences: empirical, theoretical, methodological, predictive; humanities: source-based, interpretive, contextual, methodological; general: other.

**Views (DEB-03):** list (default), table (positions as columns, arguments as rows grouped by kind), argument map (auto-layout with ELK.js on the canvas engine; supports/attacks edges; read-only layout, edit in side panel; export as SVG).

**To prose (DEB-04):** renders a scaffold into the section's prose layer with origin `template`. Two modes: *skeleton* (headings of moves with placeholders) and *draft* (sentences built from the fields with the pack's connectives). Templates:

- *Gutachtenstil* (de): "Fraglich ist, ob {question}." → per position "Nach {name} {thesis}.{fn proponents} Dafür spricht, dass … Dagegen lässt sich einwenden, dass …" → decision sentence ("Die Ansichten kommen zu unterschiedlichen Ergebnissen, sodass der Streit zu entscheiden ist." / "Ein Streitentscheid ist entbehrlich, da alle Ansichten zum selben Ergebnis gelangen.") → "Für {own view} spricht …" → "Somit …".
- *IRAC/CREAC* (en): issue → rule (competing readings) → application → conclusion.
- *Scientific discussion* (en): competing explanations → evidence for/against each → assessment → open questions.
- *Plan juridique* (fr): problématique → I. / II. structure suggestion.

## Derivations (Herleitungen)

**Model:** assumptions (A1, A2 …) → steps (expression, justification, references to assumptions/steps, optional rule and subproof depth) → result. See `Derivation` in [data-model.md](data-model.md#entities).

**Editor:** rows with number, expression (math via KaTeX/MathLive or text), justification, references. Enter adds a step; Tab moves expression → justification → references; references autocomplete "(1)", "A2". A derivation is *complete* when every step has a justification (self-explanation, see research finding 4).

**Modes and templates (DRV-02):**

| Mode | Template | Rendering |
|---|---|---|
| `math` | algebraic chain, energy/force balance, dimensional analysis | aligned equations with numbers and right-hand justifications |
| `interpretation` | wording → system → history → purpose → result | numbered argument steps with citations; prose renderer like debates |
| `deduction` | natural deduction (Fitch) | indentation bars for subproofs, rule names (∧E, →I …), line references |
| `free` | — | numbered steps |

**Export:** LaTeX `align` with `\tag{}` and `\text{}` justifications (or a `tabular` for deduction); Word table with OMML equations; Typst `grid` with equations; Markdown as a numbered list with `$$`.

**Step check (DRV-03, P2):** parse both sides of consecutive steps with the CortexJS Compute Engine and test equivalence by numeric sampling of free variables within declared assumptions; result per step: "consistent", "could not verify", "likely not equivalent". Never blocks; always phrased as a hint.

## Argument reconstruction (standard form)

Premises P1…Pn, conclusion C, an inference note ("from P1 and P2"), objections per premise (can link to debate arguments). A checkbox asks the author: "If all premises were true, would the conclusion have to be true?" — a self-check, not automated logic. Rendered as a numbered list with a horizontal rule before the conclusion.

## Canvas (Leinwand)

- Engine: `@xyflow/react` with custom card components; `onlyRenderVisibleElements`; 500 cards at 60 fps on a mid-range laptop.
- Card kinds: text (free), reference (block, paragraph, section, note, source, excerpt, debate, derivation — always showing current content), group/frame, ink, file (image/PDF page).
- Edges: supports (`verdigris`), attacks (`rubric`), relates (`ink-muted`), sequence (`lapis` arrow); optional label. Kinds also differ by line style (solid, dashed, dotted, arrow) so colour is not the only cue.
- Ink layer: SVG overlay; strokes from `perfect-freehand` with pointer pressure and tilt; pen draws, finger pans (toggle).
- Alignment guides, snapping, optional auto-layout (ELK).
- **Cluster to outline (CAN-03):** selected cards, ordered top-to-bottom then left-to-right, become a new section: text cards → thought blocks; block references → those blocks move into the section (one undo step); other references → embed items.
- **JSON Canvas (CAN-04):** text → `text`, references → `file` nodes pointing to the mirror file with subpath (e.g. `sections/01-….md#^blk-…`), groups → `group`, images → `file`; exact Scholion references in `x-scholion` fields.
- Accessibility: list alternative and spatial keyboard navigation ([../ux/accessibility.md](../ux/accessibility.md)).

## Notes (Zettel)

- Note kinds: literature, permanent, idea (pack-independent).
- `[[` links to notes, sections and objects; backlinks computed in the index worker; links survive renames because they store IDs.
- Dragging a note into the outline creates a section whose sketch contains the note's content; dragging into a section's sketch creates an embed.
- Unlinked mentions and a local graph are P2.

## Glossary and abbreviations

- Terms with optional abbreviation, definition, synonyms, `firstUseExpand`.
- `termRef` inline nodes (created via `[[` or automatically when typing a known term, with undo).
- Exports: first use per document expands ("Bundesgerichtshof (BGH)"), later uses abbreviate; an abbreviation list sorted by locale collation is generated (TERM-01).
- Consistency (TERM-02): flags mixed use of a term's variants (e.g. "DSGVO" vs. "DS-GVO") unless declared as allowed synonyms; flags abbreviation-like tokens (≥ 2 capitals, optional dots) that are neither defined in the glossary nor introduced in the text ("… (BGH)"), using a per-language stop list.

## Red thread and reverse outline

- **Red thread (RF-01):** all sections in order with number, title, status and key statement; missing key statements show the prompt "What should this section establish?" and are editable in place; optional display of each section's first and last prose sentence to check transitions.
- **Reverse outline (TXT-19):** per section, the first sentence of every paragraph beside the section's sketch; paragraphs without `derivedFrom` and without any shared key terms with the sketch are marked for review.

## Checks engine

Rules are pure functions over a read-only view of the project:

```ts
interface CheckRule {
  id: string;                       // 'quote-without-pinpoint'
  packs?: string[];                 // active only with these packs
  severity: 'info' | 'suggestion' | 'warning';
  scope: 'project' | 'section';
  run(ctx: CheckContext): Finding[];
}
interface Finding {
  ruleId: string;
  target: { kind: string; id: string };
  message: MessageDescriptor;       // localized
  fixes?: QuickFix[];               // e.g. "Add pinpoint", "Define abbreviation"
}
```

Rules run incrementally per changed section in the index worker; results are cached by section version. Each rule can be muted per project. Messages are phrased as observations, never as accusations.

| Rule | Packs | Severity | Logic |
|---|---|---|---|
| `dangling-citation` | all | warning | Citation to a missing source |
| `quote-without-pinpoint` | all | warning | Quote (block quote or text in quotation marks with a citation) without locator |
| `claim-without-source` | all | suggestion | Claim/evidence sketch blocks without citation; prose sentences with claim markers ("Studien zeigen", "nach h. M.", "it is well established", percentages) without citation in the sentence or its footnote |
| `broken-crossref` | all | warning | Cross-reference target missing |
| `missing-alt-text` | all | warning | Figure without alt text |
| `missing-key-statement` | all | info | Section with status ≥ sketched but no key statement |
| `budget` | all | info | Drafted section above 110 % or below 50 % of its target |
| `open-items` | all | info | Open todos and questions per section |
| `undefined-abbreviation` | all | suggestion | See glossary |
| `term-variants` | all | suggestion | See glossary |
| `long-sentence` | all | info | Longer than 35 words (de) / 30 (en) / 35 (fr); configurable |
| `duplicate-sentence` | all | suggestion | Identical normalized sentences in the project |
| `lonely-subsection` | law-de, fr | suggestion | A section with exactly one subsection ("I." without "II.") |
| `dispute-without-view` | all | warning | Debate with decision `required` and no own view |
| `hm-needs-sources` | law-de | suggestion | "h. M."/"herrschende Meinung" with fewer than two sources |
| `obersatz-without-result` | law-de | suggestion | "Fraglich ist, ob …" without a later result sentence in the same section |
| `unreferenced-figure` | sciences | suggestion | Figure or table never cross-referenced |
| `part-balance` | law-fr | info | One part of a two-part plan much longer than the other |

Every rule has positive and negative test fixtures; a rule may ship only with a false-positive rate below 5 % on the sample projects.
