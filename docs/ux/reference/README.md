# Reference screens

`index.html` draws the main screens of Scholion at real device size with the real tokens and typefaces: first run, sketch, split view with margin rail and sentence history, dispute editor (iPad), three phone screens (sketch with capture button, text with history sheet, lock screen), command palette and AI review — plus a token sheet. Content comes from the law sample project.

They show the intended quality level: hierarchy, spacing, typography, colour, tone. The specifications in [design-system.md](../design-system.md) and [components.md](../components.md) remain authoritative; where they and the reference disagree, fix whichever is wrong in the same commit.

## Use in reviews

- Open with Playwright at a viewport of 1600 × 1000 so desktop screens render at 100 %; each screen is a `.stage` element that can be captured on its own.
- `?theme=light`, `dark`, `high-contrast` or `reading-room` fixes the theme; anchors (`#skizze`, `#geteilt`, `#meinungsstreit`, `#handy`, `#palette`, `#ki`, `#erster-start`, `#tokens`) jump to a screen.
- `/ux-review` puts the implemented screen next to its reference and lists the differences.

## Tokens and fonts

The page takes the colours of its themes and its typefaces from `packages/ui/src/tokens.css` and `packages/ui/src/fonts.css`, the files the app uses; one colour of the segmented control in dark waits for its component (M00-06a). An end-to-end test checks that every token the page names exists, that its typefaces load, and that it asks no other site for anything. Sizes are written out in the page, as drawn; the documents have the last word on them. The font files lie in `node_modules`, so run `pnpm install` once before opening the page; without them it shows the stand-ins. Firefox may refuse fonts on a page opened as a file; then use a Chromium-based browser.

## Keeping it current

When a component specification changes, update the affected reference screen in the same commit. New major screens (sources library, canvas, export dialog) get a reference screen before they are built.
