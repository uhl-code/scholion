/**
 * Sixteen hexadecimal digits that follow from a text, to see whether it is still the same. Quick and
 * the same everywhere, but not for anything that somebody could want to forge.
 */
export function fingerprint(text: string): string {
  let [one, two] = [0x811c9dc5, 0x41c6ce57];
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    one = Math.imul(one ^ code, 0x9e3779b1);
    two = Math.imul(two ^ code, 0x5f356495);
  }
  // Each half takes up the other one, so that no bit depends on the last letters alone.
  const mix = (half: number, other: number): number => {
    const mixed =
      Math.imul(half ^ (half >>> 16), 0x85ebca6b) ^ Math.imul(other ^ (other >>> 13), 0xc2b2ae35);
    return (mixed ^ (mixed >>> 16)) >>> 0;
  };
  const digits = (half: number): string => half.toString(16).padStart(8, '0');
  return digits(mix(one, two)) + digits(mix(two, one));
}
