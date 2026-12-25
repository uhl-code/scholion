/** Workbench for screenshots; served by the development server only. */
import { Bot, SKILLS } from '../src/qa/bot.ts';
import { Stage } from '../src/render/stage.ts';
import type { Preset } from '../src/render/gfx.ts';
import { CAMPAIGN } from '../src/sim/data.ts';
import { DT, Sim } from '../src/sim/sim.ts';
import { emptyInput } from '../src/sim/state.ts';
import { buildArena } from '../src/world/arenas/index.ts';

const canvas = document.getElementById('c') as HTMLCanvasElement; const stage = new Stage(canvas); let sim: Sim, bot = new Bot(SKILLS.average, 3); let giant = false;
const api = {
  stage, ready: false, async open(id: string, preset: Preset = 'high', w = 1280, h = 720, extra: string[] = []) { stage.setPreset(preset); canvas.style.width = `${w}px`; canvas.style.height = `${h}px`; stage.resize(w, h); if (!stage.creatures) await stage.init(); if (!giant) { giant = true; await stage.loadGiant(); } const def = CAMPAIGN.find((d) => d.id === id); if (!def) throw new Error(id); const level = buildArena(def.arena); sim = new Sim({ level, def, seed: 5, difficulty: 'flame', upgrades: {}, slots: ['snapwick', 'scattercoal'] }); (api as { sim?: Sim }).sim = sim; let light: Uint8Array | null = null; const r = await fetch(`/data/light/${def.arena}.bin`); if (r.ok) light = new Uint8Array(await r.arrayBuffer()); await stage.open(level, sim, light, [...new Set([...def.roster.map((q) => q.t), ...(def.boss ? [def.boss] : []), 'husk', 'moth', 'hand', ...extra])]); await stage.prepare(sim); return { draw: stage.gfx.r.info.render.calls, tris: stage.gfx.r.info.render.triangles }; },
  run(seconds: number, play = true, idle = false) { for (let i = 0; i < seconds * 60; i++) { sim.step(idle ? { ...emptyInput(), yaw: sim.player.yaw, pitch: sim.player.pitch } : play ? bot.think(sim, DT) : emptyInput()); for (let k = 0; k < sim.eventCount; k++) stage.event(sim.events[k]!, sim); sim.eventCount = 0; if (i % 3 === 0) stage.frame(sim, 1, DT * 3, false); } stage.frame(sim, 1, 0.001); return api.stat(); },
  stat() { const i = stage.gfx.r.info.render; return { calls: i.calls, tris: i.triangles, t: sim.time, hp: sim.player.hp, light: sim.player.light, foes: sim.count(), done: sim.encounter.done, p: sim.player.p.toArray().map((v) => +v.toFixed(1)), yaw: sim.player.yaw }; },
  draw(dt = 0.001) { stage.frame(sim, 1, dt); return api.stat(); }, bot(k: 'new' | 'average' | 'good') { bot = new Bot(SKILLS[k], 3); },
};
(window as unknown as { lab: typeof api }).lab = api; api.ready = true;
