# Accessibility

Target: **WCAG 2.2 level AA** for the whole app and its exports, aligned with EN 301 549. Accessibility is part of the definition of done of every task, not a final audit.

## Requirements

### Keyboard

- Every function is operable without a pointer; no keyboard traps; visible focus (2 px ring, `lapis` except on toasts) on every interactive element.
- Logical focus order; skip links ("Skip to editor", "Skip to outline"); F6 cycles regions ([interaction.md](interaction.md#focus-management)).
- Every drag-and-drop has a non-drag alternative (WCAG 2.5.7): move via context menu, Alt+↑/↓, or keyboard drag mode.
- Character shortcuts (`/`, `@`, `[[`, `#`, `$`) only act inside editors, where they are typed characters (WCAG 2.1.4).
- A step inside the app (a link, back, forward) moves the focus to the heading of the new view, as a new page would start: a screen reader reads it, and Tab goes on from there. The heading shows no ring, because nobody can operate it. A list, menu or dialog that is open closes when the browser goes back or forward, or the page behind it could not take the focus. When the page opens, the focus stays where the browser puts it. The title of the page names the view and then the app (“This project is not on this device – ”, with the app's name), the first page only the app (M00-05d).
- Focus is never hidden behind sticky bars or the keyboard accessory bar (WCAG 2.4.11): scroll padding equals the height of overlays.

### Screen readers

- **Sketch editor**: nested list semantics (`ul`/`li`); each block announces its type through a visually hidden prefix ("Claim:", "Question:"), its level, and collapsed state on its toggle button. Section headings are real headings with their number.
- **Outline sidebar**: ARIA tree (`tree`/`treeitem`, `aria-level`, `aria-expanded`, `aria-setsize`, `aria-posinset`).
- **Text editor**: semantic paragraphs, headings, lists; footnote markers are buttons labelled "Footnote 3" that open an accessible popover; citations announce their formatted text.
- **Margin rail**: markers are buttons with full labels ("3 earlier versions", "AI-suggested sentence, accepted 12 May").
- **Live regions** (polite, throttled): save state changes that need attention, toasts, drag-and-drop announcements, review-dialog counts, check results.
- **Mathematics**: rendered with MathML for assistive technology; the visual math editor exposes its speech output.
- **Canvas**: an equivalent list view (cards grouped by frame, edges as "A supports B"); arrow keys move focus to the nearest card in that direction; Enter edits; every card action is available from a menu.
- **Diffs**: insertions and deletions announced as such, not only coloured.

### Visual

- Contrast per [design-system.md](design-system.md#colour); meaning never by colour alone.
- Text resizable to 200 % without loss; reflow at 320 CSS px width without horizontal scrolling (except the canvas and tables, which scroll inside their own region).
- Respects OS text size (rem-based sizing; Dynamic Type on iOS via `-apple-system-body` where applicable).
- `forced-colors` (Windows high contrast) supported: system colours, visible borders and focus.
- `prefers-reduced-motion`, `prefers-contrast`, `prefers-color-scheme` honoured.
- Target sizes ≥ 24 × 24 px (WCAG 2.5.8); touch ≥ 44 × 44 px.

### Cognitive

- Plain language, one name per concept, consistent placement of help (WCAG 3.2.6).
- Undo everywhere; no time limits (focus timers are optional and never block), except for toasts, which go after 8 s unless they are in use and never say or offer anything that is nowhere else ([components.md](components.md#toast)).
- No redundant entry: once entered data (e.g. author names) is offered again (WCAG 3.3.7).
- No authentication at all (nothing to fail in WCAG 3.3.8).
- Reading support: writing font and spacing controls, Atkinson Hyperlegible Next option, optional line focus (highlight the current line), read-aloud (TXT-17).

### Exported documents

- Real heading structure, list structure, table headers, figure alt texts, document language tags.
- Word export uses built-in heading and caption styles; PDF export is tagged where the Typst version supports it; HTML export follows the same rules as the app.

## Testing

| Level | What | When |
|---|---|---|
| Lint | `eslint-plugin-jsx-a11y` | Every commit |
| Automated | axe-core via Playwright on every view, every dialog and the `/dev/gallery` states, light/dark/high contrast/reading room, LTR/RTL; in every engine, the gallery in Firefox and WebKit in light and forced colours only | CI on every PR |
| Keyboard script | Playwright test performs T1–T5 of the usability protocol with keyboard only | CI |
| Manual screen reader | NVDA + Firefox (Windows), VoiceOver + Safari (macOS), VoiceOver (iOS), TalkBack (Android), Orca (Linux) — core flows | Before releases, by someone other than the maintainer (D-14; who is open). Until done, reported as missing |
| Zoom and reflow | 200 % and 400 % zoom, 320 px width | Each milestone end |
| Forced colours | Windows high contrast | Before releases |

Defects that block a core flow for assistive-technology users are release blockers.
