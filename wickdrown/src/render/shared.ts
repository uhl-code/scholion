import { Color, DataTexture, Matrix4, Vector2, Vector3, Vector4 } from 'three';
import type { Texture } from 'three';

export const flat: Texture = new DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); flat.needsUpdate = true;

/** Uniforms shared by every material of the scene. */
export const U = {
  uTime: { value: 0 }, uFogCol: { value: new Color(0x223038) }, uFogCol2: { value: new Color(0x4a5a60) }, uFog: { value: new Vector4(0.03, 0.12, 0, 1) },
  /** Lantern position and reach. */
  uLan: { value: new Vector4(0, 0, 0, 12) }, uLanCol: { value: new Color(1, 0.62, 0.28) }, uAmb: { value: new Color(0.05, 0.06, 0.08) }, uBake: { value: 1 }, uGlow: { value: 1 }, uWet: { value: 0.3 },
  uGlowDir: { value: new Vector3(0, 0, -1) }, uWind: { value: new Vector2(0.3, 0.1) }, uBeam: { value: new Vector4(0, 0, 0, 0) },
  /** Close-up grain, the mirror image of the water with its matrix, and how much of both the quality level allows. */
  uGrain: { value: flat as Texture }, uRefl: { value: flat as Texture }, uReflM: { value: new Matrix4() }, uReflK: { value: 0 }, uReflY: { value: 0 }, uFine: { value: 0 },
};
export const NOISE = /* glsl */ `
float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float h13(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),f.x),f.y);}
float vn3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+17.;a*=.5;}return s;}`;
/** Height fog that glows near the lantern; the same function colours the horizon of the sky. */
export const FOG = /* glsl */ `
uniform float uTime;uniform vec3 uFogCol,uFogCol2,uLanCol,uGlowDir;uniform vec4 uFog,uLan,uBeam;
vec3 fogTint(vec3 d){float g=pow(max(dot(normalize(vec3(d.x,0.,d.z)),uGlowDir),0.),3.);return mix(uFogCol,uFogCol2,g*.75+.12*clamp(d.y*2.,0.,1.));}
float fogAmount(vec3 c,vec3 p){vec3 r=p-c;float l=length(r);if(l<.001)return 0.;float k=uFog.y,dy=r.y;float h=exp(-k*max(c.y-uFog.z,-2.))*(abs(dy)<.01?1.:(1.-exp(-k*dy))/(k*dy));return 1.-exp(-l*uFog.x*clamp(h,0.,3.)*uFog.w);}
vec3 lanternHaze(vec3 c,vec3 p){vec3 r=p-c;float l=length(r);vec3 d=r/max(l,.001);float b=dot(uLan.xyz-c,d);float q=length(uLan.xyz-c-d*clamp(b,0.,l));return uLanCol*(.02*uFog.w)*smoothstep(uLan.w*.42,0.,q)*(1.-exp(-l*.13));}
float darkBeam(vec3 p){if(uBeam.w<=0.)return 1.;vec2 d=p.xz-uBeam.xy;float l=length(d);float a=atan(d.x,d.y)-uBeam.z;a=abs(mod(a+1.5708,3.14159)-1.5708);return mix(1.,smoothstep(1.1,2.4,a*l),uBeam.w*smoothstep(1.,4.,l));}
vec3 applyFog(vec3 col,vec3 c,vec3 p){float f=fogAmount(c,p);vec3 d=normalize(p-c);float b=darkBeam(p);return mix(col*(.08+.92*b),fogTint(d)*(.2+.8*b),f)+lanternHaze(c,p);}`;
export const c3 = (hex: number, k = 1): Color => new Color(hex).multiplyScalar(k);
