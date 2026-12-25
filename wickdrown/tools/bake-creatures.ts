/** Meshes the sculpts with surface nets, computes skin weights and occlusion, writes public/data/c/<name>.bin. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { Euler, Matrix4, Vector3 } from 'three';
import { noise3 } from '../src/core/math.ts';
import { SCULPTS } from '../src/render/creatures/defs.ts';
import type { Blob, N3, Sculpt } from '../src/render/creatures/defs.ts';

interface Mesh { pos: number[]; nrm: number[]; col: number[]; misc: number[]; si: number[]; sw: number[]; idx: number[] }
function blobDist(b: Blob, x: number, y: number, z: number): number {
  const [sx, sy, sz] = b.sq, ax = b.a[0], ay = b.a[1], az = b.a[2], bx = b.b[0] - ax, by = b.b[1] - ay, bz = b.b[2] - az, l2 = bx * bx + by * by + bz * bz; const px = x - ax, py = y - ay, pz = z - az; let t = l2 > 1e-9 ? (px * bx + py * by + pz * bz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = (px - bx * t) / sx, dy = (py - by * t) / sy, dz = (pz - bz * t) / sz; return (Math.hypot(dx, dy, dz) - (b.ra + (b.rb - b.ra) * t)) * Math.min(sx, sy, sz);
}
const smin = (a: number, b: number, k: number): number => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
function field(s: Sculpt, detail: number): (x: number, y: number, z: number) => number {
  const add = s.blobs.filter((b) => !b.cut), cut = s.blobs.filter((b) => b.cut), f = 1 / (s.cell * 3.2);
  return (x, y, z) => { let d = 1e9; for (const b of add) d = smin(d, blobDist(b, x, y, z), b.k); for (const b of cut) d = -smin(-d, blobDist(b, x, y, z), b.k); if (s.rough && d < s.rough * 3) { d += (noise3(x * f, y * f * 0.45, z * f) - 0.5) * s.rough; if (detail) d += (noise3(x * f * 2.7, y * f * 1.6, z * f * 2.7) - 0.5) * s.rough * detail; } return d; };
}
function mesh(name: string, s: Sculpt, cell: number): Mesh {
  const F = field(s, 0), Fd = field(s, 0.7), m: Mesh = { pos: [], nrm: [], col: [], misc: [], si: [], sw: [], idx: [] }; let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const b of s.blobs) if (!b.cut) for (const p of [b.a, b.b]) for (let i = 0; i < 3; i++) { const r = Math.max(b.ra, b.rb) * Math.max(...b.sq) + cell * 2 + s.rough; lo[i] = Math.min(lo[i] as number, (p[i] as number) - r); hi[i] = Math.max(hi[i] as number, (p[i] as number) + r); }
  const n = [0, 1, 2].map((i) => Math.ceil(((hi[i] as number) - (lo[i] as number)) / cell) + 1) as [number, number, number], [nx, ny, nz] = n, V = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1), at = (i: number, j: number, k: number): number => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) V[at(i, j, k)] = F((lo[0] as number) + i * cell, (lo[1] as number) + j * cell, (lo[2] as number) + k * cell);
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => [c & 1, (c >> 1) & 1, (c >> 2) & 1] as const), edges: [number, number][] = []; for (let a = 0; a < 8; a++) for (const q of [1, 2, 4]) if (!(a & q)) edges.push([a, a | q]);
  const add = s.blobs.filter((b) => !b.cut), e = cell * 0.35;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0; const v = corners.map(([a, b, c], q) => { const d = V[at(i + a, j + b, k + c)] as number; if (d < 0) mask |= 1 << q; return d; }); if (mask === 0 || mask === 255) continue;
    let x = 0, y = 0, z = 0, c = 0; for (const [a, b] of edges) { const va = v[a] as number, vb = v[b] as number; if (va < 0 === vb < 0) continue; const t = va / (va - vb), A = corners[a] as readonly number[], B = corners[b] as readonly number[]; x += (A[0] as number) + ((B[0] as number) - (A[0] as number)) * t; y += (A[1] as number) + ((B[1] as number) - (A[1] as number)) * t; z += (A[2] as number) + ((B[2] as number) - (A[2] as number)) * t; c++; }
    const px = (lo[0] as number) + (i + x / c) * cell, py = (lo[1] as number) + (j + y / c) * cell, pz = (lo[2] as number) + (k + z / c) * cell; id[at(i, j, k)] = m.pos.length / 3;
    let gx = Fd(px + e, py, pz) - Fd(px - e, py, pz), gy = Fd(px, py + e, pz) - Fd(px, py - e, pz), gz = Fd(px, py, pz + e) - Fd(px, py, pz - e); const gl = Math.hypot(gx, gy, gz) || 1; gx /= gl; gy /= gl; gz /= gl; m.pos.push(px, py, pz); m.nrm.push(gx, gy, gz);
    let ao = 0, w = 1, tot = 0; for (let q = 1; q <= 5; q++) { const h = s.cell * q * 1.5; ao += w * Math.max(0, h - F(px + gx * h, py + gy * h, pz + gz * h)) / h; tot += w; w *= 0.75; } const occ = Math.max(0.12, 1 - (ao / tot) * 1.35);
    const t = Math.min(1, Math.max(0, noise3(px * 3 / (s.cell * 20), py * 2 / (s.cell * 20), pz * 3 / (s.cell * 20)) * 1.7 - 0.35)); m.col.push(...[0, 1, 2].map((q) => ((s.tint[q] as number) * (1 - t) + (s.tint2[q] as number) * t) * (0.75 + 0.35 * noise3(px * 30, py * 30, pz * 30)))); m.misc.push(occ, 0, 0, 0);
    const W = new Map<number, number>(), sg = s.cell * 0.9; let dm = 1e9; const ds = add.map((b) => { const d = blobDist(b, px, py, pz); dm = Math.min(dm, d); return d; }); add.forEach((b, q) => { const g = Math.exp(-((ds[q] as number) - dm) / sg); if (g > 0.02) W.set(b.bone, Math.max(W.get(b.bone) ?? 0, g)); }); skin(m, W);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = (V[at(i, j, k)] as number) < 0; const f = (o: number, p: number, q: number, r: number, flip: boolean): void => { if (o < 0 || p < 0 || q < 0 || r < 0) return; if (flip) m.idx.push(o, q, p, o, r, q); else m.idx.push(o, p, q, o, q, r); }; const I = (x: number, y: number, z: number): number => id[at(x, y, z)] as number;
    if (a !== (V[at(i + 1, j, k)] as number) < 0) f(I(i, j - 1, k - 1), I(i, j, k - 1), I(i, j, k), I(i, j - 1, k), !a); if (a !== (V[at(i, j + 1, k)] as number) < 0) f(I(i - 1, j, k - 1), I(i - 1, j, k), I(i, j, k), I(i, j, k - 1), !a); if (a !== (V[at(i, j, k + 1)] as number) < 0) f(I(i - 1, j - 1, k), I(i, j - 1, k), I(i, j, k), I(i - 1, j, k), !a);
  }
  const soft = m.pos.length / 3; hard(m, s); rags(m, s); fixWinding(m); console.log(name.padEnd(14), 'cell', cell.toFixed(3), 'soft', soft, 'verts', m.pos.length / 3, 'tris', m.idx.length / 3); return m;
}
function skin(m: Mesh, W: Map<number, number>): void { const l = [...W].sort((a, b) => b[1] - a[1]).slice(0, 4); const t = l.reduce((a, b) => a + b[1], 0) || 1; for (let i = 0; i < 4; i++) { m.si.push(l[i]?.[0] ?? 0); m.sw.push((l[i]?.[1] ?? 0) / t); } }
function push(m: Mesh, p: Vector3, n: Vector3, t: N3, misc: readonly number[], W: Map<number, number>): number { m.pos.push(p.x, p.y, p.z); m.nrm.push(n.x, n.y, n.z); m.col.push(...t); m.misc.push(...misc); skin(m, W); return m.pos.length / 3 - 1; }
function hard(m: Mesh, s: Sculpt): void {
  for (const h of s.hard) {
    const M = new Matrix4().makeRotationFromEuler(new Euler(h.rot[0], h.rot[1], h.rot[2], 'YXZ')).setPosition(h.p[0], h.p[1], h.p[2]), W = new Map([[h.bone, 1]]), misc = [1, h.emit, h.metal, 0], put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, k = 1): number => push(m, new Vector3(x, y, z).applyMatrix4(M), new Vector3(nx, ny, nz).transformDirection(M), [h.tint[0] * k, h.tint[1] * k, h.tint[2] * k], misc, W);
    if (h.kind === 'box') { const [w, H, d] = h.size.map((q) => q / 2) as [number, number, number]; for (const [ax, sg] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]] as const) { const N = [0, 0, 0]; N[ax] = sg; const u = (ax + 1) % 3, v = (ax + 2) % 3, S = [w, H, d], ids = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const P = [0, 0, 0]; P[ax] = sg * (S[ax] as number); P[u] = (a as number) * (S[u] as number); P[v] = (b as number) * (S[v] as number); const q = N.map((g, i) => g * 0.8 + Math.sign(P[i] as number) * 0.2); return put(P[0] as number, P[1] as number, P[2] as number, q[0] as number, q[1] as number, q[2] as number, 0.8 + 0.4 * noise3((P[0] as number) * 9 + h.p[0] * 20, (P[1] as number) * 3, ax)); }); m.idx.push(ids[0] as number, ids[1] as number, ids[2] as number, ids[0] as number, ids[2] as number, ids[3] as number); } }
    else { const seg = h.seg ?? 10, prof = h.kind === 'ball' ? [0, 1, 2, 3, 4].map((i) => { const a = -Math.PI / 2 + (i / 4) * Math.PI; return [Math.max(0.001, Math.cos(a) * h.size[0]), Math.sin(a) * h.size[1]] as const; }) : (h.prof ?? []); let prev = -1; prof.forEach((p, k) => { const a = prof[Math.max(0, k - 1)] as readonly [number, number], c = prof[Math.min(prof.length - 1, k + 1)] as readonly [number, number], tx = c[0] - a[0], ty = c[1] - a[1], tl = Math.hypot(tx, ty) || 1, first = m.pos.length / 3; for (let i = 0; i <= seg; i++) { const an = (i / seg) * Math.PI * 2; put(Math.cos(an) * p[0], p[1], Math.sin(an) * p[0], (Math.cos(an) * ty) / tl, -tx / tl, (Math.sin(an) * ty) / tl, 0.85 + 0.3 * noise3(an * 2, p[1] * 8, h.p[0] * 5)); } if (prev >= 0) for (let i = 0; i < seg; i++) m.idx.push(prev + i, first + i, first + i + 1, prev + i, first + i + 1, prev + i + 1); prev = first; }); }
  }
}
/** Cloth strips; the last value of misc makes their ends sway in the shader. */
function rags(m: Mesh, s: Sculpt): void {
  let seed = 3; const R = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (const r of s.rags) { const n = 4, d = new Vector3(...r.dir).normalize(), sd = new Vector3(...r.side).normalize(), nn = new Vector3().crossVectors(sd, d).normalize(), W = new Map(r.bones.map((b) => [b, 1 / r.bones.length])), p = new Vector3(...r.from), ids: number[] = []; for (let i = 0; i <= n; i++) { const t = i / n, w = r.w * (0.5 + 0.35 * Math.sin(t * 2.4)) * (i === n ? 0.2 + R() * 0.3 : 0.85 + R() * 0.3); for (const q of [-1, 1]) ids.push(push(m, p.clone().addScaledVector(sd, q * w * 0.5), nn.clone().addScaledVector(sd, q * 0.35).normalize(), r.tint.map((c) => c * (0.55 + 0.5 * t) * (0.85 + R() * 0.3)) as unknown as N3, [0.45 + 0.55 * t, 0, 0, t], W)); p.addScaledVector(d, r.len / n).addScaledVector(nn, (R() - 0.5) * r.len * 0.12); d.y -= 0.06; d.normalize(); } for (let i = 0; i < n; i++) { const a = ids[i * 2] as number, b = ids[i * 2 + 1] as number, c = ids[i * 2 + 2] as number, e = ids[i * 2 + 3] as number; m.idx.push(a, b, e, a, e, c); } }
}
function fixWinding(m: Mesh): void { const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3(); for (let i = 0; i < m.idx.length; i += 3) { const [p, q, r] = [m.idx[i], m.idx[i + 1], m.idx[i + 2]] as [number, number, number]; a.fromArray(m.pos, p * 3); b.fromArray(m.pos, q * 3).sub(a); c.fromArray(m.pos, r * 3).sub(a); b.cross(c); n.fromArray(m.nrm, p * 3); if (b.dot(n) < 0) { m.idx[i + 1] = r; m.idx[i + 2] = q; } } }

