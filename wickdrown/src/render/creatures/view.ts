import { CustomBlending, Group, Matrix4, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Quaternion, ShaderMaterial, SkinnedMesh, Sphere, Vector3 } from 'three';
import type { MeshStandardMaterial, Texture } from 'three';
import { clamp, damp, sat, wrapAngle } from '../../core/math.ts';
import { B } from '../../sim/bosses.ts';
import type { Sim } from '../../sim/sim.ts';
import { Enemy, St } from '../../sim/state.ts';
import { creatureMaterial } from '../materials.ts';
import { FOG, NOISE, U } from '../shared.ts';
import type { CreatureUniforms } from '../materials.ts';
import { ANIM } from './anim.ts';
import type { PoseIn } from './anim.ts';
import { Rig, loadCreature } from './rig.ts';
import type { CreatureData } from './rig.ts';

const SIZE: Record<string, number> = { husk: 1, moth: 1, thief: 1.05, lurker: 1.12, falselantern: 1.05, quench: 1.55 };
class Body {
  readonly mesh: SkinnedMesh; readonly rig: Rig; readonly u: CreatureUniforms; readonly data: CreatureData; readonly type: string; burn = 0; dying = 0; emit = 1; used = false; dx = 0; dz = 0; vy = 0; readonly mat: MeshStandardMaterial; heart: Heart | null = null;
  constructor(type: string, data: CreatureData, detail: Texture | null) {
    this.type = type; this.data = data; this.rig = new Rig(data); this.mat = creatureMaterial(detail, { rim: type === 'quench' ? 0.35 : 1 }); this.u = this.mat.userData['u'] as CreatureUniforms; if (type === 'quench' || type === 'hand') this.u.uDs.value = type === 'hand' ? 0.35 : 0.16; else if (type === 'tidewright' || type === 'cantor' || type === 'index') this.u.uDs.value = 0.7; if (type === 'stiller') this.u.uSway.value = 0.02; if (type === 'quench') this.u.uSway.value = 0.35;
    const g = data.lods[0]; if (!g) throw new Error(type); this.mesh = new SkinnedMesh(g, this.mat); this.mesh.bindMode = 'detached'; this.mesh.bind(this.rig.skeleton, new Matrix4()); const r = g.boundingSphere?.radius ?? 2; this.mesh.boundingSphere = new Sphere(new Vector3().copy(g.boundingSphere?.center ?? new Vector3()), r * 1.5 + 0.6); this.mesh.visible = false; this.mesh.castShadow = true; if (type === 'quench') { this.heart = new Heart(this.u.uHide); this.mesh.add(this.heart.mesh); }
  }
  dispose(): void { this.rig.dispose(); this.mat.dispose(); this.mesh.removeFromParent(); }
}
/** The swallowed sun in the chest of the Quench: a round face of embers that always looks at the camera. */
class Heart {
  readonly mesh: Mesh; readonly k = { value: 1 }; readonly hide: { value: number }; readonly far = { value: 0 };
  constructor(hide: { value: number }, far = false) {
    this.hide = hide; this.far.value = far ? 1 : 0;
    const m = new ShaderMaterial({ uniforms: { ...(U as unknown as Record<string, { value: unknown }>), uK: this.k, uHide: hide, uFar: this.far }, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, vertexShader: 'varying vec2 vQ;varying vec3 vP;void main(){vQ=position.xy;vec4 c=modelViewMatrix*vec4(0.,0.,0.,1.);float s=length(modelMatrix[0].xyz);vP=(modelMatrix*vec4(0.,0.,0.,1.)).xyz;c.xy+=position.xy*s;gl_Position=projectionMatrix*c;}',
      fragmentShader: `varying vec2 vQ;varying vec3 vP;uniform float uK,uHide,uFar;${NOISE}${FOG}void main(){float r=length(vQ)/1.42;float e=smoothstep(1.,.965,r);float nz=sqrt(max(0.,1.-r*r));vec3 q=vec3(vQ/1.42,nz)*2.1;float t=uTime*.09;q.xz=mat2(cos(t),-sin(t),sin(t),cos(t))*q.xz;float g=vn3(q*2.1+t)*.55+vn3(q*5.3-t*2.)*.3+vn3(q*13.)*.15;float crust=smoothstep(.42,.6,g);vec3 c=mix(vec3(2.6,.92,.16),vec3(3.4,2.1,.75),pow(nz,1.6)*smoothstep(.25,.62,1.-abs(g-.5)*2.6));c*=mix(1.,.16,crust*(.55+.45*(1.-nz)));c*=.42+.58*nz;float a=atan(vQ.y,vQ.x);float ray=.55+.45*vn(vec2(a*4.,uTime*.25))+.3*vn(vec2(a*11.,uTime*.4+5.));float h=exp(-max(r-1.,0.)*5.2)*ray*(1.-e);vec3 o=(c*e+vec3(1.5,.5,.1)*h*.75*smoothstep(2.,1.5,r))*uK*(1.-uHide);float f=mix(1.-fogAmount(cameraPosition,vP),1.,uFar);gl_FragColor=vec4(o*f,e*(1.-uHide)*min(1.,uK*5.));}` });
    this.mesh = new Mesh(new PlaneGeometry(5.8, 5.8), m); this.mesh.frustumCulled = false; this.mesh.renderOrder = far ? -4 : 1;
  }
  /** Follows the breast bone of the rig. */
  place(rig: Rig): void { const i = rig.id('chest'), q = rig.wq[i], p = rig.wp[i]; if (q && p) this.mesh.position.set(0, 1.8, this.far.value ? 3.8 : 1.75 /* on the horizon no strip of cloth may hang in front of it */).applyQuaternion(q).add(p); }
}
const up = new Vector3(0, 1, 0), nrm = new Vector3(), q1 = new Quaternion(), q2 = new Quaternion();
/** All living things on screen. Bodies are pooled; the dead keep theirs until they have burned away. */
export class CreatureView {
  readonly group = new Group(); private pools = new Map<string, Body[]>(); private bodies = new Map<number, Body>(); private dying: Body[] = []; private data = new Map<string, CreatureData>(); private detail: Texture | null; private pose: PoseIn = { e: new Enemy(), time: 0, fwd: 0, side: 0, speed: 0, dist: 0, hit: 0, stun: 0, wind: 0, strike: 0, rec: 0, look: 0 }; private fist: Body | null = null; shadows = true; private ghost = new Enemy(); chasers: Body[] = [];
  constructor(detail: Texture | null) { this.detail = detail; }
  async load(types: readonly string[]): Promise<void> { await Promise.all(types.map(async (t) => { if (!this.data.has(t)) this.data.set(t, await loadCreature(t)); })); }
  has(t: string): boolean { return this.data.has(t); }
  /** Creates bodies ahead of time, so that nothing is built during a fight. */
  warm(type: string, n: number): void { const l = this.pools.get(type) ?? []; this.pools.set(type, l); const d = this.data.get(type); if (!d) return; while (l.length < n) { const b = new Body(type, d, this.detail); l.push(b); this.group.add(b.mesh); } }
  /** Lets go of bodies that the next arena has no use for. */
  trim(keep: readonly string[]): void { this.clear(); for (const [t, l] of this.pools) if (!keep.includes(t)) { for (const b of l) b.dispose(); this.pools.delete(t); } }
  private take(type: string): Body | null { const l = this.pools.get(type) ?? []; let b = l.find((q) => !q.used); if (!b && l.length >= 26) { /* a slow device: the body that has burnt longest makes room */ const i = this.dying.findIndex((q) => q.type === type); if (i >= 0) { b = this.dying[i] as Body; this.dying.splice(i, 1); b.used = false; b.mesh.visible = false; } } if (!b) { this.warm(type, l.length + 1); b = (this.pools.get(type) ?? []).find((q) => !q.used); } if (!b) return null; b.used = true; b.dying = 0; b.burn = 1; b.u.uBurn.value = 1; b.u.uFlash.value = b.u.uFire.value = b.u.uMark.value = b.u.uHide.value = 0; b.emit = 1; b.vy = 0; b.mesh.visible = true; return b; }
  private give(b: Body): void { b.used = false; b.mesh.visible = false; }
  clear(): void { for (const l of this.pools.values()) for (const b of l) this.give(b); this.bodies.clear(); this.dying.length = 0; this.fist = null; this.chasers.length = 0; }
  /** The enemy with this id was destroyed: its body burns where it stands. */
  kill(id: number, dx: number, dz: number, quick = false): void { const b = this.bodies.get(id); if (!b) return; this.bodies.delete(id); b.dying = quick ? 0.45 : b.type === 'moth' ? 0.5 : b.data.bones.length > 0 && ['tidewright', 'cantor', 'index', 'quench'].includes(b.type) ? 3.2 : 1.05; b.burn = b.u.uBurn.value; b.dx = dx * 1.6; b.dz = dz * 1.6; b.vy = b.type === 'moth' ? -1 : 0.25; this.dying.push(b); }
  /** Screen position helper for the marks above enemies. */
  update(sim: Sim, a: number, time: number, dt: number, cx: number, cz: number): void {
    const P = this.pose; P.time = time; const seen = new Set<number>();
    for (const e of sim.foes) {
      if (!e.alive) continue; seen.add(e.id); let b = this.bodies.get(e.id); if (!b) { const t = this.data.has(e.type) ? this.take(e.type) : null; if (!t) continue; b = t; this.bodies.set(e.id, b); }
      const x = e.px + (e.x - e.px) * a, y = e.py + (e.y - e.py) * a, z = e.pz + (e.z - e.pz) * a, yaw = e.pyaw + wrapAngle(e.yaw - e.pyaw) * a, sn = Math.sin(yaw), cs = Math.cos(yaw), far = Math.hypot(x - cx, z - cz);
      this.fill(P, e, sn, cs); P.dist = Math.hypot(sim.player.p.x - x, sim.player.p.z - z); this.place(b, e, x, y, z, yaw); const rise = e.st === St.Rise ? sat(e.t / Math.max(0.1, e.dur)) : 1; if (rise < 1 && !e.def.fly && e.type !== 'falselantern') b.mesh.position.y -= (1 - rise) ** 2 * e.def.height * 0.35;
      const u = b.u; u.uBurn.value = rise < 1 ? 1 - Math.min(1, rise * 1.25) : 0; u.uFlash.value = e.flash * (e.type === 'quench' || e.def.threat === 0 ? 0.35 : 0.85); u.uFire.value += ((e.burn > 0 ? (e.def.threat === 0 ? 0.22 : 1) : 0) - u.uFire.value) * damp(6, dt); u.uMark.value = e.mark === 1 ? e.aim : e.mark === 2 ? 0.5 : e.buff > 0 && e.type !== 'chorister' ? 0.35 : 0;
      const wind = e.st === St.Windup ? P.wind : 0, bossWind = e.def.threat === 0 && e.mode !== B.idle && e.mode !== B.stuck && e.mode !== B.hand && e.mode !== B.down ? sat(e.t / Math.max(0.1, e.dur)) : 0; let em = 1 + wind * 2.2 + bossWind * 1.4 + (e.buff > 0 ? 0.6 : 0); if (e.type === 'cantor') em = e.shield ? 0.55 + bossWind : 2; if (e.type === 'warden') em = e.stun > 0 ? 1.8 : 1.15; if (e.type === 'falselantern' && e.mode === 0) em = 0.75 + 0.35 * Math.sin(time * 1.35) + (Math.sin(time * 7.3) > 0.93 ? -0.5 : 0) + wind; if (e.type === 'tidewright') em = (e.mode === B.stuck ? 2.2 : em) * (0.1 + 0.9 * sat((P.dist - 3) / 10)); if (e.type === 'quench') em = e.mode === B.inhale ? 2.6 : 1 + bossWind; b.emit += (em - b.emit) * damp(10, dt); u.uEmit.value = b.emit;
      let hide = e.type === 'lurker' && (e.st === St.Special || e.st === St.Move) ? 0.96 : e.type === 'index' && !e.mark ? (1 - e.vis) * 0.93 : 0; if (e.flash > 0) hide = 0; u.uHide.value += (hide - u.uHide.value) * damp(hide > u.uHide.value ? 2 : 7, dt);
      b.mesh.castShadow = this.shadows && far < 17; const lod = b.data.lods[far > (this.shadows ? 15 : 7) && e.def.threat > 0 && b.data.lods.length > 1 ? 1 : 0]; if (lod && b.mesh.geometry !== lod) b.mesh.geometry = lod;
      b.rig.reset(); ANIM[e.type]?.(b.rig, P); b.rig.write(); if (b.heart) { b.heart.place(b.rig); b.heart.k.value = 0.7 + 0.25 * Math.min(3, b.emit); } if (e.st === St.Hidden && e.type !== 'tidewright') b.mesh.visible = false; else b.mesh.visible = true; if (e.type === 'quench') this.hands(sim, e, time, dt);
    }
    for (const [id, b] of this.bodies) if (!seen.has(id)) { this.bodies.delete(id); this.give(b); }
    for (let i = this.dying.length - 1; i >= 0; i--) { const b = this.dying[i] as Body; b.burn += dt / b.dying; b.u.uBurn.value = b.burn; b.u.uFlash.value = 0; if (b.heart) b.heart.k.value = Math.max(0, 1 - b.burn) * 2; b.u.uFire.value = Math.max(0, 0.6 - b.burn); b.u.uHide.value = 0; b.mesh.position.x += b.dx * dt * (1 - b.burn); b.mesh.position.z += b.dz * dt * (1 - b.burn); b.mesh.position.y += b.vy * dt * (b.type === 'moth' ? 1 : b.burn); if (b.burn >= 1.02) { this.give(b); this.dying.splice(i, 1); } }
  }
  private fill(P: PoseIn, e: Enemy, sn: number, cs: number): void { P.e = e; const vx = (e.x - e.px) * 60, vz = (e.z - e.pz) * 60; P.fwd = vx * sn + vz * cs; P.side = vx * cs - vz * sn; P.speed = Math.min(16, Math.hypot(vx, vz)); P.hit = e.flash; P.stun = sat(e.stun * 2.5); const u = sat(e.t / Math.max(0.01, e.dur)); P.wind = e.st === St.Windup ? 1 - (1 - u) ** 2 : 0; P.strike = e.st === St.Strike ? Math.min(1, u * 2.2) : e.st === St.Recover ? clamp(1 - e.t / Math.max(0.1, e.dur * 0.7), 0, 1) : 0; P.rec = e.st === St.Recover ? 1 - u : 0; }
  private place(b: Body, e: Enemy, x: number, y: number, z: number, yaw: number): void {
    const m = b.mesh; m.position.set(x, y, z); q1.setFromAxisAngle(up, yaw); if (e.type === 'lurker') { nrm.set(e.nx, e.ny, e.nz); if (nrm.lengthSq() > 1e-4) { nrm.normalize(); if (nrm.y < -0.999) nrm.set(0.03, -0.999, 0).normalize(); q2.setFromUnitVectors(up, nrm); q1.premultiply(q2); } } m.quaternion.copy(q1); const s = (SIZE[e.type] ?? 1) * (e.type === 'lurker' || e.def.threat === 0 ? 1 : 0.94 + ((e.id * 37) % 17) / 110) * (e.mark === 1 ? 1.12 : 1); m.scale.setScalar(s);
  }
  /** The hand of the Quench comes down on the marked place and rests there. */
  private hands(sim: Sim, e: Enemy, time: number, dt: number): void {
    if (!this.data.has('hand')) return; const slam = e.mode === B.slam && e.t > e.dur * 0.35, rest = e.mode === B.hand; if (!slam && !rest) { if (this.fist) { this.fist.u.uBurn.value += dt * 1.6; this.fist.mesh.position.y += dt * 9; if (this.fist.u.uBurn.value > 1) { this.give(this.fist); this.fist = null; } } return; }
    if (!this.fist) { this.fist = this.take('hand'); if (!this.fist) return; } const f = this.fist, u = slam ? sat((e.t / e.dur - 0.35) / 0.65) : 1, away = Math.atan2(e.tx - e.x, e.tz - e.z), yy = slam ? (1 - u ** 3) * 16 : Math.sin(Math.min(1, e.t * 6) * Math.PI) * 0.2 * (1 - Math.min(1, e.t * 6)); f.u.uBurn.value = slam ? 1 - sat(u * 3) : 0; f.u.uFlash.value = e.flash * 0.6; f.u.uEmit.value = 1; f.mesh.position.set(e.tx, e.ty - 0.35 + yy, e.tz); f.mesh.quaternion.setFromAxisAngle(up, away); f.mesh.castShadow = this.shadows; this.ghost.t = e.t; const P = this.pose; P.wind = slam ? 1 - u * 0.6 : 0.35; P.e = this.ghost; f.rig.reset(); ANIM['hand']?.(f.rig, P); f.rig.write(); void sim; void time;
  }
  /** Hands that reach out of the undertow during a flight. */
  chase(on: boolean, x: number, y: number, z: number, dx: number, dz: number, time: number): void {
    if (!on) { for (const b of this.chasers) this.give(b); this.chasers.length = 0; return; } if (!this.data.has('hand')) return; while (this.chasers.length < 4) { const b = this.take('hand'); if (!b) return; b.u.uBurn.value = 0; this.chasers.push(b); }
    const yaw = Math.atan2(dx, dz), P = this.pose; this.chasers.forEach((b, i) => { const c = time * (1.5 + i * 0.17) + i * 1.9, r = Math.sin(c), side = (i - 1.5) * 1.9, fw = Math.cos(c) * 1.3 - 1.2, s = 0.42 + (i % 2) * 0.1; b.mesh.position.set(x + dx * fw - dz * side * -1, y - 0.5 + Math.max(0, r) * 1.5, z + dz * fw + dx * side * -1); b.mesh.quaternion.setFromAxisAngle(up, yaw + Math.sin(c * 0.7) * 0.25); b.mesh.scale.setScalar(s); b.u.uHide.value = 0.35; P.wind = Math.max(0, r); P.e = this.ghost; b.rig.reset(); ANIM['hand']?.(b.rig, P); b.rig.write(); });
  }
  bodyOf(id: number): { type: string } | undefined { return this.bodies.get(id); }
  dispose(): void { for (const l of this.pools.values()) for (const b of l) b.dispose(); this.pools.clear(); this.bodies.clear(); this.dying.length = 0; }
}
/** The colossus on the horizon, seen from the first minute on. */
export async function makeColossus(detail: Texture | null): Promise<{ mesh: SkinnedMesh; headY: number; tick(time: number, turn: number): void; dark: { value: number }; coarse(on: boolean): void }> {
  const d = await loadCreature('quench'), rig = new Rig(d), mat = creatureMaterial(detail, { rim: 0.2, colossus: true }), u = mat.userData['u'] as CreatureUniforms; u.uDs.value = 0.16; mat.transparent = true; mat.forceSinglePass = true; const mesh = new SkinnedMesh(d.lods[0]!, mat); mesh.bindMode = 'detached'; mesh.bind(rig.skeleton, new Matrix4()); mesh.frustumCulled = false; mesh.renderOrder = -5; mesh.castShadow = mesh.receiveShadow = false; const heart = new Heart(u.uHide, true); mesh.add(heart.mesh); const e = new Enemy(); e.type = 'quench'; const p: PoseIn = { e, time: 0, fwd: 0, side: 0, speed: 0, dist: 0, hit: 0, stun: 0, wind: 0, strike: 0, rec: 0, look: 0 };
  return { mesh, coarse(on) { mesh.geometry = (on && d.lods[1]) || (d.lods[0] as NonNullable<(typeof d.lods)[0]>); }, headY: d.bones.find((b) => b.name === 'head')?.p[1] ?? 10, dark: u.uHide, tick(time, turn) { p.time = time * 0.6; rig.reset(); ANIM['quench']?.(rig, p); rig.rot('head', 0.1 + turn * 0.25, Math.sin(time * 0.13) * 0.25 * (1 - turn), 0); rig.forward(); rig.write(); heart.place(rig); heart.k.value = Math.max(0, 0.62 + turn * 0.7); u.uEmit.value = Math.max(0, 0.6 + turn * 3); } };
}
