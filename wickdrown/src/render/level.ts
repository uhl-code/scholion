import { AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, DataTexture, DoubleSide, DynamicDrawUsage, Group, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Mesh, MeshStandardMaterial, PlaneGeometry, RedFormat, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toHalfFloat } from 'three/src/extras/DataUtils.js';
import type { Bucket, LevelData, Mat } from '../world/builder.ts';
import { fixWinding, vertexCount } from '../world/finalize.ts';
import { lookOf } from '../world/look.ts';
import type { Look } from '../world/look.ts';
import type { Sim } from '../sim/sim.ts';
import { creatureMaterial, levelMaterial } from './materials.ts';
import { litter } from './litter.ts';
import { FOG, NOISE, U } from './shared.ts';

const uni = (extra: Record<string, { value: unknown }> = {}): Record<string, { value: unknown }> => ({ ...(U as Record<string, { value: unknown }>), ...extra });

/** Flames of candles and lamps: one instanced draw call. */
function flames(level: LevelData): Mesh | null {
  const n = level.flames.length; if (!n) return null; const g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const o = new Float32Array(n * 4), c = new Float32Array(n * 3), col = new Color(); level.flames.forEach((f, i) => { o.set([f.x, f.y, f.z, f.size], i * 4); col.setHex(f.color).toArray(c, i * 3); }); g.setAttribute('aO', new InstancedBufferAttribute(o, 4)); g.setAttribute('aC', new InstancedBufferAttribute(c, 3)); g.instanceCount = n;
  const m = new ShaderMaterial({ uniforms: uni(), transparent: true, depthWrite: false, blending: AdditiveBlending, vertexShader: `attribute vec4 aO;attribute vec3 aC;varying vec2 vQ;varying vec3 vC,vP;varying float vS;void main(){vQ=position.xy;vC=aC;vS=fract(aO.x*7.3+aO.z*3.1)*20.;vec3 w=aO.xyz;vec4 v=viewMatrix*vec4(w,1.);v.xy+=(position.xy-vec2(0.,.32))*aO.w*vec2(1.3,1.9);v.z+=.02;vP=w;gl_Position=projectionMatrix*v;}`, fragmentShader: `varying vec2 vQ;varying vec3 vC,vP;varying float vS;${NOISE}${FOG}void main(){vec2 p=vQ;float t=uTime*2.2+vS;p.x+=(vn(vec2(vS,p.y*2.5-t))-.5)*.5*p.y;float w=.24*smoothstep(-.02,.22,p.y)*(1.-smoothstep(.2,.85,p.y));float d=abs(p.x);float core=smoothstep(w,w*.25,d)*step(.01,w);float halo=exp(-dot((vQ-vec2(0.,.34))*vec2(3.4,3.),(vQ-vec2(0.,.34))*vec2(3.4,3.))*2.2);float fl=.85+.15*sin(t*7.)*sin(t*3.1);vec3 c=mix(vC,vec3(1.,.9,.65),.55)*core*2.6+vC*halo*.55*fl;c*=smoothstep(.72,.35,length(vQ-vec2(0.,.4)))*1.;float f=1.-fogAmount(cameraPosition,vP);gl_FragColor=vec4(c*(.25+.75*f)*uGlow*smoothstep(.35,2.2,length(cameraPosition-vP)),1.);}`, defines: {} });
  (m.uniforms as Record<string, unknown>)['uGlow'] = U.uGlow; m.fragmentShader = m.fragmentShader.replace('varying vec2 vQ;', 'uniform float uGlow;varying vec2 vQ;'); const q = new Mesh(g, m); q.frustumCulled = false; q.renderOrder = 4; return q;
}
/** Slanted light shafts. */
function shafts(level: LevelData): Group {
  const g = new Group(); if (!level.shafts.length) return g; const geo = new ConeGeometry(1, 1, 32, 1, true); geo.translate(0, -0.5, 0);
  for (const s of level.shafts) { const m = new ShaderMaterial({ uniforms: uni({ uC: { value: new Color(s.color).multiplyScalar(s.power * 0.32) } }), transparent: true, depthWrite: false, side: BackSide, blending: AdditiveBlending, vertexShader: 'varying vec3 vN,vV,vW;varying float vH;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vH=-position.y;mat3 M=mat3(modelMatrix);vN=normalize(M*(normal/vec3(dot(M[0],M[0]),dot(M[1],M[1]),dot(M[2],M[2]))));vV=normalize(cameraPosition-w.xyz);gl_Position=projectionMatrix*viewMatrix*w;}', fragmentShader: `uniform vec3 uC;varying vec3 vN,vV,vW;varying float vH;${NOISE}${FOG}void main(){float e=pow(abs(dot(normalize(vN),normalize(vV))),1.7);float d=.55+.45*vn3(vec3(vW.x*.7,vW.y*.35-uTime*.12,vW.z*.7));gl_FragColor=vec4(uC*e*d*smoothstep(0.,.08,vH)*smoothstep(1.,.35,vH),1.);}` }); const q = new Mesh(geo, m); q.position.set(s.x, s.y, s.z); const v = new Vector3(s.dx, 1, s.dz).normalize(); q.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), v); q.scale.set(s.radius, s.len, s.radius); q.renderOrder = 3; g.add(q); }
  return g;
}
function water(level: LevelData, sim: Sim, look: Look): { mesh: Mesh; tex: DataTexture } | null {
  const w = level.water; if (!w) return null; const n = sim.nav, d = new Uint16Array(n.w * n.h); for (let i = 0; i < d.length; i++) { const y = n.base[i] as number; d[i] = toHalfFloat(Number.isNaN(y) ? -4 : Math.max(-6, Math.min(4, y))); }
  const tex = new DataTexture(d, n.w, n.h, RedFormat, HalfFloatType); tex.minFilter = tex.magFilter = LinearFilter; tex.needsUpdate = true;
  const m = new MeshStandardMaterial({ color: new Color(w.color).multiplyScalar(0.8), roughness: 0.16, metalness: 0, transparent: true, depthWrite: false }); const own = { uFloor: { value: tex }, uRect: { value: [level.min[0], level.min[1], n.w * 0.5, n.h * 0.5] }, uLevel: { value: 0 } }; m.userData['u'] = own;
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, uni(), own); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp;uniform sampler2D uFloor;uniform vec4 uRect;uniform vec3 uAmb;uniform float uReflK;uniform sampler2D uRefl;uniform mat4 uReflM;${NOISE}${FOG}float wv(vec2 p){float t=uTime;return vn(p*.8+vec2(t*.3,t*.1))*.5+vn(p*1.9-vec2(t*.35,-t*.22))*.3+vn(p*4.3+vec2(t*.5,t*.4))*.12+vn(p*9.-vec2(-t*.7,t*.6))*.05;}`)
      .replace('#include <normal_fragment_maps>', 'float wd=length(cameraPosition-vWp);float we=.05+wd*.006;float w0=wv(vWp.xz),wx=wv(vWp.xz+vec2(we,0.)),wz=wv(vWp.xz+vec2(0.,we));vec3 wn=normalize(vec3((w0-wx)/we*.42,1.,(w0-wz)/we*.42));wn=normalize(mix(wn,vec3(0.,1.,0.),smoothstep(8.,60.,wd)*.75));normal=normalize((viewMatrix*vec4(wn,0.)).xyz);')
      .replace('#include <opaque_fragment>', `vec3 vd=normalize(vWp-cameraPosition);float fr=.04+.96*pow(1.-clamp(dot(-vd,wn),0.,1.),3.6);vec3 rf=reflect(vd,wn);vec3 rc=fogTint(rf);if(uReflK>0.){vec4 q=uReflM*vec4(vWp,1.);vec3 vn3n=(viewMatrix*vec4(wn-vec3(0.,1.,0.),0.)).xyz;vec2 ru=q.xy/q.w+vn3n.xy*.22;rc=mix(rc,texture2D(uRefl,clamp(ru,.002,.998)).rgb,.92*uReflK);}vec2 fuv=(vWp.xz-uRect.xy)/uRect.zw;bool inA=all(greaterThan(fuv,vec2(0.)))&&all(lessThan(fuv,vec2(1.)));float dep=inA?vWp.y-texture2D(uFloor,fuv).r:3.;float foam=smoothstep(.22,.0,dep+(vn(vWp.xz*3.+uTime*.4)-.5)*.2)*smoothstep(-.35,-.02,dep);outgoingLight+=rc*fr*.9;outgoingLight+=uAmb*foam*.9*(.5+.5*vn(vWp.xz*7.));diffuseColor.a=clamp(mix(.35,.96,smoothstep(0.,1.3,dep))+fr*.5+foam*.3,0.,1.);outgoingLight=applyFog(outgoingLight,cameraPosition,vWp);\n#include <opaque_fragment>`); };
  const q = new Mesh(new PlaneGeometry(320, 320).rotateX(-Math.PI / 2), m); q.position.set(level.center.x, 0, level.center.z); q.renderOrder = 2; q.receiveShadow = false; void look; return { mesh: q, tex };
}
const DAY = [new Color(0.17, 0.29, 0.39), new Color(0.46, 0.39, 0.27), new Color(1.15, 1.02, 0.84)] as const, WARM = new Vector3(1.05, 1.01, 0.93);
/** The sky: fog up to the horizon, the drowned sun behind the clouds. */
export function makeSky(): { mesh: Mesh; u: { uSun: { value: Vector3 }; uSunC: { value: Color }; uStars: { value: number }; uOpen: { value: number }; uDay: { value: number } } } {
  const u = { uSun: { value: new Vector3(0, 0.4, -1) }, uSunC: { value: new Color(1, 1, 1) }, uStars: { value: 0.3 }, uOpen: { value: 1 }, uDay: { value: 0 } };
  const m = new ShaderMaterial({ uniforms: uni(u as unknown as Record<string, { value: unknown }>), side: BackSide, depthWrite: false, depthTest: false, vertexShader: 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);}', fragmentShader: `varying vec3 vD;uniform vec3 uSun,uSunC;uniform float uStars,uOpen,uDay;${NOISE}${FOG}void main(){vec3 d=normalize(vD);vec3 c=fogTint(d);float h=clamp(d.y,0.,1.);vec3 zen=mix(uFogCol*.35,vec3(.06,.23,.56),uDay);c=mix(c,zen,smoothstep(.02,.75,h));vec2 q=d.xz/(h+.18);float cl=fbm(q*1.1+vec2(uTime*.012,uTime*.006));float cl2=fbm(q*2.6-vec2(uTime*.02,0.)+cl*2.);c*=.62+.75*smoothstep(.25,.85,cl*.6+cl2*.4);
float a=acos(clamp(dot(d,uSun),-1.,1.));vec3 r=normalize(cross(uSun,vec3(0.,1.,0.)));vec3 up=cross(r,uSun);float an=atan(dot(d,up),dot(d,r));float ray=.6+.4*vn(vec2(an*3.2+7.,uTime*.05))+.35*vn(vec2(an*9.,uTime*.08+3.));float R=.105;float cor=exp(-max(a-R,0.)*13.)*ray+exp(-max(a-R,0.)*4.)*.28;float veil=.45+.55*smoothstep(.75,.3,cl2);float disc=smoothstep(R-.004,R+.003,a);
// By day the black disc stands beside the sun and is not to be seen; it moves in front of it as the light goes.
vec3 day=vec3(0.);if(uDay>.001){float mo=smoothstep(R-.004,R+.003,length(vec2(dot(d,r),dot(d,up))-uDay*vec2(-.17,-.15)));day=vec3(7.,5.2,2.9)*(1.-disc)*mo+vec3(.6,.42,.2)*exp(-max(a-R,0.)*6.)*uDay*uDay;disc=max(disc,mo);}vec3 s=uSunC*(cor*1.35+smoothstep(.012,.0,abs(a-R-.003))*1.6*ray)*veil;c=mix(uFogCol*.12,c,mix(1.,disc,.92))+s*disc*uOpen+day;
vec2 sp=floor(q*38.);float st=step(.988,h12(sp))*smoothstep(.35,.0,length(fract(q*38.)-.5))*uStars*smoothstep(.2,.6,h)*(.6+.4*sin(uTime*2.+sp.x));c+=st*vec3(.7,.8,1.);gl_FragColor=vec4(c,1.);}` });
  const q = new Mesh(new SphereGeometry(10, 32, 20), m); q.frustumCulled = false; q.renderOrder = -10; return { mesh: q, u };
}

export interface LevelLight { x: number; y: number; z: number; r: number; g: number; b: number; power: number; range: number; flicker: number }
/** Static scenery of one arena plus everything in it that moves by itself. */
/** Moving parts of an arena. All pieces of one material share a mesh; a piece that moves rewrites its own stretch of points. */
class Movers {
  private parts = new Map<string, { i: number; mesh: Mesh<BufferGeometry> }[]>(); private at: Float32Array = new Float32Array(0); private runs: { at: BufferAttribute; base: Float32Array; from: number; n: number }[][] = []; private dirty = new Map<BufferAttribute, [number, number]>();
  add(i: number, mat: string, mesh: Mesh<BufferGeometry>): void { const l = this.parts.get(mat); if (l) l.push({ i, mesh }); else this.parts.set(mat, [{ i, mesh }]); }
  build(n: number, group: Group, out: { dispose(): void }[]): void {
    this.at = new Float32Array(n * 4).fill(NaN); this.runs = Array.from({ length: n }, () => []);
    for (const l of this.parts.values()) {
      const m = (l[0] as { mesh: Mesh<BufferGeometry> }).mesh, g = mergeGeometries(l.map((q) => q.mesh.geometry)), at = g.getAttribute('position') as BufferAttribute; at.setUsage(DynamicDrawUsage); let from = 0;
      for (const q of l) { const k = q.mesh.geometry.getAttribute('position').count; this.runs[q.i]?.push({ at, base: (at.array as Float32Array).slice(from * 3, (from + k) * 3), from, n: k }); from += k; }
      m.geometry = g; m.frustumCulled = false; out.push(g); group.add(m);
    }
    this.parts.clear();
  }
  /** Puts piece i somewhere, squeezed to the height factor k; 0 hides it. */
  place(i: number, x: number, y: number, z: number, k: number): void {
    const o = this.at, j = i * 4; if (Math.abs((o[j] as number) - x) < 1e-5 && Math.abs((o[j + 1] as number) - y) < 1e-5 && Math.abs((o[j + 2] as number) - z) < 1e-5 && o[j + 3] === Math.fround(k)) return; o[j] = x; o[j + 1] = y; o[j + 2] = z; o[j + 3] = k;
    for (const r of this.runs[i] ?? []) { const a = r.at.array as Float32Array, b = r.base; for (let q = 0, w = r.from * 3; q < b.length; q += 3, w += 3) { a[w] = k ? (b[q] as number) + x : x; a[w + 1] = k ? (b[q + 1] as number) * k + y : -500; a[w + 2] = k ? (b[q + 2] as number) + z : z; } const d = this.dirty.get(r.at); if (d) { d[0] = Math.min(d[0], r.from); d[1] = Math.max(d[1], r.from + r.n); } else this.dirty.set(r.at, [r.from, r.from + r.n]); }
  }
  flush(): void { for (const [a, [lo, hi]] of this.dirty) { a.clearUpdateRanges(); a.addUpdateRange(lo * 3, (hi - lo) * 3); a.needsUpdate = true; } this.dirty.clear(); }
}
export class LevelView {
  readonly group = new Group(); readonly level: LevelData; readonly look: Look; readonly lights: LevelLight[] = []; private disposables: { dispose(): void }[] = []; private movers = new Movers(); private wat: { mesh: Mesh; tex: DataTexture } | null = null; private bells: Group[] = []; private oils: Group[] = []; triangles = 0;
  private constructor(level: LevelData) { this.level = level; this.look = lookOf(level.region); }
  static async create(level: LevelData, sim: Sim, light: Uint8Array | null, tier: number, amount: number): Promise<LevelView> {
    const v = new LevelView(level); fixWinding(level); const total = vertexCount(level); if (light && light.length !== total * 4) light = null; let off = 0;
    const mats = [...new Set([...level.buckets, ...level.dyns.flatMap((d) => d.buckets)].map((b) => b.mat))]; const map = new Map<Mat, Awaited<ReturnType<typeof levelMaterial>>>(); await Promise.all(mats.map(async (m) => { map.set(m, await levelMaterial(m, tier)); }));
    const mesh = (b: Bucket): Mesh<BufferGeometry> => { const n = b.pos.length / 3, g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(b.pos), 3)); const nm = new Int8Array(n * 4); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) nm[i * 4 + k] = Math.round((b.nrm[i * 3 + k] as number) * 127); g.setAttribute('normal', new BufferAttribute(nm, 4, true)); g.setAttribute('uv', new BufferAttribute(Float32Array.from(b.uv), 2));
      if (b.mat === 'glow') g.setAttribute('color', new BufferAttribute(Float32Array.from(b.tint), 3)); else { const c = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) c[i * 4 + k] = Math.min(255, Math.round((b.tint[i * 3 + k] as number) * 127.5)); c[i * 4 + 3] = 255; } g.setAttribute('color', new BufferAttribute(c, 4, true)); }
      const k = light ? light.slice(off * 4, (off + n) * 4) : new Uint8Array(n * 4).fill(0).map((_, i) => (i % 4 === 3 ? 210 : 40)); off += n; g.setAttribute('aBake', new BufferAttribute(k, 4, true)); g.setIndex(new BufferAttribute(n > 65535 ? Uint32Array.from(b.idx) : Uint16Array.from(b.idx), 1)); g.computeBoundingSphere(); v.disposables.push(g); v.triangles += b.idx.length / 3;
      const q = new Mesh<BufferGeometry>(g, map.get(b.mat)); q.castShadow = b.mat !== 'glow' && b.mat !== 'glass'; q.receiveShadow = b.mat !== 'glow'; q.matrixAutoUpdate = false; return q; };
    // Small pieces of one material are drawn together, wherever they stand: one call more costs more than the few triangles behind the camera.
    const few = new Map<string, Mesh<BufferGeometry>[]>();
    for (const b of level.buckets) { const q = mesh(b); const s = q.geometry.boundingSphere; if (s && Math.hypot(s.center.x - level.center.x, s.center.z - level.center.z) > 48 && level.path.length < 3) q.castShadow = false; if (b.idx.length > 2400) { v.group.add(q); continue; } const k = `${b.mat}|${q.castShadow}`, l = few.get(k); if (l) l.push(q); else few.set(k, [q]); }
    for (const l of few.values()) { const a = l[0] as Mesh<BufferGeometry>, g = l.length > 1 ? mergeGeometries(l.map((q) => q.geometry)) : a.geometry; g.computeBoundingSphere(); a.geometry = g; v.disposables.push(g); v.group.add(a); }
    level.dyns.forEach((d, i) => { for (const b of d.buckets) v.movers.add(i, b.mat, mesh(b)); }); v.movers.build(level.dyns.length, v.group, v.disposables);
    const f = flames(level); if (f) { v.group.add(f); v.disposables.push(f.geometry, f.material as ShaderMaterial); } v.group.add(shafts(level)); v.wat = water(level, sim, v.look); if (v.wat) { v.group.add(v.wat.mesh); v.disposables.push(v.wat.mesh.geometry, v.wat.mesh.material as MeshStandardMaterial, v.wat.tex); }
    const c = new Color(); for (const l of level.lamps) if (l.live) { c.setHex(l.color); v.lights.push({ x: l.x, y: l.y - 0.1, z: l.z, r: c.r, g: c.g, b: c.b, power: l.power, range: l.range * 0.95, flicker: l.flicker }); }
    const small = await litter(level, sim, light, amount); if (small) { v.small = small; v.group.add(small); v.disposables.push(small.geometry); v.triangles += (small.geometry.index?.count ?? 0) / 3; }
    await v.props(sim); return v;
  }
  /** Bells and pick-ups, which react to the simulation. */
  private async props(sim: Sim): Promise<void> { const { makeBell, makeOil } = await import('./props.ts'); for (const b of sim.bells) { const g = await makeBell(); g.position.set(b.x, b.y, b.z); this.bells.push(g); this.group.add(g); } for (const o of sim.oils) { const g = await makeOil(); g.position.set(o.x, o.y + 0.78, o.z); this.oils.push(g); this.group.add(g); } }
  setLook(sky: ReturnType<typeof makeSky>, grade: { uExp: { value: number }; uSat: { value: number }; uLift: { value: Vector3 }; uGain: { value: Vector3 }; uVig: { value: number } }): void {
    const l = this.look; U.uFogCol.value.setHex(l.fog).multiplyScalar(l.fogK); U.uFogCol2.value.setHex(l.glow).multiplyScalar(l.glowK); U.uFog.value.set(l.density, l.falloff, l.base, 1); U.uAmb.value.setHex(l.ambient).multiplyScalar(l.ambientK); U.uWet.value = l.wet; U.uGlowDir.value.set(l.sun[0], 0, l.sun[2]).normalize(); U.uBeam.value.w = 0;
    sky.u.uSun.value.set(...l.sun).normalize(); sky.u.uSunC.value.setHex(l.sunColor).multiplyScalar(1.1); sky.u.uStars.value = l.stars; sky.mesh.visible = true; grade.uExp.value = l.exposure; grade.uSat.value = l.saturation; grade.uLift.value.set(...l.lift); grade.uGain.value.set(...l.gain); grade.uVig.value = l.vignette;
  }
  /** Bright day instead of the lasting night, for the opening and the ending. */
  daylight(k: number, sky: ReturnType<typeof makeSky>, grade: Parameters<LevelView['setLook']>[1]): void {
    const e = grade.uExp.value, b = U.uBeam.value.w; this.setLook(sky, grade); grade.uExp.value = e; U.uBeam.value.w = b; sky.u.uDay.value = k; U.uBake.value = 1 + 1.6 * k; if (k <= 0) return;
    U.uFogCol.value.lerp(DAY[0], k); U.uFogCol2.value.lerp(DAY[1], k); U.uAmb.value.lerp(DAY[2], k); U.uFog.value.x *= 1 - 0.72 * k; sky.u.uSunC.value.multiplyScalar(1 - 0.7 * k); sky.u.uStars.value *= 1 - k; grade.uLift.value.multiplyScalar(1 - k); grade.uGain.value.lerp(WARM, k); grade.uVig.value *= 1 - 0.5 * k; grade.uSat.value += 0.1 * k;
  }
  /** The water surface, if this arena has one. */
  get sea(): Mesh | null { return this.wat?.mesh ?? null; } private small: Mesh | null = null;
  /** What the mirror image of the water leaves out. */
  get unseen(): Mesh[] { return [this.wat?.mesh, this.small].filter((m) => m !== null && m !== undefined); }
  update(sim: Sim, a: number, time: number): void {
    sim.world.boxes.forEach((b, i) => { const s = b.state === 1 ? b.load * 0.05 : 0, seen = (b.shown > 0.02 || b.state === 2) && (b.def.kind !== 'crate' || b.on), k = seen ? (b.def.kind === 'bridge' ? Math.max(0.001, b.shown) : 1) : 0; this.movers.place(i, b.px + (b.x - b.px) * a + Math.sin(time * 61 + i) * s, b.py + (b.y - b.py) * a + Math.sin(time * 47 + i * 2) * s, b.pz + (b.z - b.pz) * a, k); }); this.movers.flush();
    if (this.wat) this.wat.mesh.position.y = sim.water; sim.bells.forEach((b, i) => { const g = this.bells[i]; if (g) g.rotation.z = Math.sin(time * 3.1 + i) * b.swing * 0.5; }); sim.oils.forEach((o, i) => { const g = this.oils[i]; if (!g) return; const s = o.cool > 0 ? 0 : 1; g.visible = s > 0; g.position.y = o.y + 0.86 + Math.sin(time * 1.6 + i) * 0.05; g.rotation.y = time * 0.5 + i; });
  }
  dispose(): void { for (const d of this.disposables) d.dispose(); this.group.removeFromParent(); this.group.traverse((o) => { if (!(o instanceof Mesh)) return; (o.geometry as BufferGeometry).dispose(); if (o.material instanceof ShaderMaterial) o.material.dispose(); }); }
}
void BoxGeometry; void DoubleSide; void creatureMaterial;
