import { AdditiveBlending, Color, Group, LatheGeometry, Mesh, MeshStandardMaterial, Sprite, SpriteMaterial, CanvasTexture, Vector2, BoxGeometry, MeshBasicMaterial, SphereGeometry } from 'three';
import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U } from './shared.ts';
import { FOG } from './shared.ts';
import { loadTexture } from './materials.ts';

/** Metal and other plain parts that are not part of the baked scenery. */
const cache = new Map<string, MeshStandardMaterial>();
export async function metal(name: 'brass' | 'iron' | 'rust' | 'leather' | 'planks', tint = 0xffffff, scale = 1): Promise<MeshStandardMaterial> {
  const key = `${name}|${tint}|${scale}`, old = cache.get(key); if (old) return old; const [c, n] = await Promise.all([loadTexture(`${name}_c`, true), loadTexture(`${name}_n`, false)]); const metalness = name === 'brass' ? 0.85 : name === 'iron' ? 0.75 : name === 'rust' ? 0.4 : 0;
  const m = new MeshStandardMaterial({ map: c, normalMap: n, roughnessMap: n, color: tint, metalness, roughness: name === 'brass' ? 0.8 : 1, normalScale: new Vector2(0.7, 0.7) }); worldFog(m, scale); cache.set(key, m); return m;
}
/** Adds the scene's fog and ambient light to a standard material. */
export function worldFog(m: MeshStandardMaterial, uv = 1, amb = 1): MeshStandardMaterial {
  m.onBeforeCompile = (sh) => { for (const [k, v] of Object.entries(U)) sh.uniforms[k] = v; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;'); if (uv !== 1) sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv*=${uv.toFixed(2)};\n#endif\n#ifdef USE_NORMALMAP\nvNormalMapUv*=${uv.toFixed(2)};\n#endif\n#ifdef USE_ROUGHNESSMAP\nvRoughnessMapUv*=${uv.toFixed(2)};\n#endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp;uniform vec3 uAmb;${FOG}`).replace('texelRoughness.g', 'texelRoughness.b').replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\nirradiance+=uAmb*${(1.4 * amb).toFixed(2)}*(.7+.3*normal.y)*3.14159;`).replace('#include <opaque_fragment>', 'vec3 vdR=normalize(cameraPosition-vWp);outgoingLight+=fogTint(reflect(-vdR,inverseTransformDirection(normal,viewMatrix)))*(metalnessFactor*.35+.05)*(1.-roughnessFactor*.6);outgoingLight=applyFog(outgoingLight,cameraPosition,vWp);\n#include <opaque_fragment>'); }; m.customProgramCacheKey = () => `prop${uv}|${amb}`; return m;
}
let glowTex: CanvasTexture | null = null;
export function glowTexture(): CanvasTexture { if (glowTex) return glowTex; const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d') as CanvasRenderingContext2D, g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,.55)'); g.addColorStop(0.45, 'rgba(255,255,255,.14)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); glowTex = new CanvasTexture(c); return glowTex; }
export function halo(color: number, size: number, k = 1): Sprite { const s = new Sprite(new SpriteMaterial({ map: glowTexture(), color: new Color(color).multiplyScalar(k), blending: AdditiveBlending, depthWrite: false, transparent: true, fog: false })); s.scale.setScalar(size); s.renderOrder = 5; return s; }

const prof = (p: readonly (readonly [number, number])[]): Vector2[] => p.map((q) => new Vector2(q[0], q[1]));
let bellGeo: LatheGeometry | null = null;
export async function makeBell(): Promise<Group> { const g = new Group(), m = await metal('brass', 0xa89070, 2); bellGeo ??= new LatheGeometry(prof([[0.02, 0], [0.2, -0.02], [0.32, -0.12], [0.38, -0.35], [0.46, -0.75], [0.62, -1.08], [0.82, -1.28], [0.86, -1.36], [0.8, -1.38], [0.72, -1.26], [0.5, -0.95], [0.36, -0.4], [0.02, -0.15]]), 28); const b = new Mesh(bellGeo, m); b.castShadow = true; g.add(b); const yoke = new Mesh(new BoxGeometry(1.3, 0.26, 0.24), await metal('planks', 0x776655, 1)); yoke.position.y = 0.12; g.add(yoke); clapper ??= mergeGeometries([new SphereGeometry(0.13, 10, 8).translate(0, -1.36, 0), new BoxGeometry(0.04, 1.1, 0.04).translate(0, -0.8, 0)]); g.add(new Mesh(clapper, await metal('iron'))); return g; }
let vial: LatheGeometry | null = null, cap: LatheGeometry | null = null, cage: BufferGeometry | null = null, clapper: BufferGeometry | null = null; const glass = new MeshBasicMaterial({ color: new Color(3.2, 1.5, 0.45) });
/** Flask of lamp oil: warm, upright, with a steady ring. The False Lantern copies it badly. */
export async function makeOil(): Promise<Group> { const g = new Group(), m = await metal('brass'); vial ??= new LatheGeometry(prof([[0.01, 0.02], [0.09, 0.03], [0.13, 0.1], [0.13, 0.22], [0.06, 0.32], [0.05, 0.36]]), 14); cap ??= new LatheGeometry(prof([[0.14, 0], [0.16, 0.02], [0.14, 0.05], [0.1, 0.02]]), 14); g.add(new Mesh(vial, glass)); cage ??= mergeGeometries([cap, cap.clone().scale(0.55, 0.55, 0.55).translate(0, 0.34, 0), ...[0, 1, 2, 3].map((i) => new BoxGeometry(0.018, 0.36, 0.018).translate(Math.cos(i * 1.571) * 0.145, 0.19, Math.sin(i * 1.571) * 0.145))]); g.add(new Mesh(cage, m)); const h = halo(0xff9a3c, 1.5, 0.8); h.position.y = 0.2; g.add(h); return g; }
