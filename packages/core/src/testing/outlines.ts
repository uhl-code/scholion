// Two devices with an outline, for its unit tests, and what these look at.
import type { LoroDoc, LoroTreeNode } from 'loro-crdt';
import { readOutline, type Section } from '../document/outline.ts';
import { outlineTree } from '../document/trees.ts';
import type { SectionId } from '../schema/section.ts';
import { type Device, twoDevices } from './outline-script.ts';

const opened: Device[] = [];
/** After each test. */
export const freeDevices = (): void => {
  for (const device of opened.splice(0)) device.free();
};

export function devices<Title extends string>(
  titles: readonly Title[],
  seed?: number,
): { a: Device; b: Device; ids: Record<Title, SectionId> } {
  const { a, b, ids } = twoDevices(titles, seed);
  opened.push(a, b);
  const byTitle = titles.map((title, index) => [title, ids[index]] as const);
  return { a, b, ids: Object.fromEntries(byTitle) as Record<Title, SectionId> };
}

/** The titles with two blanks for every level. */
export const shape = (sections: readonly Section[]): string[] =>
  sections.map(({ title, level }) => '  '.repeat(level) + title);
export const titles = (sections: readonly Section[]): string[] =>
  sections.map(({ title }) => title);
export const top = (index: number) => ({ parent: null, index });
export const SOME: SectionId = 'sec-00000000';

export function nodeOf(doc: LoroDoc, id: SectionId): LoroTreeNode {
  const { sections, trash, withdrawn } = readOutline(doc);
  const section = [...sections, ...trash, ...withdrawn].find((at) => at.id === id);
  const found = section && outlineTree(doc).getNodeByID(section.node);
  if (found === undefined) throw new Error(`no ${id}`);
  return found;
}
