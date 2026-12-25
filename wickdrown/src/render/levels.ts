/** The five steps of the graphics control, cheapest first. */
export const LEVELS = ['lowest', 'low', 'medium', 'high', 'ultra'] as const;
export type Preset = (typeof LEVELS)[number];