let chunks: Buffer[] = [], off = 0, all = 0; mkdirSync('public/data/c', { recursive: true }); const put = (b: ArrayBufferView): number => { const o = off, buf = Buffer.from(b.buffer, b.byteOffset, b.byteLength); chunks.push(buf); off += buf.length; const pad = (4 - (off % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; } return o; };
for (const [name, make] of Object.entries(SCULPTS)) {
  const s = make(), lods = name === 'glove' || name === 'hand' ? [1] : [1, 1.75], out: unknown[] = [];
  for (const l of lods) { const m = mesh(name, s, s.cell * l), nv = m.pos.length / 3; let R = 0; for (const v of m.pos) R = Math.max(R, Math.abs(v)); const pos = Int16Array.from({ length: nv * 4 }, (_, i) => (i % 4 === 3 ? 0 : Math.round(((m.pos[((i / 4) | 0) * 3 + (i % 4)] as number) / R) * 32767))), nrm = Int8Array.from({ length: nv * 4 }, (_, i) => (i % 4 === 3 ? 0 : Math.round((m.nrm[((i / 4) | 0) * 3 + (i % 4)] as number) * 127))), col = Uint8Array.from({ length: nv * 4 }, (_, i) => (i % 4 === 3 ? 255 : Math.min(255, Math.round((m.col[((i / 4) | 0) * 3 + (i % 4)] as number) * 255)))), misc = Uint8Array.from(m.misc, (v) => Math.round(v * 255)), si = Uint8Array.from(m.si), sw = Uint8Array.from(m.sw, (v) => Math.round(v * 255)); out.push({ nv, ni: m.idx.length, r: R, pos: put(pos), nrm: put(nrm), col: put(col), misc: put(misc), si: put(si), sw: put(sw), idx: put(Uint16Array.from(m.idx)) }); if (nv > 65535) throw new Error(name + ' too large'); }
  const j = Buffer.from(JSON.stringify({ bones: s.bones, lods: out })), jl = Buffer.alloc(4), padded = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 32)]); jl.writeUInt32LE(padded.length); writeFileSync(`public/data/c/${name}.bin`, Buffer.concat([jl, padded, ...chunks])); all += off + padded.length; chunks = []; off = 0;
}
console.log('bytes', all);
