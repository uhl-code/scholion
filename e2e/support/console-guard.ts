// The console guard of every end-to-end test (docs/tech/quality.md#end-to-end-tests): the
// definition of done allows no console errors or warnings.
import type { BrowserContext, ConsoleMessage, WebError } from '@playwright/test';

/** Console calls that fail a test. */
const FAILING = new Set<ReturnType<ConsoleMessage['type']>>(['error', 'warning', 'assert']);

/**
 * A console message a spec expects: a known bug of code that is not the app's (a spike's library),
 * recorded where `reason` says. It must match the message exactly, as the report would print it
 * without its source, such as `console.error: Cannot find the loroNode`; anything else still fails.
 */
export interface ConsoleException {
  readonly line: string;
  readonly reason: string;
}

export interface ConsoleGuard {
  /** What the browser reported so far, as paragraphs of a failure message; empty when nothing. */
  readonly report: () => string[];
}

/**
 * Collects console errors, warnings and failed `console.assert` calls of every page and worker in
 * `context`, and every uncaught error or unhandled rejection; console messages that equal one of
 * `exceptions` are left out.
 */
export function watchConsole(
  context: BrowserContext,
  exceptions: readonly ConsoleException[] = [],
): ConsoleGuard {
  const problems: string[] = [];
  context.on('console', (message: ConsoleMessage) => {
    if (!FAILING.has(message.type())) return;
    const { url, lineNumber } = message.location();
    const source = url === '' ? '' : ` (${url}:${String(lineNumber + 1)})`;
    const method = message.type() === 'warning' ? 'warn' : message.type();
    const line = `console.${method}: ${message.text()}`;
    if (exceptions.some((exception) => exception.line === line)) return;
    problems.push(`${line}${source}`);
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
