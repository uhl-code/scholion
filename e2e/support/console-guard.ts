// The console guard of every end-to-end test (docs/tech/quality.md#end-to-end-tests): the
// definition of done allows no console errors or warnings.
import type { BrowserContext, ConsoleMessage, WebError } from '@playwright/test';

/** Console calls that fail a test. */
const FAILING = new Set<ReturnType<ConsoleMessage['type']>>(['error', 'warning', 'assert']);

export interface ConsoleGuard {
  /** What the browser reported so far, as paragraphs of a failure message; empty when nothing. */
  readonly report: () => string[];
}

/**
 * Collects console errors, warnings and failed `console.assert` calls of every page and worker in
 * `context`, and every uncaught error or unhandled rejection.
 */
export function watchConsole(context: BrowserContext): ConsoleGuard {
  const problems: string[] = [];
  context.on('console', (message: ConsoleMessage) => {
    if (!FAILING.has(message.type())) return;
    const { url, lineNumber } = message.location();
    const source = url === '' ? '' : ` (${url}:${String(lineNumber + 1)})`;
    const method = message.type() === 'warning' ? 'warn' : message.type();
    problems.push(`console.${method}: ${message.text()}${source}`);
  });
  context.on('weberror', (webError: WebError) => {
    const error = webError.error();
    const page = webError.page()?.url();
    problems.push(
      `uncaught ${error.name}: ${error.message}${page === undefined ? '' : ` (${page})`}`,
    );
  });
  return {
    report: () =>
      problems.length === 0
        ? []
        : [
            `Console guard: the browser reported ${String(problems.length)} error(s) or warning(s); the definition of done allows none (docs/tech/quality.md):`,
            ...problems.map((problem) => `  ${problem}`),
          ],
  };
}
