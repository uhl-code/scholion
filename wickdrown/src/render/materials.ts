import { Color, DoubleSide, FrontSide, LinearMipmapLinearFilter, MeshBasicMaterial, MeshStandardMaterial, NoColorSpace, RepeatWrapping, SRGBColorSpace, ShaderChunk, Texture, Vector2 } from 'three';
import type { Material, WebGLProgramParametersWithUniforms } from 'three';
import { UV_SCALE } from '../world/builder.ts';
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
  planks: { tint: 0x8f8578, rough: 1, metal: 0, ns: 1.1, wet: 0.35 }, boards: { tint: 0x8a8278, rough: 1, metal: 0, ns: 1.1, wet: 0.55 }, parquet: { tint: 0xc0a890, rough: 0.95, metal: 0, ns: 0.9, wet: 0 }, plaster: { tint: 0x9c968a, rough: 1, metal: 0, ns: 1, wet: 0.2 }, roof: { tint: 0x9aa4b4, rough: 0.75, metal: 0, ns: 1, wet: 0.5 }, cobble: { tint: 0x8c8d8c, rough: 0.92, metal: 0, ns: 1.3, wet: 1 }, rubble: { tint: 0x8d8f8c, rough: 1, metal: 0, ns: 1.2, wet: 0.35 }, ashlar: { tint: 0x9c9da6, rough: 1, metal: 0, ns: 1.1, wet: 0.3 }, stone: { tint: 0x9a9ba2, rough: 1, metal: 0, ns: 0.9, wet: 0.3 }, rock: { tint: 0x9aa3b0, rough: 0.8, metal: 0, ns: 1.2, wet: 0.5 }, crag: { tint: 0x8f8d8c, rough: 0.9, metal: 0, ns: 1.3, wet: 0.3 }, tiles: { tint: 0xb0b0b8, rough: 1, metal: 0, ns: 0.9, wet: 0.6 }, marble: { tint: 0xb2aeb8, rough: 0.95, metal: 0, ns: 0.8, wet: 0.2 }, mud: { tint: 0x77736a, rough: 0.95, metal: 0, ns: 1.2, wet: 0.8 }, iron: { tint: 0x8d929c, rough: 0.9, metal: 0.7, ns: 0.8, wet: 0 }, brass: { tint: 0xc09a68, rough: 0.9, metal: 0.8, ns: 0.6, wet: 0 }, rust: { tint: 0x8c7466, rough: 1, metal: 0.4, ns: 0.8, wet: 0 }, leather: { tint: 0xc8c0b4, rough: 1, metal: 0, ns: 0.7, wet: 0 }, cloth: { tint: 0xffffff, rough: 1, metal: 0, ns: 1, wet: 0 }, books: { tint: 0xe0d8cc, rough: 1, metal: 0, ns: 1, wet: 0 }, bark: { tint: 0x7d776e, rough: 1, metal: 0, ns: 1.3, wet: 0 }, paper: { tint: 0xffffff, rough: 0.95, metal: 0, ns: 0, wet: 0 }, glow: { tint: 0xffffff, rough: 1, metal: 0, ns: 0, wet: 0 }, glass: { tint: 0xffffff, rough: 0.08, metal: 0, ns: 0, wet: 0 },
};
const PLAIN: readonly Mat[] = ['paper', 'glow', 'glass'];
export const texNames = (m: Mat): string[] => (PLAIN.includes(m) ? [] : [`${m}_c`, `${m}_n`]);

