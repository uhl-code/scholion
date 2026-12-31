// The sketch outliner of the spike lab by touch (M00-11c, ADR-0004), on the phone and tablet
// projects only (support/projects.ts): swipe a block to indent or outdent it, tap its marker to zoom
// and its toggle to collapse, and the keyboard accessory bar while editing. Playwright can tap but
// not drag a finger, so in Chromium a swipe is real touch through the DevTools Protocol — the
// browser then also applies the editor's `touch-action` — and in Firefox and WebKit, which have no
// such protocol here, it is the pointer events a finger would cause, dispatched on the block.
import type { Locator, Page } from '@playwright/test';
import { expectNoAxeViolations } from '../support/axe.ts';
import { LAB_ORIGIN } from '../support/lab.ts';
import { expect, test } from '../support/test.ts';

/** A finger's swipe, in steps of 6 px, one a frame, as a moving finger reports them. */
const STEP_PX = 6;
const FRAME_MS = 16;
/** Frames the finger rests before it lifts. */
const REST_FRAMES = 5;

/** Close to the screen edge, where the system's gestures start (touch.ts: SCREEN_EDGE_PX, 24). */
const AT_THE_EDGE_PX = 20;

interface Swipe {
  /** Movement toward the right in CSS pixels; negative toward the left. */
  readonly across: number;
  /** Movement downwards; negative upwards. */
  readonly along?: number;
  /** Where the finger goes down, if not inside the text near its start. */
  readonly x?: number;
  /** Runs while the finger rests, before it lifts. */
  readonly beforeLift?: () => Promise<void>;
}

async function swipe(page: Page, browserName: string, target: Locator, move: Swipe): Promise<void> {
  const box = await target.boundingBox();
  if (box === null) throw new Error('The block to swipe is not on screen.');
  const x = move.x ?? box.x + Math.min(box.width / 2, 40);
  const y = box.y + box.height / 2;
  const along = move.along ?? 0;
  const steps = Math.max(1, Math.round(Math.hypot(move.across, along) / STEP_PX));
  const points = Array.from({ length: steps }, (_, index) => ({
    x: x + (move.across * (index + 1)) / steps,
    y: y + (along * (index + 1)) / steps,
  }));
  if (browserName === 'chromium') {
    // A finger reports a move every frame and rests a moment before it lifts. Lifted while still
    // moving, Chromium starts a fling and swallows the next tap, which stops it (ADR-0004, M00-11c).
    const cdp = await page.context().newCDPSession(page);
    const start = Date.now() / 1000;
    const at = (frames: number) => start + (frames * FRAME_MS) / 1000;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y }],
      timestamp: at(0),
    });
    for (const [index, point] of points.entries()) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [point],
        timestamp: at(index + 1),
      });
    }
    const rest = points.at(-1) ?? { x, y };
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [rest],
      timestamp: at(points.length + REST_FRAMES),
    });
    await move.beforeLift?.();
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
      timestamp: at(points.length + REST_FRAMES + 1),
    });
    await cdp.detach();
    return;
  }
  const pointer = (clientX: number, clientY: number) => ({
    pointerId: 7,
    pointerType: 'touch',
    isPrimary: true,
    clientX,
    clientY,
  });
  await target.dispatchEvent('pointerdown', pointer(x, y));
  for (const point of points) await target.dispatchEvent('pointermove', pointer(point.x, point.y));
  await move.beforeLift?.();
  const last = points.at(-1) ?? { x, y };
  await target.dispatchEvent('pointerup', pointer(last.x, last.y));
}

const editor = (page: Page) => page.getByRole('textbox', { name: 'Sketch' });
const line = (page: Page, text: string) => page.getByText(text, { exact: true });
/** The list item of the block whose own line is `text`, not one of its ancestors. */
const blockOf = (page: Page, text: string) => line(page, text).locator('xpath=ancestor::li[1]');
const levelOf = (page: Page, text: string) => blockOf(page, text).getAttribute('aria-level');
const bar = (page: Page) => page.getByRole('toolbar', { name: 'Editing' });

