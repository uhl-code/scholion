import { ACESFilmicToneMapping, AddEquation, Color, CustomBlending, HalfFloatType, LinearFilter, LinearSRGBColorSpace, Mesh, NoBlending, NoToneMapping, OneFactor, OrthographicCamera, PCFShadowMap, PerspectiveCamera, PlaneGeometry, RGBAFormat, Scene, ShaderMaterial, UnsignedByteType, Vector2, Vector3, WebGLRenderTarget, WebGLRenderer } from 'three';
import { NOISE } from './shared.ts';

export type Preset = 'low' | 'medium' | 'high';
export interface PresetDef { samples: number; shadow: number; lights: number; scale: number; dpr: number; rich: boolean; particles: number; bloom: number; aniso: number; dust: number; far: number }
export const PRESETS: Record<Preset, PresetDef> = {
  low: { samples: 0, shadow: 0, lights: 2, scale: 0.8, dpr: 1, rich: false, particles: 500, bloom: 3, aniso: 2, dust: 120, far: 90 },
  medium: { samples: 2, shadow: 1024, lights: 4, scale: 1, dpr: 1.25, rich: true, particles: 1100, bloom: 4, aniso: 4, dust: 300, far: 130 },
  high: { samples: 4, shadow: 1536, lights: 5, scale: 1, dpr: 1.75, rich: true, particles: 2000, bloom: 5, aniso: 8, dust: 520, far: 170 },
};
const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';

