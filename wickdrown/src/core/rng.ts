/** Small seeded generator (sfc32 seeded through splitmix), so that every run can be replayed. */
export class Rng {
  private a = 0; private b = 0; private c = 0; private d = 0;
  constructor(seed: number) { this.seed(seed); }
  seed(seed: number): void {
    let s = seed >>> 0;
    const n = (): number => { s = (s + 0x9e3779b9) >>> 0; let t = s ^ (s >>> 16); t = Math.imul(t, 0x21f0aaad); t ^= t >>> 15; t = Math.imul(t, 0x735a2d97); return (t ^ (t >>> 15)) >>> 0; };
    this.a = n(); this.b = n(); this.c = n(); this.d = n();
    for (let i = 0; i < 8; i++) this.next();
  }
  next(): number {
    const t = (((this.a + this.b) | 0) + this.d) | 0;
    this.d = (this.d + 1) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.c = (this.c + t) | 0;
    return (t >>> 0) / 4294967296;
  }
  /** Runs f and goes on afterwards as if it had drawn nothing: later additions leave everything else where it was. */
  aside(f: () => void): void { const { a, b, c, d } = this; f(); this.a = a; this.b = b; this.c = c; this.d = d; }
  range(a: number, b: number): number { return a + (b - a) * this.next(); }
  int(n: number): number { return Math.floor(this.next() * n); }
  chance(p: number): boolean { return this.next() < p; }
  sign(): number { return this.next() < 0.5 ? -1 : 1; }
  pick<T>(list: readonly T[]): T { return list[Math.floor(this.next() * list.length)] as T; }
  shuffle<T>(list: T[]): T[] {
    for (let i = list.length - 1; i > 0; i--) { const j = this.int(i + 1); const t = list[i] as T; list[i] = list[j] as T; list[j] = t; }
    return list;
  }
  state(): number { return (this.a ^ this.b ^ this.c ^ this.d) >>> 0; }
}

export function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
