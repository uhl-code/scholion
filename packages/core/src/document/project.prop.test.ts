import * as fc from 'fast-check';
import {
  LoroCounter,
  LoroList,
  LoroMap,
  LoroMovableList,
  LoroText,
  LoroTree,
  type Value,
} from 'loro-crdt';
import { expect, it } from 'vitest';
import { must } from '../testing/outline-script.ts';
import { BRIEF_TEXTS, briefFields } from '../schema/brief.ts';
import { metaFields } from '../schema/meta.ts';
import { seededEnvironment } from '../testing/index.ts';
import { briefText, readBrief, writeBrief } from './brief.ts';
import { addPacks, readMeta, writeMeta } from './meta.ts';
import { createProject, openProject } from './project.ts';

const META = [...Object.keys(metaFields), 'packIds', 'settings'];
const BRIEF = [...Object.keys(briefFields), ...BRIEF_TEXTS];
const field = fc.oneof(
  fc.constantFrom(...META.map((name) => ['meta', name] as const)),
  fc.constantFrom(...BRIEF.map((name) => ['brief', name] as const)),
  fc.tuple(fc.constantFrom('meta', 'brief'), fc.constantFrom('__proto__', 'constructor', 'x')),
);

/** Values near the right ones, so that not every one is refused at its type. */
const close = fc.constantFrom<Value>(
  ...[
    '2027-02-29',
    'en-u-ca-buddhist',
    'constructor',
    '9999999999@1',
    '2027-03-15',
    '2027-03-15T10:00:00Z',
    'de-DE',
    'de_DE',
    'prj-7hk2mn9q',
    'PRJ-1',
  ],
  ...['0@1', '1@', '-1@1', 'law-de', '..', 'a/b', '', ' ', '\u0000', '__proto__'],
  ...[0, -1, 1, 1.5, 2, 2 ** 53, -0, Infinity, NaN, true, false],
);
const plain = fc.oneof(
  close,
  fc.jsonValue({ maxDepth: 4 }).map((value) => value as Value),
  fc.string({ unit: 'binary' }),
  fc.uint8Array({ maxLength: 20 }),
);
/** Every kind of container Loro knows, each holding something. */
const CONTAINERS = [
  () => new LoroCounter(),
  () => new LoroTree(),
  () => listOf(new LoroMovableList(), [1]),
  () => listOf(new LoroList(), ['law-de', 'a/b']),
  () => {
    const map = new LoroMap();
    map.set('a', 1);
    return map;
  },
  () => {
    const text = new LoroText();
    text.insert(0, 'text');
    return text;
  },
];

function listOf<List extends LoroList | LoroMovableList>(list: List, values: readonly Value[]) {
  for (const value of values) list.push(value);
  return list;
}

type Write = (map: LoroMap, name: string) => void;
const write: fc.Arbitrary<Write> = fc.oneof(
  plain.map((value): Write => (map, name) => {
    map.set(name, value);
  }),
  fc.constantFrom(...CONTAINERS).map((make): Write => (map, name) => {
    map.setContainer(name, make());
  }),
  fc.array(plain, { maxLength: 5 }).map((values): Write => (map, name) => {
    map.setContainer(name, listOf(new LoroList(), values));
  }),
  fc.constant<Write>((map, name) => {
    map.delete(name);
  }),
);

it('M01-01 whatever another device writes into meta and brief, both are read in their form, and what is not understood stays', async () => {
  const reached = new Set<string>();
  await fc.assert(
    fc.property(fc.array(fc.tuple(field, write), { maxLength: 12 }), (writes) => {
      const origin = createProject({ title: 'T', contentLang: 'en' }, seededEnvironment(1));
      for (const [[map, name], apply] of writes) apply(origin.getMap(map), name);
      origin.commit();

      const result = openProject(origin.export({ mode: 'snapshot' }), seededEnvironment(2));
      if (!result.ok) {
        const stored = origin.getMap('meta').get('formatVersion');
        const isVersion = metaFields.formatVersion.safeParse(stored).success;
        expect(result.error).toEqual(
          isVersion ? { code: 'newer-format', formatVersion: stored } : { code: 'unknown-format' },
        );
        expect(stored).not.toBe(1);
        if (!isVersion) reached.add('formatVersion');
        return;
      }
      const doc = result.value;
      const stored = doc.export({ mode: 'update' });
      const [meta, brief] = [readMeta(doc), readBrief(doc)];
      for (const [name, schema] of Object.entries(metaFields)) {
        const value = meta.value[name as keyof typeof metaFields];
        if (value !== null) expect(schema.safeParse(value).success).toBe(true);
      }
      for (const [name, schema] of Object.entries(briefFields)) {
        const value = brief.value[name as keyof typeof briefFields];
        if (value !== null) expect(schema.safeParse(value).success).toBe(true);
      }
      expect(new Intl.Locale(meta.value.contentLang).language).not.toBe('');
      for (const name of BRIEF_TEXTS) expect(brief.value[name]).toBeTypeOf('string');
      for (const name of [...meta.unreadable, ...brief.unreadable]) reached.add(name);
      expect(doc.export({ mode: 'update' })).toEqual(stored);

      // The author can still write every field, except where something else is in place of a text.
      const words = BRIEF_TEXTS.map((name) => {
        const text = briefText(doc, name);
        expect(text.ok).toBe(!brief.unreadable.includes(name));
        if (!text.ok) return [name, ''];
        // Plain words are in it now.
        expect(text.value.toString()).toBe(brief.value[name]);
        text.value.update('neu');
        return [name, 'neu'];
      });
      writeBrief(doc, { deadline: '2027-03-15', wordLimit: 1, audience: 'a', templateId: null });
      writeMeta(doc, { title: 'neu', contentLang: 'de', createdAt: '2027-01-02T09:00:00Z' });
      addPacks(doc, ['neu']);
      doc.commit();
      const written = readMeta(doc).value;
      expect(written).toMatchObject({ title: 'neu', contentLang: 'de' });
      expect(written.packIds).toEqual(expect.arrayContaining([...meta.value.packIds, 'neu']));
      expect(readBrief(doc).value).toMatchObject({
        ...Object.fromEntries(words),
        ...{ deadline: '2027-03-15', wordLimit: 1, audience: 'a', templateId: null },
      });
    }),
  );
  // The values really are wrong ones, in every field.
  const fields = [...META, ...BRIEF].filter((name) => name !== 'settings');
  expect(fields.filter((name) => !reached.has(name))).toEqual([]);
});

it('M01-01 a stored project with any bit changed is refused, or opens as it was', async () => {
  const doc = createProject({ title: 'Titel', contentLang: 'de' }, seededEnvironment(1));
  must(briefText(doc, 'question')).insert(0, 'Warum schweigt die Quelle? '.repeat(40));
  doc.commit();
  const files = (['snapshot', 'update'] as const).map((mode) => doc.export({ mode }));
  await fc.assert(
    fc.property(fc.constantFrom(...files), fc.nat(), (bytes, place) => {
      const changed = bytes.slice();
      const bit = place % (bytes.length * 8);
      changed[bit >> 3] = (changed[bit >> 3] ?? 0) ^ (1 << (bit & 7));
      const result = openProject(changed, seededEnvironment(2));
      // Loro leaves twelve bytes at the start empty and does not look at them.
      if (result.ok) {
        expect(bit >> 3).toBeLessThan(16);
        expect(result.value.toJSON()).toEqual(doc.toJSON());
      } else {
        expect(result.error).toEqual({ code: 'unreadable' });
      }
    }),
  );
});
