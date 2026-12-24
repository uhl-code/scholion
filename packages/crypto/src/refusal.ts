/**
 * Whether Web Crypto refused a ciphertext because it is not genuine: a failed authentication is an
 * OperationError. Told by its name, because the class can be that of another realm, as in
 * happy-dom.
 */
export function isRefusal(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'OperationError'
  );
}
