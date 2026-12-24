// How the formats of docs/tech/encryption.md put texts, numbers and bytes together.
import type { Bytes } from './result.ts';

const LONGEST_FIELD = 0xffff;

export function utf8(text: string): Bytes {
  return new TextEncoder().encode(text);
}

/** Big-endian, as every number in the formats. */
export function uint32(number: number): Bytes {
  // DataView would cut it down to another number, which a file could pass off as this one.
  if (!Number.isInteger(number) || number < 0 || number > 0xffff_ffff) {
    throw new RangeError('Not a whole number of 32 bits.');
  }
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, number);
  return bytes;
}

export function join(...parts: readonly Bytes[]): Bytes {
  const joined = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let at = 0;
  for (const part of parts) {
    joined.set(part, at);
    at += part.length;
  }
  return joined;
}

/** Each field behind its length in two bytes, so that no two lists of fields give the same bytes. */
export function lengthPrefixed(...fields: readonly Bytes[]): Bytes {
  return join(
    ...fields.flatMap((field) => {
      if (field.length > LONGEST_FIELD) throw new RangeError('A field is too long.');
      return [Uint8Array.of(field.length >> 8, field.length & 0xff), field];
    }),
  );
}

/** Whether a text can be a project ID or a file name: every file system stores it unchanged. */
export function isPlainName(text: string): boolean {
  return /^[\w./-]{1,255}$/u.test(text);
}

export function toHex(bytes: ArrayBuffer | Bytes): string {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Only for text that is known to be hexadecimal, such as a member the schema has checked. */
export function fromHex(text: string): Bytes {
  if (!/^(?:[0-9a-f]{2})*$/u.test(text)) throw new TypeError('Not lower-case hexadecimal.');
  return Uint8Array.from({ length: text.length / 2 }, (_, index) =>
    Number.parseInt(text.slice(index * 2, index * 2 + 2), 16),
  );
}
