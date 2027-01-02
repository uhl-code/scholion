// The identifiers of everything in a project (docs/tech/data-model.md#identifiers).
import type { Environment } from './environment.ts';

/** Lower-case Crockford base32: no i, l, o and u, which are easily misread. */
const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';
const LENGTH = 8;
/** Eight characters of five bits each. */
const BYTES = 5;
/** So many taken identifiers in a row mean that the source is not random. */
const ATTEMPTS = 100;

/** What each one stands for is in the table of data-model.md. */
export type IdPrefix =
  | ('prj' | 'sec' | 'blk' | 'par' | 'snt' | 'fnt' | 'src' | 'exc' | 'nte' | 'trm' | 'cmt' | 'snp')
  | ('chg' | 'tsn' | 'deb' | 'pos' | 'arg' | 'drv' | 'stp' | 'asm' | 'rec' | 'brd' | 'crd' | 'edg')
  | ('fig' | 'tbl' | 'eqn' | 'thm' | 'var' | 'atc');
export type Id<Prefix extends IdPrefix = IdPrefix> = `${Prefix}-${string}`;

const FORM = new RegExp(`^([a-z]{3})-[${ALPHABET}]{${String(LENGTH)}}$`);

/** Whether a value, wherever it comes from, is an identifier of this kind. */
export function isId<Prefix extends IdPrefix>(value: unknown, prefix: Prefix): value is Id<Prefix> {
  return typeof value === 'string' && FORM.exec(value)?.[1] === prefix;
}

/**
 * A new identifier that `isTaken` does not know. With 40 random bits two of 10,000 things collide
 * in about one project of 20,000, so whoever makes one looks first.
 */
export function createId<Prefix extends IdPrefix>(
  prefix: Prefix,
  { randomBytes }: Pick<Environment, 'randomBytes'>,
  isTaken: (id: Id<Prefix>) => boolean,
): Id<Prefix> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const id = idFrom(prefix, randomBytes(BYTES));
    if (!isTaken(id)) return id;
  }
  throw new Error(`No free ID for ${prefix} in ${String(ATTEMPTS)} attempts: not random?`);
}

/**
 * An identifier in place of one that is missing, the same on every device, because it follows from
 * what names the thing. Whoever knows that can also work out the first thousand of them and take
 * them in a forged file, so this goes on until one is free.
 */
export function standInId<Prefix extends IdPrefix>(
  prefix: Prefix,
  name: string,
  isTaken: (id: Id<Prefix>) => boolean,
): Id<Prefix> {
  for (let attempt = 0; ; attempt++) {
    const id = idFrom(prefix, hash(`${name}/${String(attempt)}`));
    if (!isTaken(id)) return id;
  }
}

function idFrom<Prefix extends IdPrefix>(prefix: Prefix, bytes: Uint8Array): Id<Prefix> {
  let bits = bytes.reduce((sum, byte) => sum * 256 + byte, 0);
  let suffix = '';
  for (let index = 0; index < LENGTH; index++) {
    suffix = ALPHABET.charAt(bits % ALPHABET.length) + suffix;
    bits = Math.floor(bits / ALPHABET.length);
  }
  return `${prefix}-${suffix}`;
}

/** Bytes that follow from a text (FNV-1a, 64 bits): not for anything secret. */
function hash(text: string): Uint8Array {
  let state = 0xcbf29ce484222325n;
  const mix = (value: number): void => {
    state = BigInt.asUintN(64, (state ^ BigInt(value)) * 0x100000001b3n);
  };
  for (let index = 0; index < text.length; index++) mix(text.charCodeAt(index));
  return Uint8Array.from({ length: BYTES }, (_, index) => {
    mix(index);
    return Number(state >> 56n);
  });
}
