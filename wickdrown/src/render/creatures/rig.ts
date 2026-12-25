import { Bone, BufferAttribute, BufferGeometry, Matrix4, Quaternion, Skeleton, Vector3 } from 'three';

export interface BoneDef { name: string; parent: number; p: [number, number, number] }
export interface CreatureData { bones: BoneDef[]; names: Map<string, number>; lods: BufferGeometry[] }
const store = new Map<string, Promise<CreatureData>>();
export function loadCreature(name: string): Promise<CreatureData> {
  let p = store.get(name); if (!p) { p = fetch(`./data/c/${name}.bin`).then((r) => { if (!r.ok) throw new Error(`creature ${name}`); return r.arrayBuffer(); }).then(parse); store.set(name, p); p.catch(() => store.delete(name)); } return p;
}
function parse(buf: ArrayBuffer): CreatureData {
  const n = new DataView(buf).getUint32(0, true), j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as { bones: BoneDef[]; lods: Record<'nv' | 'ni' | 'r' | 'pos' | 'nrm' | 'col' | 'misc' | 'si' | 'sw' | 'idx', number>[] }, o = 4 + n;
  const lods = j.lods.map((l) => { const g = new BufferGeometry(), q = new Int16Array(buf, o + l.pos, l.nv * 4), pos = new Float32Array(l.nv * 3); for (let i = 0; i < l.nv; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = ((q[i * 4 + k] as number) / 32767) * l.r;
    g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('normal', new BufferAttribute(new Int8Array(buf, o + l.nrm, l.nv * 4), 4, true)); g.setAttribute('color', new BufferAttribute(new Uint8Array(buf, o + l.col, l.nv * 4), 4, true)); g.setAttribute('aMisc', new BufferAttribute(new Uint8Array(buf, o + l.misc, l.nv * 4), 4, true)); if (j.bones.length > 1) g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(buf, o + l.si, l.nv * 4), 4)); if (j.bones.length > 1) g.setAttribute('skinWeight', new BufferAttribute(new Uint8Array(buf, o + l.sw, l.nv * 4), 4, true)); g.setIndex(new BufferAttribute(new Uint16Array(buf, o + l.idx, l.ni), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g; });
  return { bones: j.bones, names: new Map(j.bones.map((b, i) => [b.name, i])), lods };
}

const qa = new Quaternion(), qb = new Quaternion(), va = new Vector3(), vb = new Vector3(), vc = new Vector3(), vd = new Vector3(), ve = new Vector3(), m4 = new Matrix4(), one = new Vector3(1, 1, 1);
/** Skeleton whose pose is written each frame: local rotations first, then limbs that reach for points. */
export class Rig {
  readonly data: CreatureData; readonly n: number; readonly q: Quaternion[] = []; readonly off: Vector3[] = []; readonly sc: Float32Array; readonly wq: Quaternion[] = []; readonly wp: Vector3[] = []; readonly bind: Vector3[]; readonly skeleton: Skeleton;
  constructor(data: CreatureData) {
    this.data = data; this.n = data.bones.length; this.sc = new Float32Array(this.n).fill(1); this.bind = data.bones.map((b) => new Vector3(...b.p)); for (let i = 0; i < this.n; i++) { this.q.push(new Quaternion()); this.off.push(new Vector3()); this.wq.push(new Quaternion()); this.wp.push(new Vector3()); }
    const bones = data.bones.map(() => new Bone()); this.skeleton = new Skeleton(bones, bones.map(() => new Matrix4())); this.skeleton.computeBoneTexture(); const s = this.skeleton; s.update = () => { if (s.boneTexture) s.boneTexture.needsUpdate = true; };
  }
  id(name: string): number { return this.data.names.get(name) ?? 0; }
  reset(): void { for (let i = 0; i < this.n; i++) { (this.q[i] as Quaternion).identity(); (this.off[i] as Vector3).set(0, 0, 0); this.sc[i] = 1; } }
  /** Sets a local rotation from angles around x, y, z. */
  rot(name: string, x: number, y = 0, z = 0): void { const cx = Math.cos(x / 2), sx = Math.sin(x / 2), cy = Math.cos(y / 2), sy = Math.sin(y / 2), cz = Math.cos(z / 2), sz = Math.sin(z / 2); (this.q[this.id(name)] as Quaternion).set(sx * cy * cz + cx * sy * sz, cx * sy * cz - sx * cy * sz, cx * cy * sz - sx * sy * cz, cx * cy * cz + sx * sy * sz); }
  move(name: string, x: number, y: number, z: number): void { (this.off[this.id(name)] as Vector3).set(x, y, z); }
  scale(name: string, s: number): void { this.sc[this.id(name)] = s; }
  private step(i: number): void { const b = this.data.bones[i] as BoneDef, p = b.parent, wq = this.wq[i] as Quaternion, wp = this.wp[i] as Vector3; if (p < 0) { wq.copy(this.q[i] as Quaternion); wp.copy(this.bind[i] as Vector3).add(this.off[i] as Vector3); return; } const pq = this.wq[p] as Quaternion; wq.multiplyQuaternions(pq, this.q[i] as Quaternion); wp.copy(this.bind[i] as Vector3).sub(this.bind[p] as Vector3).add(this.off[i] as Vector3).applyQuaternion(pq).add(this.wp[p] as Vector3); }
  /** Positions of all bones from the local rotations. */
  forward(): void { for (let i = 0; i < this.n; i++) this.step(i); }
  private below(i: number, from: number): void { for (let k = from; k < this.n; k++) { let p = (this.data.bones[k] as BoneDef).parent, hit = false; while (p >= 0) { if (p === i) { hit = true; break; } p = (this.data.bones[p] as BoneDef).parent; } if (hit) this.step(k); } }
  /** Two-bone limb a-b-c reaches for the model-space point; the joint bends towards the pole direction. */
  reach(a: string, b: string, c: string, tx: number, ty: number, tz: number, px: number, py: number, pz: number, keepEnd = true): void {
    const ia = this.id(a), ib = this.id(b), ic = this.id(c), A = this.wp[ia] as Vector3, la = (this.bind[ib] as Vector3).distanceTo(this.bind[ia] as Vector3), lb = (this.bind[ic] as Vector3).distanceTo(this.bind[ib] as Vector3); va.set(tx, ty, tz).sub(A); let d = va.length(); if (d < 1e-4) { va.set(0, -1, 0); d = 1e-4; } va.multiplyScalar(1 / d); const D = Math.min(Math.max(d, Math.abs(la - lb) + 0.01), (la + lb) * 0.999), ca = (la * la + D * D - lb * lb) / (2 * la * D), h = la * Math.sqrt(Math.max(0, 1 - ca * ca));
    vb.set(px, py, pz); vb.addScaledVector(va, -vb.dot(va)); if (vb.lengthSq() < 1e-6) vb.set(0, 0, 1); vb.normalize(); vc.copy(A).addScaledVector(va, ca * la).addScaledVector(vb, h); vd.copy(A).addScaledVector(va, D);
    // Upper part
    ve.copy(this.bind[ib] as Vector3).sub(this.bind[ia] as Vector3).normalize(); qb.copy(this.wq[(this.data.bones[ia] as BoneDef).parent] ?? qb.identity()); ve.applyQuaternion(qb); qa.setFromUnitVectors(ve, va.copy(vc).sub(A).normalize()); (this.wq[ia] as Quaternion).multiplyQuaternions(qa, qb); (this.wp[ib] as Vector3).copy(vc);
    ve.copy(this.bind[ic] as Vector3).sub(this.bind[ib] as Vector3).normalize().applyQuaternion(this.wq[ia] as Quaternion); qa.setFromUnitVectors(ve, va.copy(vd).sub(vc).normalize()); (this.wq[ib] as Quaternion).multiplyQuaternions(qa, this.wq[ia] as Quaternion); (this.wp[ic] as Vector3).copy(vd); if (keepEnd) (this.wq[ic] as Quaternion).multiplyQuaternions(this.wq[0] as Quaternion, this.q[ic] as Quaternion); else (this.wq[ic] as Quaternion).multiplyQuaternions(this.wq[ib] as Quaternion, this.q[ic] as Quaternion); this.below(ic, ic + 1);
  }
  /** Chain without fixed lengths in the middle: bends a bone so that `end` points at the target. */
  aim(name: string, end: string, tx: number, ty: number, tz: number, k = 1): void { const i = this.id(name), e = this.id(end); va.copy(this.wp[e] as Vector3).sub(this.wp[i] as Vector3).normalize(); vb.set(tx, ty, tz).sub(this.wp[i] as Vector3).normalize(); qa.setFromUnitVectors(va, vb); if (k < 1) qa.slerp(qb.identity(), 1 - k); (this.wq[i] as Quaternion).premultiply(qa); this.below(i, i + 1); }
  /** Turns a bone from its bind direction (model axes, before parent rotation) to a model-space direction. */
  turn(i: number, bx: number, by: number, bz: number, dx: number, dy: number, dz: number): void { va.set(bx, by, bz).applyQuaternion(this.wq[(this.data.bones[i] as BoneDef).parent] as Quaternion).normalize(); vb.set(dx, dy, dz).normalize(); qa.setFromUnitVectors(va, vb); (this.wq[i] as Quaternion).multiplyQuaternions(qa, this.wq[(this.data.bones[i] as BoneDef).parent] as Quaternion); this.below(i, i + 1); }
  /** Moves a joint together with everything below it. */
  place(i: number, x: number, y: number, z: number): void { (this.wp[i] as Vector3).set(x, y, z); (this.wq[i] as Quaternion).multiplyQuaternions(this.wq[0] as Quaternion, this.q[i] as Quaternion); this.below(i, i + 1); }
  write(): void { const M = this.skeleton.boneMatrices; if (!M) return; for (let i = 0; i < this.n; i++) { const s = this.sc[i] as number, b = this.bind[i] as Vector3; m4.compose(this.wp[i] as Vector3, this.wq[i] as Quaternion, s === 1 ? one : va.setScalar(s)); const e = m4.elements, o = i * 16; for (let k = 0; k < 12; k++) M[o + k] = e[k] as number; for (let k = 0; k < 3; k++) M[o + 12 + k] = (e[12 + k] as number) - ((e[k] as number) * b.x + (e[4 + k] as number) * b.y + (e[8 + k] as number) * b.z); M[o + 15] = 1; } }
  dispose(): void { this.skeleton.dispose(); }
}
