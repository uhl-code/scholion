import { AMBIENCE, SOUNDS } from './sounds.ts';
import { PIECES, renderLayer } from './music.ts';
import type { Layer } from './music.ts';

export type Job = { id: number; kind: 'sfx'; name: string; v: number } | { id: number; kind: 'amb'; region: number } | { id: number; kind: 'music'; region: number; layer: Layer; side?: 0 | 1 };
export function make(j: Job): Float32Array { if (j.kind === 'sfx') { const s = SOUNDS[j.name]; if (!s) throw new Error(j.name); return s.make(j.v, 101 + j.v * 37 + j.name.length * 7); } if (j.kind === 'amb') { const a = AMBIENCE[j.region] ?? AMBIENCE[0]; return (a as (s: number) => Float32Array)(5 + j.region); } const p = PIECES[j.region] ?? PIECES[0]; return renderLayer(p as NonNullable<typeof p>, j.layer, 7 + j.region, j.side); }
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) self.onmessage = (e: MessageEvent<Job>) => { const d = make(e.data); (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage({ id: e.data.id, d }, [d.buffer]); };
declare const WorkerGlobalScope: { new (): unknown } ;
