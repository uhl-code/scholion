import type { LevelData } from '../builder.ts';
import { ARCHIVE } from './archive.ts';
import { CATHEDRAL } from './cathedral.ts';
import { LIGHTHOUSE } from './lighthouse.ts';
import { VILLAGE } from './village.ts';

const ALL: Record<string, (seed: number) => LevelData> = { ...VILLAGE, ...CATHEDRAL, ...ARCHIVE, ...LIGHTHOUSE };
export const ARENA_IDS = Object.keys(ALL);
/** The geometry of an arena never changes, so that its light can be baked; only the encounters are seeded. */
export function buildArena(id: string): LevelData { const f = ALL[id]; if (!f) throw new Error(`unknown arena ${id}`); let h = 17; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0; return f(h); }
