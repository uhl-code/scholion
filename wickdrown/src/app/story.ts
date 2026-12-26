import { smooth } from '../core/math.ts';

/** The opening: how the sun was lost, told in four sentences. Times in seconds. */
export const LINES: readonly { from: number; to: number; key: 'story.1' | 'story.2' | 'story.3' | 'story.4' }[] = [
  { from: 0.6, to: 4.2, key: 'story.1' }, { from: 4.7, to: 9.3, key: 'story.2' }, { from: 9.9, to: 14.1, key: 'story.3' }, { from: 14.6, to: 18.6, key: 'story.4' },
];
export const LENGTH = 18.8;
export const SOUNDS: readonly { at: number; name: string; gain: number; rate?: number }[] = [
  { at: 3.5, name: 'collapse', gain: 0.7, rate: 0.55 }, { at: 3.9, name: 'splash', gain: 0.8, rate: 0.5 }, { at: 5.7, name: 'quenchCall', gain: 1 }, { at: 9.2, name: 'collapse', gain: 0.5, rate: 0.7 }, { at: 11.4, name: 'spawn', gain: 0.5, rate: 0.7 }, { at: 14.0, name: 'ignite', gain: 0.7 }, { at: 14.3, name: 'halo', gain: 0.5 },
];
/** What the picture shows at a moment: daylight, how far the giant has risen, how much of the sun it has drunk, where the camera is on its way, and the hands. */
export interface Shot { day: number; rise: number; drink: number; /** 0 wide view, 1 close to the giant. */ near: number; /** 0 free camera, 1 the player's eyes. */ eyes: number; hands: number; line: (typeof LINES)[number]['key'] | '' }
export function shotAt(t: number): Shot {
  return { day: 1 - smooth(5.9, 9.4, t), rise: smooth(3.2, 6.8, t), drink: smooth(5.9, 9.4, t), near: smooth(2.8, 8.2, t) * (1 - smooth(9.6, 13, t)), eyes: smooth(12.2, 14.4, t), hands: smooth(13.5, 14.8, t), line: LINES.find((l) => t >= l.from && t < l.to)?.key ?? '' };
}
