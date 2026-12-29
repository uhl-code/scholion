import type { Locator, Page } from '@playwright/test';

/** Moves a finger down over an element, in steps of 50 ms, and lifts it; in no time without any. */
export const swipe = (target: Locator, down: number, steps: number) =>
  target.evaluate(
    async (element, way) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      const send = (type: string, moved: number) =>
        element.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            pointerId: 7,
            pointerType: 'touch',
            isPrimary: true,
            clientX: left + width / 2,
            clientY: top + height / 2 + moved,
          }),
        );
      send('pointerdown', 0);
      for (let step = 1; step <= way.steps; step += 1) {
        await new Promise((resume) => setTimeout(resume, 50));
        send('pointermove', (way.down * step) / way.steps);
      }
      if (way.steps === 0) send('pointermove', way.down);
      send('pointerup', way.down);
    },
    { down, steps },
  );

/** Moves a real finger from a place, which only Chromium can be told to do. */
export const realFinger = async (page: Page) => {
  const cdp = await page.context().newCDPSession(page);
  const pull = async (from: { x: number; y: number }, down: number) => {
    const touchPoints = (way: number) => [{ x: from.x, y: from.y + way }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touchPoints(0) });
    for (let step = 1; step <= 10; step += 1) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: touchPoints((down * step) / 10),
      });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  return { cdp, pull };
};
