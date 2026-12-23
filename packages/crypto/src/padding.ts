/**
 * Padmé (docs/tech/encryption.md#file-format-suite-1): the length after padding, which gives away
 * only the size of a file, not its exact length, and is at most 12 % longer. For 2 and more.
 */
export function paddedLength(length: number): number {
  const exponent = floorLog2(length);
  const kept = floorLog2(exponent) + 1;
  // Division instead of bit operations, which would cut a length of 4 GiB or more to 32 bits.
  const step = 2 ** (exponent - kept);
  return Math.ceil(length / step) * step;
}

/** Exact, unlike `Math.floor(Math.log2(value))`, which rounds up just below large powers of 2. */
function floorLog2(value: number): number {
  return value < 2 ** 32 ? 31 - Math.clz32(value) : 32 + floorLog2(Math.floor(value / 2 ** 32));
}
