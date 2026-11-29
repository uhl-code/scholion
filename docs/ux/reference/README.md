# Reference screens

`index.html` draws the main screens of Scholion at real device size with the real tokens: first run, sketch, split view with margin rail and sentence history, dispute editor (iPad), three phone screens (sketch with capture button, text with history sheet, lock screen), command palette and AI review — plus a token sheet. Content comes from the law sample project.

They show the intended quality level: hierarchy, spacing, typography, colour, tone. The specifications in [design-system.md](../design-system.md) and [components.md](../components.md) remain authoritative; where they and the reference disagree, fix whichever is wrong in the same commit.

## Use in reviews

- Open with Playwright at a viewport of 1600 × 1000 so desktop screens render at 100 %; each screen is a `.stage` element that can be captured on its own.
- `?theme=light` or `?theme=dark` fixes the theme; anchors (`#skizze`, `#geteilt`, `#meinungsstreit`, `#handy`, `#palette`, `#ki`, `#erster-start`, `#tokens`) jump to a screen.
- `/ux-review` puts the implemented screen next to its reference and lists the differences.

## Fonts

The page loads Atkinson Hyperlegible Next and Source Serif 4 from Google Fonts for convenience. The app itself self-hosts its fonts (M00-05); once that exists, switch this page to the self-hosted files so the reference works offline and without third-party requests.

## Keeping it current

When a component specification changes, update the affected reference screen in the same commit. New major screens (sources library, canvas, export dialog) get a reference screen before they are built.
