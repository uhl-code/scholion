// When nothing may be written in an open project any more (docs/tech/data-model.md#commands).

/**
 * Loro has failed in the middle of its work, and its document with it. What is stored is fine; the
 * steps of undo are gone.
 */
export interface Broken {
  readonly code: 'broken';
  /**
   * Not even a new document can be made: first the page, or the worker, starts again. So it does if
   * opening the project fails in the same way, because Loro also panics when memory runs out.
   */
  readonly isLoroBroken: boolean;
}

/** What ended it. The caller opens the project again, from what is stored, or asks for an update. */
export type Ended =
  | Broken
  /**
   * Another device has brought the project into a format that this version does not know. Its
   * changes are in the document already.
   */
  | { readonly code: 'newer-format'; readonly formatVersion: number }
  /**
   * Somebody else writes under the ID of this session. Two changes with the same number would be one
   * to Loro, and other devices would keep only the one that reaches them first. Opening the
   * project again gives the session a new ID.
   */
  | { readonly code: 'taken-peer' };

/**
 * What an error says about Loro: nothing if it is one that Loro throws on purpose, or a mistake of
 * ours. The words differ from browser to browser.
 */
export function brokenBy(error: unknown): Broken | undefined {
  const { name, message } = Object(error) as Partial<Error>;
  // A panic in Rust traps with "unreachable", and only the document is lost (M00-10d). Whatever else
  // stops WebAssembly has left its memory as it was at that moment.
  if (name === 'RuntimeError') {
    return { code: 'broken', isLoroBroken: !/unreachable/i.test(message ?? '') };
  }
  // The stack of the browser ran over, in all likelihood inside Loro.
  if (/call stack|too much recursion/i.test(message ?? '')) {
    return { code: 'broken', isLoroBroken: true };
  }
  // Somebody else met the trap, and the document is still held by the call that it ended.
  // eslint-disable-next-line lingui/no-unlocalized-strings -- wasm-bindgen's words, not ours
  if ((message ?? '').includes('recursive use of an object')) {
    return { code: 'broken', isLoroBroken: false };
  }
  return undefined;
}