/** Renderer and post chain: HDR scene, bloom pyramid, grading. */
export class Gfx {
  readonly r: WebGLRenderer; readonly canvas: HTMLCanvasElement; preset: Preset = 'medium'; p: PresetDef = PRESETS.medium; w = 1; h = 1; rw = 1; rh = 1;
  /** Dynamic resolution, 0.5 to 1 of the preset. */
  dyn = 1; private hdr!: WebGLRenderTarget; private mips: WebGLRenderTarget[] = []; private quad: Mesh; private qs = new Scene(); private qc = new OrthographicCamera(); private type = HalfFloatType as typeof HalfFloatType | typeof UnsignedByteType; lost = false;
  private down = new ShaderMaterial({ vertexShader: VS, fragmentShader: `varying vec2 vUv;uniform sampler2D t;uniform vec2 px;uniform float k;void main(){vec3 a=texture2D(t,vUv+px*vec2(-1,-1)).rgb,b=texture2D(t,vUv+px*vec2(1,-1)).rgb,c=texture2D(t,vUv+px*vec2(-1,1)).rgb,d=texture2D(t,vUv+px*vec2(1,1)).rgb;vec3 m=texture2D(t,vUv).rgb;if(k>0.){a/=1.+max(a.r,a.g)*.5;b/=1.+max(b.r,b.g)*.5;c/=1.+max(c.r,c.g)*.5;d/=1.+max(d.r,d.g)*.5;m/=1.+max(m.r,m.g)*.5;}vec3 s=(a+b+c+d)*.2+m*.2;if(k>0.){float l=max(s.r,max(s.g,s.b));s*=smoothstep(k*.55,k*1.9,l);}gl_FragColor=vec4(s,1.);}`, uniforms: { t: { value: null }, px: { value: new Vector2() }, k: { value: 0 } }, depthTest: false, depthWrite: false, blending: NoBlending });
  private upm = new ShaderMaterial({ vertexShader: VS, fragmentShader: `varying vec2 vUv;uniform sampler2D t;uniform vec2 px;uniform float k;void main(){vec3 s=texture2D(t,vUv).rgb*4.;s+=texture2D(t,vUv+px*vec2(1,0)).rgb*2.+texture2D(t,vUv-px*vec2(1,0)).rgb*2.+texture2D(t,vUv+px*vec2(0,1)).rgb*2.+texture2D(t,vUv-px*vec2(0,1)).rgb*2.;s+=texture2D(t,vUv+px).rgb+texture2D(t,vUv-px).rgb+texture2D(t,vUv+px*vec2(1,-1)).rgb+texture2D(t,vUv+px*vec2(-1,1)).rgb;gl_FragColor=vec4(s/16.*k,1.);}`, uniforms: { t: { value: null }, px: { value: new Vector2() }, k: { value: 1 } }, depthTest: false, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor });
  readonly grade = { t: { value: null as unknown }, b: { value: null as unknown }, uExp: { value: 1 }, uBloom: { value: 0.75 }, uVig: { value: 0.42 }, uGrain: { value: 0.022 }, uSat: { value: 1 }, uLift: { value: new Vector3() }, uGain: { value: new Vector3(1, 1, 1) }, uTime: { value: 0 }, uHurt: { value: 0 }, uLow: { value: 0 }, uFlash: { value: new Vector3() }, uDark: { value: 0 }, uFade: { value: 0 }, uAsp: { value: 1.7 }, uAb: { value: 0 }, uPx: { value: new Vector2() } };
  private comp = new ShaderMaterial({ vertexShader: VS, uniforms: this.grade as never, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false, fragmentShader: `varying vec2 vUv;uniform sampler2D t,b;uniform float uExp,uBloom,uVig,uGrain,uSat,uTime,uHurt,uLow,uDark,uFade,uAsp,uAb;uniform vec3 uLift,uGain,uFlash;uniform vec2 uPx;${NOISE}
vec3 tm(vec3 x){x*=.62;return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
void main(){vec2 q=vUv-.5;float r2=dot(q*vec2(uAsp*.75,1.),q*vec2(uAsp*.75,1.));vec2 ab=q*r2*uAb;vec3 c;if(uAb>0.){c=vec3(texture2D(t,vUv+ab).r,texture2D(t,vUv).g,texture2D(t,vUv-ab).b);}else c=texture2D(t,vUv).rgb;
c+=texture2D(b,vUv).rgb*uBloom;c+=uFlash*(.35+.65*(1.-r2));c*=uExp;c*=1.-uVig*smoothstep(.08,.75,r2)*(1.+uDark*.7);c=tm(c);
float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,uSat*(1.-uLow*.55));c=pow(max(c*uGain+uLift*(1.-c),0.),vec3(1./2.2));
float e=smoothstep(.12,.62,r2+.1*(fbm(vUv*vec2(uAsp,1.)*5.+uTime*.12)-.5));c=mix(c,vec3(.02,.03,.05),e*uLow*.62);c=mix(c,vec3(.55,.16,.07)*(.4+.6*l),e*uHurt*.7);
c+=(h12(vUv*vec2(913.,517.)+fract(uTime)*61.)-.5)*uGrain*(1.2-l);c=mix(c,vec3(.012,.014,.02),uFade);gl_FragColor=vec4(c,1.);}` });

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas; this.r = new WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, depth: false, powerPreference: 'high-performance' });
    const r = this.r; r.outputColorSpace = LinearSRGBColorSpace; r.toneMapping = NoToneMapping; r.autoClear = false; r.shadowMap.type = PCFShadowMap; r.info.autoReset = false; r.setPixelRatio(1); void ACESFilmicToneMapping;
    if (!r.extensions.has('EXT_color_buffer_float') && !r.extensions.has('EXT_color_buffer_half_float')) this.type = UnsignedByteType;
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.comp); this.quad.frustumCulled = false; this.qs.add(this.quad);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }); canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.build(); });
  }
  setPreset(p: Preset): void { this.preset = p; this.p = PRESETS[p]; this.r.shadowMap.enabled = this.p.shadow > 0; this.resize(this.w, this.h); }
  resize(w: number, h: number): void { this.w = Math.max(1, w); this.h = Math.max(1, h); this.build(); }
  private build(): void {
    const dpr = Math.min(globalThis.devicePixelRatio || 1, this.p.dpr); let ow = Math.round(this.w * dpr), oh = Math.round(this.h * dpr); const cap = 2560; if (ow > cap) { oh = Math.round((oh * cap) / ow); ow = cap; }
    this.r.setSize(ow, oh, false); const k = this.p.scale * this.dyn; this.rw = Math.max(2, Math.round(ow * k)); this.rh = Math.max(2, Math.round(oh * k));
    this.hdr?.dispose(); for (const m of this.mips) m.dispose(); this.mips = [];
    this.hdr = new WebGLRenderTarget(this.rw, this.rh, { type: this.type, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: true, stencilBuffer: false, samples: this.p.samples });
    let mw = this.rw, mh = this.rh; for (let i = 0; i < this.p.bloom; i++) { mw = Math.max(2, mw >> 1); mh = Math.max(2, mh >> 1); this.mips.push(new WebGLRenderTarget(mw, mh, { type: this.type, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false })); }
    this.grade.uAsp.value = this.w / this.h; this.grade.uAb.value = this.preset === 'low' ? 0 : 0.006;
  }
  setDyn(v: number): void { if (Math.abs(v - this.dyn) > 0.02) { this.dyn = v; this.build(); } }
  private pass(m: ShaderMaterial, to: WebGLRenderTarget | null): void { this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.qs, this.qc); }
  /** Draws the world, then the first-person view over it, then the post chain. */
  render(scene: Scene, cam: PerspectiveCamera, vm: Scene | null, vmCam: PerspectiveCamera | null, clear: Color, out: WebGLRenderTarget | null = null): void {
    if (this.lost) return; const r = this.r; r.info.reset(); r.setRenderTarget(this.hdr); r.setClearColor(clear, 1); r.clear(true, true, false); r.render(scene, cam); if (vm && vmCam) { r.clearDepth(); const s = r.shadowMap.enabled; r.shadowMap.enabled = false; r.shadowMap.autoUpdate = false; r.render(vm, vmCam); r.shadowMap.enabled = s; r.shadowMap.autoUpdate = true; }
    let src = this.hdr.texture, sw = this.rw, sh = this.rh; const d = this.down.uniforms, u = this.upm.uniforms; this.mips.forEach((m, i) => { (d['t'] as { value: unknown }).value = src; (d['px'] as { value: Vector2 }).value.set(1 / sw, 1 / sh); (d['k'] as { value: number }).value = i === 0 ? 0.55 : 0; this.pass(this.down, m); src = m.texture; sw = m.width; sh = m.height; });
    for (let i = this.mips.length - 1; i > 0; i--) { const a = this.mips[i] as WebGLRenderTarget; (u['t'] as { value: unknown }).value = a.texture; (u['px'] as { value: Vector2 }).value.set(1 / a.width, 1 / a.height); (u['k'] as { value: number }).value = 0.85; this.pass(this.upm, this.mips[i - 1] as WebGLRenderTarget); }
    this.grade.t.value = this.hdr.texture; this.grade.b.value = this.mips[0]?.texture ?? null; this.grade.uPx.value.set(1 / this.rw, 1 / this.rh); this.pass(this.comp, out); r.setRenderTarget(null);
  }
}