/** Depth of the joints in metres, for materials with a height map. */
const DEEP: Partial<Record<Mat, number>> = { cobble: 0.05, rubble: 0.06, ashlar: 0.028, parquet: 0.007, roof: 0.05, crag: 0.16, rock: 0.16, mud: 0.05, planks: 0.018, boards: 0.018, books: 0.05 };
/** Finds the point where the eye's ray meets the stones (tier 2 and up), then asks whether another stone stands between it and the lantern (tier 3). */
const relief = (tier: number): string => tier < 2 ? '' : `
float eyeK=smoothstep(15.,5.,eye);if(eyeK>0.){vec3 gN=normalize(vWn),gv=(vWp-cameraPosition)/eye,g0=dFdx(vWp),g1=dFdy(vWp),ga=cross(g1,gN),gb=cross(gN,g0);float gd=dot(g0,ga);if(abs(gd)>1e-14){vec3 gU=(ga*dX.x+gb*dY.x)/gd,gV=(ga*dX.y+gb*dY.y)/gd;float nv=max(dot(-gv,gN),.2);const int ST=${tier > 2 ? 18 : 9};vec2 ds=vec2(dot(gv,gU),dot(gv,gV))*uHd*eyeK/(nv*float(ST));float hL=max(0.,.5*log2(max(dot(dX,dX),dot(dY,dY))*262144.)),d=0.,h=1.-textureLod(uHeight,pUv,hL).r,ph=h,pd=0.;for(int i=0;i<ST;i++){if(d>=h)break;ph=h;pd=d;d+=1./float(ST);pUv+=ds;h=1.-textureLod(uHeight,pUv,hL).r;}if(d>0.){float a=max(ph-pd,0.),b=max(d-h,0.),w=a/(a+b+1e-4);pUv-=ds*(1.-w);h=mix(ph,h,w);}pH=mix(1.,1.-h,eyeK);
${tier > 2 ? 'vec3 gl=uLan.xyz-vWp;float ld=length(gl);gl/=ld;float ln=dot(gl,gN);if(ln>.03&&ld<uLan.w){vec2 ls=vec2(dot(gl,gU),dot(gl,gV))*uHd/max(ln,.16);float sh=0.;for(int j=1;j<=6;j++){float q=(1.-pH)*float(j)/6.;sh=max(sh,(textureLod(uHeight,pUv+ls*q,hL).r-pH-q)*(1.2-float(j)*.12));}pSh=1.-clamp(sh*4.5,0.,.85)*eyeK;}' : ''}}}`;
const levelMats = new Map<string, MeshStandardMaterial | MeshBasicMaterial>(); type Own = { uHeight: { value: Texture | null }; uHd: { value: number }; uGs: { value: number }; uWetK: { value: number } };
/** Static scenery: photo textures, baked light in `aBake`, tint per piece, fog. `litter` is the small stuff on the ground, coloured by its points alone. */
export async function levelMaterial(m: Mat | 'litter', level: number): Promise<Material> {
  const plain = m === 'litter' || PLAIN.includes(m), tier = plain ? 0 : DEEP[m] === undefined ? Math.min(level, 1) : level, key = `${m}|${tier}`, old = levelMats.get(key);
  const load = async (q: MeshStandardMaterial): Promise<void> => { if (plain) return; const [c, n, h, g] = await Promise.all([loadTexture(`${m}_c`, true), tier ? loadTexture(`${m}_n`, false) : null, tier > 1 ? loadTexture(`${m}_h`, false) : null, tier ? loadTexture('grain', false) : null]); q.map = c; if (n) q.normalMap = n; (q.userData['own'] as Own).uHeight.value = h; if (g) U.uGrain.value = g; };
  if (old) { if (m !== 'glow') await load(old as MeshStandardMaterial); return old; }
  const s = m === 'litter' ? { tint: 0xffffff, rough: 0.85, metal: 0, ns: 0, wet: 0.4 } : SURF[m];
  if (m === 'glow') { const g = new MeshBasicMaterial({ vertexColors: true, toneMapped: false }); g.onBeforeCompile = (sh) => { common(sh); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp;uniform float uGlow;${FOG}`).replace('#include <opaque_fragment>', 'outgoingLight*=uGlow*(.93+.07*sin(uTime*9.+vWp.x*4.+vWp.z*3.));outgoingLight=applyFog(outgoingLight,cameraPosition,vWp);\n#include <opaque_fragment>'); }; levelMats.set(key, g); return g; }
  const mat = new MeshStandardMaterial({ color: new Color(s.tint).multiplyScalar(m === 'litter' ? 1 : 2), roughness: s.rough, metalness: s.metal, vertexColors: true, side: m === 'litter' ? DoubleSide : FrontSide }), own: Own = { uHeight: { value: null }, uHd: { value: DEEP[m as Mat] ?? 0.01 }, uGs: { value: m === 'litter' ? 1 : 2.7 / UV_SCALE[m] }, uWetK: { value: s.wet } };
  mat.userData['own'] = own; await load(mat); if (tier) mat.normalScale = new Vector2(s.ns, s.ns); else if (!plain) mat.roughness = Math.min(1, s.rough * 0.8);
  if (m === 'glass') { mat.roughness = 0.1; mat.metalness = 0.2; }
  mat.onBeforeCompile = (sh) => {
    common(sh); Object.assign(sh.uniforms, own);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aBake;varying vec4 vBake;varying vec3 vWp;varying vec3 vWn;${m === 'litter' ? 'attribute float aSway;uniform float uTime;' : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvBake=aBake;${m === 'litter' ? 'transformed.xz+=aSway*vec2(sin(uTime*1.6+position.x*1.3+position.z*.7),cos(uTime*1.2+position.z*1.1))*.05;' : ''}`).replace('#include <project_vertex>', '#include <project_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;vWn=normalize(mat3(modelMatrix)*objectNormal);');
    let f = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vBake;varying vec3 vWp;varying vec3 vWn;uniform vec3 uAmb;uniform float uBake,uWetK,uWet,uReflK,uReflY;uniform sampler2D uRefl;uniform mat4 uReflM;${tier ? 'uniform sampler2D uGrain;uniform float uGs;' : ''}${tier > 1 ? 'uniform sampler2D uHeight;uniform float uHd;' : ''}${NOISE}${FOG}`);
    const surface = tier
      ? `float eye=length(cameraPosition-vWp),pH=1.,pSh=1.;${tier > 1 ? `vec2 pUv=vMapUv,dX=dFdx(vMapUv),dY=dFdy(vMapUv);${relief(tier)}\n/* textureGrad is exact at the edges of stones but several times as dear, so only Ultra uses it */${tier > 2 ? 'diffuseColor*=textureGrad(map,pUv,dX,dY);vec4 nr=textureGrad(normalMap,pUv,dX,dY);' : 'diffuseColor*=texture2D(map,pUv);vec4 nr=texture2D(normalMap,pUv);'}float gf=smoothstep(12.,1.5,eye);vec3 gr=texture2D(uGrain,pUv*uGs).xyz-.5;` : `diffuseColor*=texture2D(map,vMapUv);vec4 nr=texture2D(normalMap,vMapUv);${tier < 1 ? 'const float gf=0.;const vec3 gr=vec3(0.);' : 'float gf=smoothstep(12.,1.5,eye);vec3 gr=texture2D(uGrain,vMapUv*uGs).xyz-.5;'}`}float grime=clamp((texture2D(uGrain,vWp.xz*.052+vWp.y*.071).b-.5)*2.2+.5,0.,1.);diffuseColor.rgb*=(1.+gr.b*1.5*gf)${tier > 1 ? '*(.7+.3*smoothstep(0.,.55,pH))' : ''};`
      : `${plain ? '' : 'diffuseColor*=texture2D(map,vMapUv);'}float grime=vn(vWp.xz*.31+vWp.y*.4);const float pSh=1.;`;
    f = f.replace('#include <map_fragment>', `${surface}\nfloat up=clamp(vWn.y,0.,1.);diffuseColor.rgb*=.72+.5*grime;float pud=uWet*uWetK*smoothstep(.45,.75,vn(vWp.xz*.23+4.)+.12*vn(vWp.xz*1.7)${tier > 1 ? '+(.55-pH)*.22' : ''})*smoothstep(.8,.97,up);float damp=uWet*uWetK*smoothstep(1.2,-.4,vWp.y-uFog.z);diffuseColor.rgb*=1.-.45*max(pud,damp*.7);diffuseColor.rgb*=mix(1.,vBake.a,.55);`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor=roughness${tier ? '*clamp(nr.b+gr.b*.5*gf,.05,1.)' : ''};\nfloat pf=smoothstep(.1,.6,pud);roughnessFactor=mix(roughnessFactor,.1,pf*pf);roughnessFactor=mix(roughnessFactor,roughnessFactor*.5,damp);`)
      .replace('#include <normal_fragment_maps>', `${tier ? 'vec3 mapN=vec3(nr.xy*2.-1.,1.);mapN.z=sqrt(max(.04,1.-dot(mapN.xy,mapN.xy)));mapN.xy=mapN.xy*normalScale+gr.xy*1.3*gf;normal=normalize(tbn*mapN);' : ''}\nnormal=normalize(mix(normal,nonPerturbedNormal,smoothstep(0.,.35,pud)*.92));`)
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nirradiance+=(vBake.rgb*vBake.rgb*4.*uBake+uAmb*(.45+.55*vWn.y)*vBake.a)*3.14159;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${tier > 2 ? 'reflectedLight.directDiffuse*=pSh;reflectedLight.directSpecular*=pSh;' : ''}`)
      .replace('#include <opaque_fragment>', `${s.wet > 0 && !plain ? 'if(uReflK>0.&&pud>.02){vec4 q=uReflM*vec4(vWp,1.);vec3 vd=normalize(vWp-cameraPosition);vec2 rp=(vec2(vn(vWp.xz*3.+uTime*.6),vn(vWp.zx*3.3-uTime*.5))-.5)*.012;float fr=.04+.8*pow(1.-clamp(-vd.y,0.,1.),4.);outgoingLight+=texture2D(uRefl,q.xy/q.w+rp).rgb*fr*pf*pf*uReflK*smoothstep(1.6,.6,abs(vWp.y-uReflY));}' : ''}outgoingLight=applyFog(outgoingLight,cameraPosition,vWp);\n#include <opaque_fragment>`);
    sh.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => (plain ? `lvl0${m === 'litter' ? 'l' : ''}` : `lvl${tier}${s.wet > 0 ? 'w' : ''}`); levelMats.set(key, mat); return mat;
}

