/** Bytes that Web Crypto accepts: never a view on shared memory. */
export type Bytes = Uint8Array<ArrayBuffer>;

/** An expected failure is a value; an exception is a bug (AGENTS.md, code conventions). */
export type Result<Value, Failure> =
  { readonly ok: true; readonly value: Value } | { readonly ok: false; readonly error: Failure };

export function success<Value>(value: Value): { readonly ok: true; readonly value: Value } {
  return { ok: true, value };
}

export function failure<Failure>(error: Failure): { readonly ok: false; readonly error: Failure } {
  return { ok: false, error };
}
