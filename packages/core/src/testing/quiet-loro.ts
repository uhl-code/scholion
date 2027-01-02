// For tests that bring Loro to a panic.
import { vi } from 'vitest';

/** The core compiles without the types of a browser or Node. */
const { console, WebAssembly } = globalThis as unknown as {
  console: Record<'log' | 'warn' | 'error', (...args: unknown[]) => void>;
  WebAssembly: { RuntimeError: new (message: string) => Error };
};

/** What WebAssembly throws when it stops in the middle of its work. */
export const trap = (message: string): Error => new WebAssembly.RuntimeError(message);

/** Loro reports a panic on the console, which would fail the test. */
export function quietLoro(): readonly string[] {
  const messages: string[] = [];
  for (const method of ['log', 'warn', 'error'] as const) {
    vi.spyOn(console, method).mockImplementation((...args) => {
      messages.push(args.map(String).join(' '));
    });
  }
  return messages;
}
