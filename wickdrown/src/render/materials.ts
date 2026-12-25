import { Color, DoubleSide, LinearMipmapLinearFilter, MeshBasicMaterial, MeshStandardMaterial, NoColorSpace, RepeatWrapping, SRGBColorSpace, ShaderChunk, Texture, Vector2 } from 'three';
import type { Material, WebGLProgramParametersWithUniforms } from 'three';
import type { Mat } from '../world/builder.ts';
import { FOG, NOISE, U } from './shared.ts';

// Our normal maps keep the roughness in the blue channel, so that one picture does the work of two. The library expects
// the third part of the normal there: rebuild it from the other two, and read the roughness from blue.
const patch = (chunk: 'normal_fragment_maps' | 'roughnessmap_fragment', a: string, b: string): void => { if (!ShaderChunk[chunk].includes(a)) throw new Error(chunk); ShaderChunk[chunk] = ShaderChunk[chunk].replace(a, b); };
patch('normal_fragment_maps', 'mapN.xy *= normalScale;', 'mapN.z = sqrt( max( 0.04, 1.0 - dot( mapN.xy, mapN.xy ) ) );\n\tmapN.xy *= normalScale;');
patch('roughnessmap_fragment', 'texelRoughness.g', 'texelRoughness.b');

const files = new Map<string, Promise<Texture>>();
export let aniso = 4; export const setAniso = (v: number): void => { aniso = v; };
/** Bytes loaded so far, for the loading bar and the QA report. */
export function loadTexture(name: string, srgb: boolean): Promise<Texture> {
  let p = files.get(name);
  if (!p) {
    p = fetch(`./tex/${name}.webp`).then((r) => r.blob()).then((b) => createImageBitmap(b, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })).then((img) => {
      const t = new Texture(img); t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; t.flipY = false; t.minFilter = LinearMipmapLinearFilter; t.anisotropy = aniso; t.needsUpdate = true; return t;
    }); files.set(name, p); p.catch(() => files.delete(name));
  } return p;
}
export function dropTextures(keep: ReadonlySet<string>): void { for (const [k, p] of files) if (!keep.has(k)) { files.delete(k); void p.then((t) => { (t.image as ImageBitmap | null)?.close?.(); t.dispose(); }); } }

const common = (sh: WebGLProgramParametersWithUniforms): void => { for (const [k, v] of Object.entries(U)) sh.uniforms[k] = v; };
/** Surface properties per material of the kit. */
const SURF: Record<Mat, { tint: number; rough: number; metal: number; ns: number; wet: number }> = {
  planks: { tint: 0x8f8578, rough: 1, metal: 0, ns: 1.1, wet: 0.35 }, boards: { tint: 0x8a8278, rough: 1, metal: 0, ns: 1.1, wet: 0.55 }, parquet: { tint: 0xc0a890, rough: 0.95, metal: 0, ns: 0.9, wet: 0 }, plaster: { tint: 0x9c968a, rough: 1, metal: 0, ns: 1, wet: 0.2 }, roof: { tint: 0x9aa4b4, rough: 0.75, metal: 0, ns: 1, wet: 0.5 }, cobble: { tint: 0x8c8d8c, rough: 0.92, metal: 0, ns: 1.3, wet: 1 }, rubble: { tint: 0x8d8f8c, rough: 1, metal: 0, ns: 1.2, wet: 0.35 }, ashlar: { tint: 0x9c9da6, rough: 1, metal: 0, ns: 1.1, wet: 0.3 }, stone: { tint: 0x9a9ba2, rough: 1, metal: 0, ns: 0.9, wet: 0.3 }, rock: { tint: 0x9aa3b0, rough: 0.8, metal: 0, ns: 1.2, wet: 0.5 }, crag: { tint: 0x8f8d8c, rough: 0.9, metal: 0, ns: 1.3, wet: 0.3 }, tiles: { tint: 0xb0b0b8, rough: 1, metal: 0, ns: 0.9, wet: 0.6 }, marble: { tint: 0xb2aeb8, rough: 0.95, metal: 0, ns: 0.8, wet: 0.2 }, mud: { tint: 0x77736a, rough: 0.95, metal: 0, ns: 1.2, wet: 0.8 }, iron: { tint: 0x8d929c, rough: 0.9, metal: 0.7, ns: 0.8, wet: 0 }, brass: { tint: 0xc09a68, rough: 0.9, metal: 0.8, ns: 0.6, wet: 0 }, rust: { tint: 0x8c7466, rough: 1, metal: 0.4, ns: 0.8, wet: 0 }, leather: { tint: 0xc8c0b4, rough: 1, metal: 0, ns: 0.7, wet: 0 }, books: { tint: 0xe0d8cc, rough: 1, metal: 0, ns: 1, wet: 0 }, bark: { tint: 0x7d776e, rough: 1, metal: 0, ns: 1.3, wet: 0 }, paper: { tint: 0xffffff, rough: 0.95, metal: 0, ns: 0, wet: 0 }, glow: { tint: 0xffffff, rough: 1, metal: 0, ns: 0, wet: 0 }, glass: { tint: 0xffffff, rough: 0.08, metal: 0, ns: 0, wet: 0 },
};
const PLAIN: readonly Mat[] = ['paper', 'glow', 'glass'];
export const texNames = (m: Mat): string[] => (PLAIN.includes(m) ? [] : [`${m}_c`, `${m}_n`]);

