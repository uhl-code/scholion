/** Plays encounters without rendering: node tools/run.mjs tools/bot-campaign.ts [ids|all|region] [runs] [difficulty] [skill] */
import { Rng } from '../src/core/rng.ts';
import { CAMPAIGN, UPGRADES } from '../src/sim/data.ts';
import type { Difficulty, WeaponId } from '../src/sim/data.ts';
import { DT, Sim } from '../src/sim/sim.ts';
import { ARENA_IDS, buildArena } from '../src/world/arenas/index.ts';
import { Bot, SKILLS } from '../src/qa/bot.ts';
import type { LevelData } from '../src/world/builder.ts';

const [, , which = 'all', runs = '1', diff = 'flame', skill = 'average'] = process.argv; const levels = new Map<string, LevelData>(); const level = (id: string): LevelData => { let l = levels.get(id); if (!l) { l = buildArena(id); levels.set(id, l); } return l; };
const list = CAMPAIGN.filter((d) => ARENA_IDS.includes(d.arena) && (which === 'all' || which.split(',').includes(d.id) || String(d.region) === which)); const stat = new Map<string, { t: number[]; deaths: number[]; light: number[]; hp: number[]; causes: Record<string, number>; fail: number }>();
for (let run = 0; run < Number(runs); run++) {
  const rng = new Rng(100 + run), up: Record<string, number> = {}; const slots: [WeaponId, WeaponId | null] = ['snapwick', null];
  for (const d of CAMPAIGN) {
    if (list.includes(d)) {
      const st = stat.get(d.id) ?? { t: [], deaths: [], light: [], hp: [], causes: {}, fail: 0 }; stat.set(d.id, st); let deaths = 0, done = false, total = 0;
      while (!done && deaths < 12) {
        const s = new Sim({ level: level(d.arena), def: d, seed: 1000 * run + deaths * 7 + 3, difficulty: diff as Difficulty, upgrades: { ...up }, slots }), bot = new Bot(SKILLS[skill as 'average'], run * 31 + deaths + 5); let t = 0; const max = 600;
        while (t < max && !s.player.dead && !s.encounter.done) { s.step(bot.think(s, DT)); for (let i = 0; i < s.eventCount; i++) { const e = s.events[i]; if (e?.k === 'hurt') st.causes[e.s] = (st.causes[e.s] ?? 0) + Math.round(e.a); } s.eventCount = 0; t += DT; if (!Number.isFinite(s.player.p.x)) throw new Error('NaN position'); }
        total += t; if (s.encounter.done) { done = true; st.t.push(total); st.light.push(s.tally.lightSum / s.tally.ticks); st.hp.push(s.player.hp); st.deaths.push(deaths); } else { deaths++; if (t >= max) { console.log(`  ${d.id} timeout: key=${s.encounter.key} have=${s.encounter.have}/${s.encounter.need} prog=${s.encounter.progress.toFixed(2)} pos=${s.player.p.x.toFixed(1)},${s.player.p.y.toFixed(1)},${s.player.p.z.toFixed(1)} goal=${s.encounter.goal.x.toFixed(1)},${s.encounter.goal.z.toFixed(1)} foes=${s.count()} light=${s.player.light.toFixed(0)}`); break; } }
      }
      if (!done) st.fail++;
    }
    if (d.weapon) slots[1] = rng.pick(d.weapon); const pool = UPGRADES.filter((u) => (up[u.id] ?? 0) < u.max && (u.unlock ?? 0) < 3); const u = rng.pick(pool); up[u.id] = (up[u.id] ?? 0) + 1;
  }
}
const avg = (a: number[]): string => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : '-');
for (const [id, s] of stat) console.log(`${id} fail=${s.fail} time=${avg(s.t)}s deaths=${avg(s.deaths)} light=${avg(s.light)} hpEnd=${avg(s.hp)} dmg=${JSON.stringify(s.causes)}`);
