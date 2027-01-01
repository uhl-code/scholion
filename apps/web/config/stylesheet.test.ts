// The stylesheet of the real build (docs/ux/design-system.md): Tailwind writes it from the classes
// in the code, so what holds for every rule is checked on its result.
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { beforeAll, describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/**
 * Declarations that name a left or a right side. A page from right to left mirrors only what names
 * a start or an end (docs/tech/i18n.md).
 */
function physicalDeclarations(css: string): string[] {
  const side =
    /(?<![\w-])(?:(?:scroll-)?(?:margin|padding)-(?:left|right)|border-(?:left|right)(?:-(?:color|style|width))?|border-(?:top|bottom)-(?:left|right)-radius|left|right)\s*:[^;}]*|(?<![\w-])(?:float|clear|text-align)\s*:\s*(?:left|right)\b[^;}]*/g;
  return [...css.matchAll(side)].map(([declaration]) => declaration);
}

describe('the search for physical sides', () => {
  it('I18N-03 finds every declaration that a mirrored page would not mirror', () => {
    const physical = [
      'margin-left:1px',
      'padding-right: 2px',
      'scroll-margin-left:0',
      'border-left:1px solid red',
      'border-right-width:2px',
      'border-top-left-radius:4px',
      'left:0',
      'right: 3px',
      'float:left',
      'text-align: right',
    ];
    for (const declaration of physical) {
      expect(physicalDeclarations(`a{color:red;${declaration}}`)).toEqual([declaration]);
      expect(physicalDeclarations(`a{${declaration};color:red}`)).toEqual([declaration]);
    }
  });

  it('I18N-03 leaves logical sides, the block axis and mere names alone', () => {
    const css = `a{margin-inline-start:1px;padding-inline:2px;inset-inline-end:0;border-start-start-radius:4px;top:0;margin-top:1px;text-align:start;float:inline-end;padding-inline:max(env(safe-area-inset-left),env(safe-area-inset-right));--left:1px;transition:left 1s}`;
    expect(physicalDeclarations(css)).toEqual([]);
  });
});

describe('the stylesheet of the app', () => {
  let css = '';
  let first = '';
  beforeAll(async () => {
    const result = await build({ root: ROOT, logLevel: 'silent', build: { write: false } });
    if (!('output' in result)) throw new Error('expected one build');
    css = result.output
      .flatMap((file) =>
        file.type === 'asset' && file.fileName.endsWith('.css') ? [String(file.source)] : [],
      )
      .join('\n');
    const source = (name: string | undefined): string => {
      const file = result.output.find(({ fileName }) => fileName === name);
      return file?.type === 'asset' ? String(file.source) : '';
    };
    const linked = /<link rel="stylesheet"[^>]* href="\/([^"]+)"/g;
    first = [...source('index.html').matchAll(linked)].map(([, name]) => source(name)).join('\n');
  }, 60_000);

  it('I18N-03 mirrors with the page: it names no left or right side', () => {
    expect(css).toContain('margin-inline');
    expect(physicalDeclarations(css)).toEqual([]);
  });

  it('M00-05a takes its values from the tokens and follows a theme of a part of the page', () => {
    // The value itself here, and `data-theme` could no longer change it.
    expect(css).toMatch(/\.bg-vellum\{background-color:var\(--color-vellum\)\}/);
    expect(css).toMatch(/\.z-bar\{z-index:var\(--layer-bar\)\}/);
    // Nothing of Tailwind's own theme: its colours are written in oklch, its sizes named text-sm.
    expect(css).not.toMatch(/oklch|--text-(?:xs|sm|base)\b|--color-(?:red|gray|slate)-\d/);
  });

  it('M00-07b names no font file in the part that the first paint waits for', () => {
    expect(first).toContain('@font-face');
    expect(first).not.toContain('.woff2');
    expect(css).toContain('.woff2');
  });

  it('M00-05a asks nobody for anything: every address in it is a file of the build', () => {
    const addresses = [...css.matchAll(/url\(\s*["']?([^"')]+)/g)].map(([, url]) => url ?? '');
    expect(addresses.length).toBeGreaterThan(5);
    expect(
      addresses.filter((url) => !/^(?:\/|\.\/)assets\/[\w.-]+$|^\.\/[\w.-]+$/.test(url)),
    ).toEqual([]);
    // The minifier writes some addresses without `url()`: `@import "…"`, `image-set("…" 1x)`.
    const rules = css.replaceAll(/\/\*[\s\S]*?\*\//g, '');
    expect(rules).not.toMatch(/@import|https?:|["'(]\s*\/\//);
  });
});