/** How far the caret's bottom lies above the bar's top; negative when the bar covers it. */
async function caretClearance(page: Page): Promise<number> {
  const top = (await bar(page).boundingBox())?.y ?? 0;
  const bottom = await page.evaluate(() => {
    const selection = document.getSelection();
    if (selection === null || selection.rangeCount === 0) return Number.POSITIVE_INFINITY;
    const range = selection.getRangeAt(0);
    const rect = range.getClientRects()[0] ?? range.getBoundingClientRect();
    if (rect.height > 0) return rect.bottom;
    // A collapsed range at a line's edge has no box in some engines: take the caret's line.
    const anchor = selection.anchorNode;
    const element = anchor instanceof Element ? anchor : (anchor?.parentElement ?? null);
    return element?.closest('p')?.getBoundingClientRect().bottom ?? Number.POSITIVE_INFINITY;
  });
  return top - bottom;
}

const CLAIM = 'Yes: the estate passes as a whole, debts included.';
const CONTRA = 'Unless the obligation was strictly personal.';
const CONTRA_CHILD = 'Service contracts end with death, § 613 BGB';
const LIABILITY = 'Liability for the estate’s debts, § 1967 BGB';
const LIMITATION = 'Limitation periods';
const DEFINITION = 'Legacy is not the same as inheritance';

/** The two ways the lab stores the outline's blocks (spikes/editor/src/sketch-binding.ts). */
const STORAGES = [
  {
    name: 'loro-prosemirror',
    query: '',
    consoleExceptions: [
      {
        line: 'console.error: Cannot find the loroNode',
        reason:
          'loro-prosemirror 0.4.4 logs it when the editor starts on an empty sketch and for blocks created in the same transaction (ADR-0004, gap 7)',
      },
    ],
  },
  { name: 'a Loro tree (M00-11l)', query: '?blocks=tree', consoleExceptions: [] },
];

