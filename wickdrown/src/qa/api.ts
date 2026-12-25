import type { Game } from '../app/game.ts';
import { newRun } from '../app/run.ts';
import type { RunState } from '../app/run.ts';
import { CAMPAIGN, UPGRADES } from '../sim/data.ts';
import type { Difficulty } from '../sim/data.ts';
import { DT } from '../sim/sim.ts';
import { emptyInput } from '../sim/state.ts';
import { Bot, SKILLS } from './bot.ts';

/** Debug interface for the automatic checks. Not part of the production build. */
export function expose(g: Game): void {
  let bot: Bot | null = null;
  const api = {
    g, CAMPAIGN, UPGRADES, newRun, get state() { return g.state; }, get screen() { return g.screens.name; },
    bot(k: keyof typeof SKILLS | null, seed = 3) { bot = k ? new Bot(SKILLS[k], seed) : null; g.pilot = bot ? (s) => (bot as Bot).think(s, DT) : null; }, idle() { g.pilot = () => ({ ...emptyInput(), yaw: g.sim.player.yaw, pitch: g.sim.player.pitch }); },
    async goto(step: number, o: Partial<RunState> = {}, difficulty: Difficulty = 'flame') { const r = { ...newRun('campaign', 77, difficulty, 1), step, ...o }; r.pending = []; await g.qaOpen(r); }, async mode(r: RunState) { r.pending = []; await g.qaOpen(r); },
    /** Runs simulated seconds as fast as possible without drawing each step. */
    skip(sec: number) { g.speed = 4; for (let i = 0; i < (sec * 60) / 8 && g.state === 'play'; i++) g.advance(DT * 2, 16); g.speed = 1; },
    god(on: boolean) { const p = g.sim.player; if (on) { p.maxHp = 1e6; p.hp = 1e6; } }, stat() { const i = g.stage.gfx.r.info; return { state: g.state, screen: g.screens.name, t: g.sim.time, calls: i.render.calls, tris: i.render.triangles, tex: i.memory.textures, geo: i.memory.geometries, prog: i.programs?.length, hp: g.sim.player.hp, light: g.sim.player.light, foes: g.sim.count(), voices: g.audio.voiceCount, sounds: g.audio.loaded, step: g.current?.step, enc: g.def.id, preset: g.stage.gfx.preset, dyn: g.stage.gfx.dyn, ms: g.gov.avg }; },
  };
  (window as unknown as { wd: typeof api }).wd = api;
}
