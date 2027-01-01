// The stand-ins of font-stand-ins.css (docs/ux/design-system.md, "Typefaces"): text set in them takes the
// room it takes in the typeface itself, so that nothing jumps when the file has loaded.
import { expect, it } from 'vitest';
import { server } from 'vitest/browser';
import tokens from '../tokens.json' with { type: 'json' };
import './font-stand-ins.css';
import './fonts.css';

const TEXT =
  'Fraglich ist, ob der Täter den Tatbestand der räuberischen Erpressung verwirklicht hat. The question whether a claim is well founded depends on the sources it rests on.';

interface Use {
  readonly label: string;
  readonly font: keyof typeof tokens.fonts;
  readonly size: number;
  readonly weight: number;
  readonly style: 'normal' | 'italic';
}

/** Every step of the type scale, on the desktop and on the phone, and what the scale leaves out. */
const USES: readonly Use[] = [
  ...Object.entries(tokens.text).flatMap(([label, text]) => {
    const font = label.startsWith('ui-') ? ('ui' as const) : ('writing' as const);
    const use: Use = { label, font, size: text.size, weight: text.weight, style: 'normal' };
    return 'phone' in text
      ? [use, { ...use, label: `${label} on a phone`, size: text.phone.size }]
      : [use];
  }),
  { label: 'emphasis in prose', font: 'writing', size: 18, weight: 400, style: 'italic' },
  { label: 'strong text in prose', font: 'writing', size: 18, weight: 700, style: 'normal' },
  { label: 'a button', font: 'ui', size: 15, weight: 500, style: 'normal' },
  { label: 'code', font: 'code', size: 14, weight: 400, style: 'normal' },
];

/**
 * Width and height of one line of the sample in a loaded font, in em. Measured at ten times the
 * size, because a browser may round every glyph to whole pixels (Chromium on Linux does); the
 * optical size stays that of the text.
 */
function measure(family: string, { size, weight, style }: Use): { width: number; height: number } {
  const line = document.createElement('span');
  line.textContent = TEXT;
  line.style.cssText = `position: absolute; white-space: nowrap; font: ${style} ${String(weight)} ${String(size * 10)}px '${family}'; font-variation-settings: 'opsz' ${String(size)}`;
  document.body.append(line);
  const { width, height } = line.getBoundingClientRect();
  line.remove();
  return { width: width / size / 10, height: height / size / 10 };
}

/** Whether the system has the font a stand-in names; a browser reports a missing one as an error. */
async function load(family: string, { style, weight }: Use): Promise<boolean> {
  try {
    const faces = await document.fonts.load(`${style} ${String(weight)} 16px '${family}'`, TEXT);
    return faces.length > 0;
  } catch {
    return false;
  }
}

it.each(USES)('M00-05b a stand-in takes the room of the typeface: $label', async (use) => {
  const { family, fallbacks } = tokens.fonts[use.font];
  expect(await load(family, use), `${family} loads`).toBe(true);
  const own = measure(family, use);
  let found = 0;
  for (const { name } of fallbacks) {
    const fallback = `${family} Fallback ${name}`;
    if (!(await load(fallback, use))) continue;
    found += 1;
    const other = measure(fallback, use);
    expect(Math.abs(other.width / own.width - 1), `${fallback}, width`).toBeLessThan(0.02);
    expect(Math.abs(other.height - own.height), `${fallback}, height`).toBeLessThan(0.02);
  }
  // WebKit on Linux finds regular fonts by name, but no bold or italic ones; Safari finds all.
  const named = use.style === 'normal' && use.weight < 600;
  if (!named && server.browser === 'webkit' && server.platform === 'linux') return;
  expect(
    found,
    `no stand-in for ${family} on this system: install Arial, Times New Roman and Courier New or the Liberation fonts`,
  ).toBeGreaterThan(0);
});