for (const { name, query, consoleExceptions } of STORAGES) {
  test.describe(`blocks in ${name}`, () => {
    test.use({ consoleExceptions });

    test.beforeEach(async ({ page }) => {
      await page.goto(`${LAB_ORIGIN}/outliner/${query}`);
      await expect(line(page, DEFINITION)).toBeVisible();
    });

    test('M00-11c a swipe toward the inline end indents a block with its children, back outdents it, each one undo step', async ({
      page,
      browserName,
    }) => {
      await expect(blockOf(page, CONTRA)).toHaveAttribute('aria-level', '2');

      await swipe(page, browserName, line(page, CONTRA), { across: 60 });
      // Under the claim above it, as its last child, with its own child one level deeper.
      await expect(blockOf(page, CONTRA)).toHaveAttribute('aria-level', '3');
      await expect(blockOf(page, CONTRA_CHILD)).toHaveAttribute('aria-level', '4');
      await expect(blockOf(page, CLAIM).getByText(CONTRA)).toBeVisible();
      // A swipe opens no keyboard.
      await expect(editor(page)).not.toBeFocused();

      await swipe(page, browserName, line(page, CONTRA), { across: -60 });
      await expect(blockOf(page, CONTRA)).toHaveAttribute('aria-level', '2');
      await expect(blockOf(page, CONTRA_CHILD)).toHaveAttribute('aria-level', '3');

      // A finger is never quite level: 8 px down over 60 px across is still a swipe.
      await swipe(page, browserName, line(page, LIABILITY), { across: -60, along: 8 });
      await expect(blockOf(page, LIABILITY)).toHaveAttribute('aria-level', '2');
      await line(page, LIABILITY).tap();
      await bar(page).getByRole('button', { name: 'Undo' }).tap();
      await expect(blockOf(page, LIABILITY)).toHaveAttribute('aria-level', '3');
    });

    test('M00-11c a swipe starts only after 12 px of clearly horizontal movement and never at the screen edge', async ({
      page,
      browserName,
    }) => {
      const width = page.viewportSize()?.width ?? 0;
      const before = await Promise.all(
        [CONTRA, LIABILITY, DEFINITION].map((text) => levelOf(page, text)),
      );

      await swipe(page, browserName, line(page, CONTRA), { across: 10 });
      await swipe(page, browserName, line(page, CONTRA), { across: -10 });
      // Not clearly horizontal: less than twice as far across as down, a scroll and not a swipe.
      await swipe(page, browserName, line(page, LIABILITY), { across: -40, along: 25 });
      await swipe(page, browserName, line(page, DEFINITION), { across: 60, x: AT_THE_EDGE_PX });
      await swipe(page, browserName, line(page, CONTRA), {
        across: -60,
        x: width - AT_THE_EDGE_PX,
      });

      const after = await Promise.all(
        [CONTRA, LIABILITY, DEFINITION].map((text) => levelOf(page, text)),
      );
      expect(after).toEqual(before);
    });

    test('M00-11c a swipe shows only a move that can happen, before the finger lifts', async ({
      page,
      browserName,
    }) => {
      const QUESTION = 'Does the heir have to perform the contract?';
      // The first block cannot go deeper: nothing is shown, nothing happens.
      await swipe(page, browserName, line(page, QUESTION), {
        across: 60,
        beforeLift: async () => {
          await expect(blockOf(page, QUESTION)).not.toHaveAttribute('data-swipe');
        },
      });
      await expect(blockOf(page, QUESTION)).toHaveAttribute('aria-level', '1');

      await swipe(page, browserName, line(page, CONTRA), {
        across: 60,
        beforeLift: async () => {
          await expect(blockOf(page, CONTRA)).toHaveAttribute('data-swipe', 'indent');
          await expect(blockOf(page, CONTRA)).toHaveAttribute('aria-level', '2');
        },
      });
      await expect(blockOf(page, CONTRA)).not.toHaveAttribute('data-swipe');
      await expect(blockOf(page, CONTRA)).toHaveAttribute('aria-level', '3');
    });

    test('M00-11c in right-to-left text a swipe to the left indents, to the right outdents', async ({
      page,
      browserName,
    }) => {
      await page.evaluate(() => {
        document.documentElement.dir = 'rtl';
      });
      // From the middle of the screen, where right-aligned text keeps the line under the finger.
      const x = (page.viewportSize()?.width ?? 0) / 2;
      await swipe(page, browserName, line(page, CONTRA), { across: -60, x });
      await expect(blockOf(page, CONTRA)).toHaveAttribute('aria-level', '3');
      await swipe(page, browserName, line(page, CONTRA), { across: 60, x });
      await expect(blockOf(page, CONTRA)).toHaveAttribute('aria-level', '2');
    });

    test('M00-11c tapping the marker zooms into the block without opening the keyboard, the toggle collapses it', async ({
      page,
    }) => {
      await blockOf(page, CLAIM).getByRole('button', { name: 'Zoom in' }).first().tap();
      const path = page.getByRole('navigation', { name: 'Zoom path' });
      await expect(path).toBeVisible();
      await expect(line(page, DEFINITION)).toBeHidden();
      await expect(line(page, LIABILITY)).toBeVisible();
      await expect(editor(page)).not.toBeFocused();
      await expectNoAxeViolations(page);
      for (const entry of await path.getByRole('button').all()) {
        const box = await entry.boundingBox();
        expect(box?.width).toBeGreaterThanOrEqual(44);
        expect(box?.height).toBeGreaterThanOrEqual(44);
      }
      await path.getByRole('button', { name: 'Sketch' }).tap();
      await expect(path).toBeHidden();
      await expect(line(page, DEFINITION)).toBeVisible();

      const toggle = blockOf(page, CLAIM).getByRole('button', { name: 'Collapse' }).first();
      await toggle.tap();
      await expect(line(page, LIABILITY)).toBeHidden();
      const expand = blockOf(page, CLAIM).getByRole('button', { name: 'Expand' }).first();
      await expect(expand).toHaveAttribute('aria-expanded', 'false');
      await expand.tap();
      await expect(line(page, LIABILITY)).toBeVisible();
      await expect(editor(page)).not.toBeFocused();
    });

    test('M00-11c the accessory bar shows while editing by touch and runs the structural commands, keeping the keyboard', async ({
      page,
    }) => {
      await expect(bar(page)).toBeHidden();
      await line(page, DEFINITION).tap();
      await expect(editor(page)).toBeFocused();
      await expect(bar(page)).toBeVisible();
      const button = (name: string) => bar(page).getByRole('button', { name, exact: true });
      const topLevel = page.getByRole('listitem', { level: 1 });
      // Loading the example is no edit: nothing to undo yet.
      await expect(button('Undo')).toBeDisabled();
      await expectNoAxeViolations(page);

      await button('Indent').tap();
      // Under the collapsed block above it, which opens.
      await expect(blockOf(page, DEFINITION)).toHaveAttribute('aria-level', '2');
      await expect(blockOf(page, LIMITATION).getByText(DEFINITION)).toBeVisible();
      await expect(editor(page)).toBeFocused();
      await button('Outdent').tap();
      await expect(blockOf(page, DEFINITION)).toHaveAttribute('aria-level', '1');

      await button('Move up').tap();
      await expect(topLevel.nth(1)).toContainText(DEFINITION);
      await button('Move down').tap();
      await expect(topLevel.nth(2)).toContainText(DEFINITION);
      await button('Undo').tap();
      await expect(topLevel.nth(1)).toContainText(DEFINITION);
      await button('Redo').tap();
      await expect(topLevel.nth(2)).toContainText(DEFINITION);
      await expect(editor(page)).toBeFocused();

      // In the first block nothing can go up or deeper.
      await line(page, 'Does the heir have to perform the contract?').tap();
      await expect(button('Move up')).toBeDisabled();
      await expect(button('Indent')).toBeDisabled();
      await expect(button('Move down')).toBeEnabled();

      await button('Hide keyboard').tap();
      await expect(editor(page)).not.toBeFocused();
      await expect(bar(page)).toBeHidden();
    });

    test('M00-11c the accessory bar never covers the line the caret is in', async ({ page }) => {
      // The last block sits at the bottom of the screen, where the bar appears.
      await line(page, DEFINITION).tap();
      await expect(bar(page)).toBeVisible();
      await expect.poll(() => caretClearance(page)).toBeGreaterThanOrEqual(0);
      await page.keyboard.press('End');
      await page.keyboard.type(', and a legatee is not an heir');
      await expect.poll(() => caretClearance(page)).toBeGreaterThanOrEqual(0);
      await page.keyboard.press('Enter');
      await page.keyboard.type('A new block');
      await expect.poll(() => caretClearance(page)).toBeGreaterThanOrEqual(0);
    });

    test('M00-11c markers, toggles and the accessory bar are touch targets of at least 44 × 44 px, the bar within 320 px', async ({
      page,
    }) => {
      // The narrowest screen the app supports (AGENTS.md): the whole bar stays on it.
      await page.setViewportSize({ width: 320, height: 640 });
      await line(page, DEFINITION).tap();
      await expect(bar(page)).toBeVisible();
      const targets = [
        ...(await editor(page).getByRole('button').all()),
        ...(await bar(page).getByRole('button').all()),
      ];
      expect(targets.length).toBeGreaterThan(10);
      for (const target of targets) {
        const box = await target.boundingBox();
        const name = await target.getAttribute('aria-label');
        expect(box?.width, `${name ?? 'button'} width`).toBeGreaterThanOrEqual(44);
        expect(box?.height, `${name ?? 'button'} height`).toBeGreaterThanOrEqual(44);
      }
      for (const target of await bar(page).getByRole('button').all()) {
        const box = await target.boundingBox();
        const name = await target.getAttribute('aria-label');
        expect(box?.x, `${name ?? 'button'} start`).toBeGreaterThanOrEqual(0);
        expect((box?.x ?? 0) + (box?.width ?? 0), `${name ?? 'button'} end`).toBeLessThanOrEqual(
          320,
        );
      }
    });
  });
}