/** Living things: vertex colours, bark-like detail, glowing parts, rim light, burning away. */
export function creatureMaterial(detail: Texture | null, o: { emit?: number; rim?: number; colossus?: boolean; hand?: boolean } = {}): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0, side: DoubleSide }), own = { uBurn: { value: 0 }, uEmit: { value: o.emit ?? 1 }, uEmitCol: { value: [1, 1, 1] }, uFlash: { value: 0 }, uRim: { value: o.rim ?? 1 }, uHide: { value: 0 }, uFire: { value: 0 }, uMark: { value: 0 }, uDetail: { value: detail }, uDs: { value: 1.4 }, uSway: { value: 0.05 } };
  mat.userData['u'] = own;
  mat.onBeforeCompile = (sh) => {
    common(sh); Object.assign(sh.uniforms, own);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMisc;varying vec4 vMisc;varying vec3 vWp,vRp,vRn;uniform float uTime,uSway;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMisc=aMisc;vRp=position;vRn=normal;transformed+=vec3(sin(uTime*1.7+position.y*3.+position.x*5.),0.,cos(uTime*1.3+position.y*2.6+position.z*4.))*aMisc.w*aMisc.w*uSway;').replace('#include <project_vertex>', '#include <project_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vMisc;varying vec3 vWp,vRp,vRn;uniform vec3 uAmb,uEmitCol;uniform float uBurn,uEmit,uFlash,uRim,uHide,uFire,uMark,uDs;uniform sampler2D uDetail,uGrain;uniform float uFine;float vWn2(vec3 n){return (vec4(n,0.)*viewMatrix).y;}${NOISE}${FOG}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nfloat bn=0.;if(uBurn>0.){bn=vn3(vRp*7.)*.6+vn3(vRp*19.)*.25+.15*clamp(vRp.y*.4,0.,1.);if(bn<uBurn*1.08-.04)discard;}vec3 tw=pow(abs(vRn),vec3(4.));tw/=tw.x+tw.y+tw.z;vec3 det=texture2D(uDetail,vRp.zy*uDs).xyz*tw.x+texture2D(uDetail,vRp.xz*uDs).xyz*tw.y+texture2D(uDetail,vRp.xy*uDs).xyz*tw.z;if(uFine>.5){vec2 gu=tw.x>.5?vRp.zy:tw.y>.5?vRp.xz:vRp.xy;vec3 g2=texture2D(uGrain,gu*uDs*3.7).xyz-.5;float gk=smoothstep(14.,3.,length(vViewPosition));det=clamp(det+vec3(g2.xy*.9,g2.z*.7)*gk,0.,1.);}float soft=1.-max(vMisc.y,vMisc.z);diffuseColor.rgb*=mix(1.,${o.hand ? '.5+det.b*.8' : '.16+det.b*1.35'},soft)*vMisc.x*mix(${o.hand ? '1.' : '.11'},1.,max(vMisc.y,vMisc.z*.35));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(mix(.8,.38,det.b*.7),.42,vMisc.z);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vMisc.z*.75;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nvec2 dn=(det.xy*2.-1.)*soft;normal=normalize(normal+1.25*(dn.x*normalize(cross(normal,vec3(0.,1.,.01)))+dn.y*vec3(0.,1.,0.)));')
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nirradiance+=uAmb*(1.5+.8*normal.y)*vMisc.x*3.14159;')
      .replace('#include <opaque_fragment>', `vec3 vd=normalize(cameraPosition-vWp);float fr=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),3.);outgoingLight+=fogTint(-vd)*fr*uRim*(.4+.6*vMisc.x)*(.7+.5*vWn2(normal))*2.;outgoingLight*=1.-uHide*.96;outgoingLight+=diffuseColor.rgb/max(vMisc.x,.2)*uEmitCol*vMisc.y*uEmit*7.;outgoingLight+=uFlash*vec3(1.,.62,.3)*(.12+.3*vMisc.x*det.b+.8*fr);outgoingLight+=uMark*vec3(1.,.8,.45)*fr*1.6;if(uFire>0.)outgoingLight+=vec3(1.6,.55,.12)*uFire*smoothstep(.45,.8,vn3(vRp*5.+vec3(0.,-uTime*2.4,0.)))*1.3;if(uBurn>0.){float e=smoothstep(.16,0.,bn-uBurn*1.08+.04);outgoingLight=mix(outgoingLight,vec3(3.6,1.25,.28),e*e)+vec3(1.,.3,.06)*e;}${o.colossus ? 'vec3 cd=normalize(vWp-cameraPosition);vec3 em=diffuseColor.rgb*vMisc.y*uEmit*3.;float hz=cd.y+.05*(vn(vWp.xy*.03+uTime*.04)-.5);outgoingLight=fogTint(cd)*(.13+.55*fr*vMisc.x+.35*smoothstep(.3,.02,hz))+em;diffuseColor.a=smoothstep(.015,.2,hz);' : o.hand ? '' : 'outgoingLight=applyFog(outgoingLight,cameraPosition,vWp);'}\n#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => (o.colossus ? 'colossus' : o.hand ? 'hand' : 'creature'); return mat;
}
export type CreatureUniforms = { uBurn: { value: number }; uEmit: { value: number }; uEmitCol: { value: number[] }; uFlash: { value: number }; uRim: { value: number }; uHide: { value: number }; uFire: { value: number }; uMark: { value: number }; uDetail: { value: Texture | null }; uDs: { value: number }; uSway: { value: number } };
