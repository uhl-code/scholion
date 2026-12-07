// Seeded randomness for the generator: the same seed builds the same project on every device, so
// that results from the laptop, the phone and the iPad describe the same document.

export interface Random {
  /** A number in [0, 1). */
  next: () => number;
  /** An integer in [min, max], both included. */
  int: (min: number, max: number) => number;
  chance: (probability: number) => boolean;
  pick: <T>(items: readonly T[]) => T;
  /** `<prefix>-<8 characters>` in lowercase Crockford base32, as data-model.md defines IDs. */
  id: <Prefix extends string>(prefix: Prefix) => `${Prefix}-${string}`;
  /** A Loro peer ID: 63 random bits, so that it never reaches the reserved maximum. */
  peer: () => bigint;
}

const CROCKFORD = '0123456789abcdefghjkmnpqrstvwxyz';

/** mulberry32: small, fast and good enough to vary a synthetic project. */
export function createRandom(seed: number): Random {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const int = (min: number, max: number): number => min + Math.floor(next() * (max - min + 1));
  const pick = <T>(items: readonly T[]): T => {
    const item = items[int(0, items.length - 1)];
    if (item === undefined) throw new RangeError('pick from an empty list');
    return item;
  };
  return {
    next,
    int,
    chance: (probability) => next() < probability,
    pick,
    id: (prefix) => {
      let suffix = '';
      for (let index = 0; index < 8; index++) suffix += CROCKFORD[int(0, 31)] ?? '0';
      return `${prefix}-${suffix}`;
    },
    peer: () => (BigInt(int(0, 0x7fff_ffff)) << 32n) | BigInt(int(0, 0xffff_ffff)),
  };
}

// Words of German academic prose, with umlauts, ß and § so that the text holds characters of more
// than one byte, as German legal and humanities texts do. Only their lengths and bytes matter.
const WORDS: readonly string[] = [
  'die der das und nicht eine Frage wird ist auch nach Ansicht herrschenden Meinung Rechtsprechung',
  'jedoch insbesondere Voraussetzung Tatbestand Auslegung Wortlaut Systematik Zweck Norm',
  'Gesetzgeber Begründung Ergebnis überzeugt gegen für spricht dass wenn zwar aber daher',
  'folglich Verhältnis Grundsatz Ausnahme Einwand Literatur Schrifttum Rn. vgl. § 242',
  'Abs. 1 BGB S. Untersuchung Hypothese Modell Daten Messung Größe Verteilung Stichprobe',
  'signifikant Effekt Einfluss zeigt dabei zunächst sodann schließlich Gründe Maßstab',
  'Prüfung Abwägung Schutz Interessen Beteiligten Vertrag Schuldner Gläubiger Leistung',
  'Pflicht Verletzung Schaden Ersatz Anspruch Einrede Frist Kenntnis Vorsatz Fahrlässigkeit',
  'Zurechnung Kausalität Theorie Kritik Rezeption Quelle Überlieferung Handschrift Edition',
  'Kontext Epoche Diskurs Begriff Bedeutung Gegenstand Methode Ansatz Befund deutlich',
  'überwiegend regelmäßig häufig selten erheblich unmittelbar mittelbar hinreichend zutreffend',
  'bisher künftig',
]
  .join(' ')
  .split(' ');

export function word(random: Random): string {
  return random.pick(WORDS);
}

/** Words for one sentence, the first capitalised; `count` defaults to 8–30, mean about 18. */
export function sentenceWords(random: Random, count = random.int(8, 30)): string[] {
  const words = Array.from({ length: count }, () => word(random));
  const [first] = words;
  if (first !== undefined) words[0] = first.charAt(0).toUpperCase() + first.slice(1);
  return words;
}

/** Counts words as a reader would: runs of characters between white space. */
export function countWords(text: string): number {
  return text.split(/\s+/).filter((part) => part !== '').length;
}
