// The icons of the installed app and the favicon, drawn from the app mark (packages/ui) in the
// colours of the design tokens (docs/ux/design-system.md#imagery-app-icon-and-sound).
import { MARK_LINE, MARK_PAGE, MARK_SIZE, type RoundRect } from '@scholion/ui/app-mark-shape';
import { draw, encodePng, type Shape } from './png.ts';

/** The colours of an icon, each as `#RRGGBB`. */
export interface IconColors {
  readonly ground: string;
  readonly page: string;
  readonly edge: string;
  readonly line: string;
}

const grown = (rect: RoundRect, by: number): RoundRect => ({
  x: rect.x - by,
  y: rect.y - by,
  width: rect.width + 2 * by,
  height: rect.height + 2 * by,
  rx: rect.rx + by,
});

/** The page with its edge, which lies half inside and half outside of `MARK_PAGE`. */
const PAGE_OUTSIDE = grown(MARK_PAGE, 0.5);
const PAGE_INSIDE = grown(MARK_PAGE, -0.5);

/** `rect` of the mark's grid in an icon whose middle the mark takes, `share` as wide as the icon. */
function placed(rect: RoundRect, size: number, share: number): RoundRect {
  const unit = (size * share) / MARK_SIZE;
  const start = (size * (1 - share)) / 2;
  return {
    x: start + rect.x * unit,
    y: start + rect.y * unit,
    width: rect.width * unit,
    height: rect.height * unit,
    rx: rect.rx * unit,
  };
}

/**
 * Every system cuts a maskable icon to a shape of its own, at most down to a circle 80 % as wide as
 * the icon (W3C Web App Manifest, "Icon masks"). As wide a mark as fits into it with its corners.
 */
export const SAFE_SHARE = (() => {
  const half = PAGE_OUTSIDE.width / 2;
  const corner = (half - PAGE_OUTSIDE.rx) * Math.SQRT2 + PAGE_OUTSIDE.rx;
  return (0.4 * MARK_SIZE) / corner;
})();

function drawn(size: number, share: number, groundRadius: number, colors: IconColors): Uint8Array {
  const shapes: Shape[] = [
    { rect: { x: 0, y: 0, width: size, height: size, rx: groundRadius }, color: colors.ground },
    { rect: placed(PAGE_OUTSIDE, size, share), color: colors.edge },
    { rect: placed(PAGE_INSIDE, size, share), color: colors.page },
    { rect: placed(MARK_LINE, size, share), color: colors.line },
  ];
  return encodePng(size, draw(size, shapes));
}

/** For systems that show an icon as it is: its ground has round corners of its own. */
export const icon = (size: number, colors: IconColors): Uint8Array =>
  drawn(size, 0.7, size * 0.22, colors);

/** For systems that cut the icon to their own shape: the ground reaches every edge. */
export const maskableIcon = (size: number, colors: IconColors): Uint8Array =>
  drawn(size, SAFE_SHARE, 0, colors);

/** One colour has to carry the mark, so its lines are heavier than in the bar. */
const HEAVY_PAGE_INSIDE = grown(PAGE_OUTSIDE, -2);
const HEAVY_LINE = grown(MARK_LINE, 0.25);

/** Only the shape, for Android's themed icons: the system takes its opacity and colours it. */
export function monochromeIcon(size: number): Uint8Array {
  const color = '#000000';
  const shapes: Shape[] = [
    { rect: placed(PAGE_OUTSIDE, size, SAFE_SHARE), color },
    { rect: placed(HEAVY_PAGE_INSIDE, size, SAFE_SHARE), color: 'none' },
    { rect: placed(HEAVY_LINE, size, SAFE_SHARE), color },
  ];
  return encodePng(size, draw(size, shapes));
}

/**
 * The favicon: the mark on a grid of 16, so that every edge falls on a whole pixel of a tab at the
 * usual density. With a page of its own colour it shows on any tab, light or dark, whose colour no
 * page can ask for.
 */
export const favicon = ({ page, edge, line }: Omit<IconColors, 'ground'>): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">
  <rect x="0.5" y="0.5" width="15" height="15" rx="3" fill="${page}" stroke="${edge}" />
  <rect x="11" y="4" width="2" height="8" rx="1" fill="${line}" />
</svg>
`;
