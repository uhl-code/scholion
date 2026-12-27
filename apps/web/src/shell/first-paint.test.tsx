// index.html paints the bar before the app has loaded. If the two ever differ, the page jumps when
// the app takes over (docs/ux/design-system.md, craft checklist 4).
import { APP_NAME } from '@scholion/core';
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import page from '../../index.html?raw';
import { AppBar } from './app-bar.tsx';
import { AppFrame } from './app-frame.tsx';

afterEach(cleanup);

/** Elements with their classes and attributes, without the spaces between them. */
function outline(element: Element): string {
  const copy = element.cloneNode(true) as Element;
  const comments = document.createTreeWalker(copy, NodeFilter.SHOW_COMMENT);
  const found: Node[] = [];
  while (comments.nextNode() !== null) found.push(comments.currentNode);
  for (const comment of found) comment.parentNode?.removeChild(comment);
  return copy.outerHTML.replaceAll(/\s+/g, ' ').replaceAll(/ ?([<>]) ?/g, '$1');
}

it('M00-05a the first paint is the frame and the bar of the app, without their contents', () => {
  const { container } = render(
    <AppFrame bar={<AppBar>{null}</AppBar>}>
      <></>
    </AppFrame>,
  );
  // The place of the controls is lower than the name while it is empty.
  container.querySelector('header .flex-1')?.remove();

  // Only the part of the app: a whole document would fetch its stylesheet.
  const painted = new DOMParser().parseFromString(
    page
      .slice(page.indexOf('<div id="root">'), page.indexOf('<script'))
      .replaceAll('%APP_NAME%', APP_NAME),
    'text/html',
  );
  for (const only of painted.querySelectorAll('#not-loaded, noscript')) only.remove();
  const frame = painted.querySelector('#root > div');
  expect(frame && outline(frame)).toBe(outline(container.firstElementChild ?? container));
});
