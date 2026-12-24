// Contrast as WCAG 2.2 defines it, for the colour notations tokens.json allows.

export type Rgb = readonly [red: number, green: number, blue: number];

export function rgb(hex: string): Rgb {
  if (!/^#[0-9A-Fa-f]{6}$/.test(hex)) throw new Error(`${hex} is no #RRGGBB colour`);
  const channel = (start: number): number => Number.parseInt(hex.slice(start, start + 2), 16);
  return [channel(1), channel(3), channel(5)];
}

/** `share` of `color` over `ground`, as `color-mix(in srgb, …, transparent)` paints it. */
export function over(color: Rgb, share: number, ground: Rgb): Rgb {
  const mix = (index: 0 | 1 | 2): number => color[index] * share + ground[index] * (1 - share);
  return [mix(0), mix(1), mix(2)];
}

/** Relative luminance (WCAG 2.2, "relative luminance"). */
function luminance(color: Rgb): number {
  const linear = (channel: number): number => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(color[0]) + 0.7152 * linear(color[1]) + 0.0722 * linear(color[2]);
}

/** Contrast ratio (WCAG 2.2, "contrast ratio"): 1 to 21. */
export function contrast(a: Rgb, b: Rgb): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
