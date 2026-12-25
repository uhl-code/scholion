// The regions of the app at the widths of docs/ux/principles-and-layout.md#breakpoints-and-layouts.
// The first page fills only bar and view; what M01 puts into the others stands here as stand-ins.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../index.css';
import { AppFrame } from './app-frame.tsx';

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute('dir');
  delete document.documentElement.dataset['theme'];
  scrollTo(0, 0);
});

function renderFrame({ lines = 1 } = {}): void {
  render(
    <AppFrame
      bar={<p>bar</p>}
      sidebar={<nav aria-label="outline">outline</nav>}
      inspector={<aside aria-label="inspector">inspector</aside>}
      navigation={<nav aria-label="views">views</nav>}
    >
      {Array.from({ length: lines }, (_, line) => (
        <p key={line}>line {line}</p>
      ))}
    </AppFrame>,
  );
}

const box = (role: string, name?: string): DOMRect =>
  screen.getByRole(role, name === undefined ? {} : { name }).getBoundingClientRect();
const shown = (role: string, name: string): boolean => screen.queryByRole(role, { name }) !== null;
const overflow = (): number =>
  document.documentElement.scrollWidth - document.documentElement.clientWidth;

describe('the regions of the frame', () => {
  it.each([
    [320, { panes: false, navigation: true }],
    [599, { panes: false, navigation: true }],
    [600, { panes: false, navigation: false }],
    [1023, { panes: false, navigation: false }],
    [1024, { panes: true, navigation: false }],
    [1440, { panes: true, navigation: false }],
    [2560, { panes: true, navigation: false }],
  ])('M00-05a at %i px', async (width, { panes, navigation }) => {
    await page.viewport(width, 700);
    renderFrame();

    expect(shown('navigation', 'outline')).toBe(panes);
    expect(shown('complementary', 'inspector')).toBe(panes);
    expect(shown('navigation', 'views')).toBe(navigation);
    expect(overflow()).toBe(0);
    const main = box('main');
    expect([main.left, main.right]).toEqual(panes ? [264, width - 340] : [0, width]);
    if (navigation) expect(box('navigation', 'views').bottom).toBeCloseTo(700, 0);
  });

  it('I18N-03 change sides on a page from right to left', async () => {
    await page.viewport(1440, 700);
    document.documentElement.dir = 'rtl';
    renderFrame();

    expect(box('navigation', 'outline').right).toBe(1440);
    expect(box('complementary', 'inspector').left).toBe(0);
    expect([box('main').left, box('main').right]).toEqual([340, 1440 - 264]);
  });

  it('M00-05a take no room without content', async () => {
    await page.viewport(1440, 700);
    render(<AppFrame bar={<p>bar</p>}>view</AppFrame>);

    const main = box('main');
    expect([main.left, main.right, main.bottom]).toEqual([0, 1440, 700]);
  });

  it('M00-05a stay in place while a long view scrolls', async () => {
    await page.viewport(1024, 500);
    renderFrame({ lines: 200 });
    const before = [box('banner'), box('navigation', 'outline'), box('complementary', 'inspector')];
    scrollTo(0, 1000);

    expect(scrollY).toBe(1000);
    const after = [box('banner'), box('navigation', 'outline'), box('complementary', 'inspector')];
    expect(after.map(({ top }) => top)).toEqual(before.map(({ top }) => top));
    expect(box('main').top).toBeLessThan(-900);

    await page.viewport(390, 500);
    expect(box('navigation', 'views').bottom).toBeCloseTo(500, 0);
  });

  it('M00-05a the bar leaves a low window with the page, of which it would cover too much', async () => {
    await page.viewport(568, 320);
    renderFrame({ lines: 200 });
    scrollTo(0, 300);

    expect(box('banner').bottom).toBeLessThanOrEqual(0);
  });

  it('A11Y-02 a focused element never ends up behind the bar', async () => {
    await page.viewport(1024, 500);
    render(
      <AppFrame bar={<p style={{ height: 48 }}>bar</p>}>
        {Array.from({ length: 60 }, (_, index) => (
          <button key={index} style={{ height: 32 }}>
            {index}
          </button>
        ))}
      </AppFrame>,
    );
    scrollTo(0, document.documentElement.scrollHeight);
    const covered: string[] = [];
    for (const button of screen.getAllByRole('button').reverse()) {
      button.focus();
      // WebKit scrolls with the next frame.
      await new Promise((resolve) => {
        requestAnimationFrame(resolve);
      });
      // The ring stands 4 px around the element.
      if (button.getBoundingClientRect().top - 4 < box('banner').bottom)
        covered.push(button.textContent);
    }
    // The first one touches the bar where the page begins; nothing covers it there.
    expect(scrollY).toBe(0);
    expect(covered).toEqual(['0']);
  });

  it('M00-05a the edge of the bar shows only where bar and page have the same colour', async () => {
    await page.viewport(390, 700);
    render(<AppFrame bar={<p style={{ height: 48 }}>bar</p>}>view</AppFrame>);
    const edge = () => getComputedStyle(screen.getByRole('banner'), '::after');
    const looks = () => [edge().borderBottomColor, edge().borderBottomWidth];
    for (const [theme, look] of [
      ['light', ['rgba(0, 0, 0, 0)', '1px']],
      ['high-contrast', ['rgb(0, 0, 0)', '2px']],
    ] as const) {
      document.documentElement.dataset['theme'] = theme;
      expect(looks(), theme).toEqual(look);
      // Inside the bar, so that no theme changes its height.
      expect(box('banner').height, theme).toBe(48);
    }
  });
});