const levelMats = new Map<string, MeshStandardMaterial | MeshBasicMaterial>();
/** Static scenery: photo textures, baked light in `aBake`, tint per piece, fog. */
export async function levelMaterial(m: Mat, rich: boolean): Promise<Material> {
  const key = `${m}|${rich ? 1 : 0}`, old = levelMats.get(key); if (old) { if (!PLAIN.includes(m)) { (old as MeshStandardMaterial).map = await loadTexture(`${m}_c`, true); if (rich) (old as MeshStandardMaterial).normalMap = (old as MeshStandardMaterial).roughnessMap = await loadTexture(`${m}_n`, false); } return old; }
  const s = SURF[m];
  if (m === 'glow') { const g = new MeshBasicMaterial({ vertexColors: true, toneMapped: false }); g.onBeforeCompile = (sh) => { common(sh); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp;uniform float uGlow;${FOG}`).replace('#include <opaque_fragment>', 'outgoingLight*=uGlow*(.93+.07*sin(uTime*9.+vWp.x*4.+vWp.z*3.));outgoingLight=applyFog(outgoingLight,cameraPosition,vWp);\n#include <opaque_fragment>'); }; levelMats.set(key, g); return g; }
  const mat = new MeshStandardMaterial({ color: new Color(s.tint).multiplyScalar(2), roughness: s.rough, metalness: s.metal, vertexColors: true });
  if (!PLAIN.includes(m)) { const [c, n] = await Promise.all([loadTexture(`${m}_c`, true), rich ? loadTexture(`${m}_n`, false) : Promise.resolve(null)]); mat.map = c; if (n) { mat.normalMap = n; mat.roughnessMap = n; mat.normalScale = new Vector2(s.ns, s.ns); } else mat.roughness = Math.min(1, s.rough * 0.8); }
  if (m === 'glass') { mat.roughness = 0.1; mat.metalness = 0.2; }
  const wet = s.wet;
  mat.onBeforeCompile = (sh) => {
    common(sh); sh.uniforms['uWetK'] = { value: wet };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aBake;varying vec4 vBake;varying vec3 vWp;varying vec3 vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBake=aBake;').replace('#include <project_vertex>', '#include <project_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;vWn=normalize(mat3(modelMatrix)*objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vBake;varying vec3 vWp;varying vec3 vWn;uniform vec3 uAmb;uniform float uBake,uWetK,uWet;${NOISE}${FOG}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\nfloat up=clamp(vWn.y,0.,1.);float grime=vn(vWp.xz*.31+vWp.y*.4);diffuseColor.rgb*=.72+.5*grime;float pud=uWet*uWetK*smoothstep(.45,.75,vn(vWp.xz*.23+4.)+.12*vn(vWp.xz*1.7))*smoothstep(.8,.97,up);float damp=uWet*uWetK*smoothstep(1.2,-.4,vWp.y-uFog.z);diffuseColor.rgb*=1.-.45*max(pud,damp*.7);diffuseColor.rgb*=mix(1.,vBake.a,.55);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nfloat pf=smoothstep(.1,.6,pud);roughnessFactor=mix(roughnessFactor,.1,pf*pf);roughnessFactor=mix(roughnessFactor,roughnessFactor*.5,damp);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(mix(normal,nonPerturbedNormal,smoothstep(0.,.35,pud)*.92));')
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nirradiance+=(vBake.rgb*vBake.rgb*4.*uBake+uAmb*(.45+.55*vWn.y)*vBake.a)*3.14159;')
      .replace('#include <opaque_fragment>', 'outgoingLight=applyFog(outgoingLight,cameraPosition,vWp);\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => `lvl${rich ? 1 : 0}`; levelMats.set(key, mat); return mat;
}

/** Living things: vertex colours, bark-like detail, glowing parts, rim light, burning away. */
export function creatureMaterial(detail: Texture | null, o: { emit?: number; rim?: number; colossus?: boolean; hand?: boolean } = {}): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0, side: DoubleSide }), own = { uBurn: { value: 0 }, uEmit: { value: o.emit ?? 1 }, uEmitCol: { value: [1, 1, 1] }, uFlash: { value: 0 }, uRim: { value: o.rim ?? 1 }, uHide: { value: 0 }, uFire: { value: 0 }, uMark: { value: 0 }, uDetail: { value: detail }, uDs: { value: 1.4 }, uSway: { value: 0.05 } };
  mat.userData['u'] = own;
  mat.onBeforeCompile = (sh) => {
    common(sh); Object.assign(sh.uniforms, own);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMisc;varying vec4 vMisc;varying vec3 vWp,vRp,vRn;uniform float uTime,uSway;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMisc=aMisc;vRp=position;vRn=normal;transformed+=vec3(sin(uTime*1.7+position.y*3.+position.x*5.),0.,cos(uTime*1.3+position.y*2.6+position.z*4.))*aMisc.w*aMisc.w*uSway;').replace('#include <project_vertex>', '#include <project_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vMisc;varying vec3 vWp,vRp,vRn;uniform vec3 uAmb,uEmitCol;uniform float uBurn,uEmit,uFlash,uRim,uHide,uFire,uMark,uDs;uniform sampler2D uDetail;float vWn2(vec3 n){return (vec4(n,0.)*viewMatrix).y;}${NOISE}${FOG}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nfloat bn=0.;if(uBurn>0.){bn=vn3(vRp*7.)*.6+vn3(vRp*19.)*.25+.15*clamp(vRp.y*.4,0.,1.);if(bn<uBurn*1.08-.04)discard;}vec3 tw=pow(abs(vRn),vec3(4.));tw/=tw.x+tw.y+tw.z;vec3 det=texture2D(uDetail,vRp.zy*uDs).xyz*tw.x+texture2D(uDetail,vRp.xz*uDs).xyz*tw.y+texture2D(uDetail,vRp.xy*uDs).xyz*tw.z;float soft=1.-max(vMisc.y,vMisc.z);diffuseColor.rgb*=mix(1.,.35+det.b*.95,soft)*vMisc.x*mix(${o.hand ? '1.' : '.11'},1.,max(vMisc.y,vMisc.z*.35));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(mix(.8,.38,det.b*.7),.42,vMisc.z);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vMisc.z*.75;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nvec2 dn=(det.xy*2.-1.)*soft;normal=normalize(normal+.8*(dn.x*normalize(cross(normal,vec3(0.,1.,.01)))+dn.y*vec3(0.,1.,0.)));')
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nirradiance+=uAmb*(1.5+.8*normal.y)*vMisc.x*3.14159;')
      .replace('#include <opaque_fragment>', `vec3 vd=normalize(cameraPosition-vWp);float fr=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),3.);outgoingLight+=fogTint(-vd)*fr*uRim*(.4+.6*vMisc.x)*(.7+.5*vWn2(normal))*2.;outgoingLight*=1.-uHide*.96;outgoingLight+=diffuseColor.rgb/max(vMisc.x,.2)*uEmitCol*vMisc.y*uEmit*7.;outgoingLight+=uFlash*vec3(1.,.62,.3)*(.12+.3*vMisc.x*det.b+.8*fr);outgoingLight+=uMark*vec3(1.,.8,.45)*fr*1.6;if(uFire>0.)outgoingLight+=vec3(1.6,.55,.12)*uFire*smoothstep(.45,.8,vn3(vRp*5.+vec3(0.,-uTime*2.4,0.)))*1.3;if(uBurn>0.){float e=smoothstep(.16,0.,bn-uBurn*1.08+.04);outgoingLight=mix(outgoingLight,vec3(3.6,1.25,.28),e*e)+vec3(1.,.3,.06)*e;}${o.colossus ? 'vec3 cd=normalize(vWp-cameraPosition);vec3 em=diffuseColor.rgb*vMisc.y*uEmit*3.;float hz=cd.y+.05*(vn(vWp.xy*.03+uTime*.04)-.5);outgoingLight=fogTint(cd)*(.13+.55*fr*vMisc.x+.35*smoothstep(.3,.02,hz))+em;diffuseColor.a=smoothstep(.015,.2,hz);' : o.hand ? '' : 'outgoingLight=applyFog(outgoingLight,cameraPosition,vWp);'}\n#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => (o.colossus ? 'colossus' : o.hand ? 'hand' : 'creature'); return mat;
}
export type CreatureUniforms = { uBurn: { value: number }; uEmit: { value: number }; uEmitCol: { value: number[] }; uFlash: { value: number }; uRim: { value: number }; uHide: { value: number }; uFire: { value: number }; uMark: { value: number }; uDetail: { value: Texture | null }; uDs: { value: number }; uSway: { value: number } };
