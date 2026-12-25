/** Colour script: one entry per region. Colours are sRGB hex values, scaled by the numbers next to them. */
export interface Look {
  fog: number; fogK: number; glow: number; glowK: number; density: number; falloff: number; base: number; ambient: number; ambientK: number;
  /** Light of the drowned sun's corona: direction towards it, baked into the scene. */
  sun: readonly [number, number, number]; sunColor: number; sunK: number;
  exposure: number; saturation: number; lift: readonly [number, number, number]; gain: readonly [number, number, number]; vignette: number; wet: number; ash: number; reverb: number;
  /** Size and height of the colossus on the horizon. */
  giant: number; giantY: number; stars: number; /** Strength of the rays around the drowned sun. */ rays: number;
}
export const LOOKS: readonly Look[] = [
  { fog: 0x1d2f36, fogK: 1, glow: 0x86a7a4, glowK: 0.9, density: 0.0175, falloff: 0.12, base: -0.5, ambient: 0x7299ae, ambientK: 0.46, sun: [-0.35, 0.42, -0.84], sunColor: 0x9cc4cc, sunK: 0.5, exposure: 1.2, saturation: 1.05, lift: [0.004, 0.012, 0.018], gain: [1.0, 1.01, 0.98], vignette: 0.4, wet: 1, ash: 0.5, reverb: 1.1, giant: 0.92, giantY: 0.02, stars: 0.25, rays: 1.5 },
  { fog: 0x1c1c36, fogK: 0.8, glow: 0x7e78b4, glowK: 0.75, density: 0.021, falloff: 0.06, base: 0, ambient: 0x8486bc, ambientK: 0.42, sun: [0.55, 0.62, -0.56], sunColor: 0xa9a4e0, sunK: 0.55, exposure: 1.25, saturation: 1.05, lift: [0.008, 0.006, 0.022], gain: [1.02, 0.99, 1.02], vignette: 0.45, wet: 0.3, ash: 0.35, reverb: 4.2, giant: 0.95, giantY: 0.04, stars: 0.4, rays: 1 },
  { fog: 0x2b2013, fogK: 0.6, glow: 0x9a8250, glowK: 0.7, density: 0.013, falloff: 0.05, base: 0, ambient: 0xa8906a, ambientK: 0.5, sun: [-0.5, 0.7, 0.5], sunColor: 0xc9b582, sunK: 0.4, exposure: 1.25, saturation: 0.98, lift: [0.012, 0.009, 0.002], gain: [1.03, 1.0, 0.93], vignette: 0.45, wet: 0.1, ash: 0.7, reverb: 2.4, giant: 0.8, giantY: 0.05, stars: 0.2, rays: 1 },
  { fog: 0x1a1a22, fogK: 0.9, glow: 0xb0563c, glowK: 0.8, density: 0.019, falloff: 0.09, base: -3, ambient: 0x8a9cc0, ambientK: 0.68, sun: [0.2, 0.3, -0.93], sunColor: 0xd8937a, sunK: 0.7, exposure: 1.2, saturation: 1.02, lift: [0.01, 0.004, 0.012], gain: [1.04, 0.98, 0.98], vignette: 0.48, wet: 0.7, ash: 1, reverb: 2, giant: 1.5, giantY: 0.02, stars: 0.6, rays: 1.5 },
];
export const lookOf = (region: number): Look => LOOKS[Math.max(0, Math.min(LOOKS.length - 1, region))] as Look;
