import type { Bytes } from './result.ts';

/**
 * For checksums and for what an attachment is known by: finds damage, but says nothing about who
 * wrote something, since anyone can compute it.
 */
export async function sha256(bytes: Bytes): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
}
