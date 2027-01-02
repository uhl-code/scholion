/** What WebAssembly throws when it stops in the middle of its work. */
export const trap = (message: string): Error => new WebAssembly.RuntimeError(message);
