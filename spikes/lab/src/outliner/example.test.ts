// The outliner page's example must fit the sketch schema, or the page would open empty (M00-11).
import { BLOCK_TYPES, places, sketchSchema } from '@scholion/spike-editor';
import { describe, expect, it } from 'vitest';
import pageHtml from '../../outliner/index.html?raw';
import { EXAMPLE } from './example.ts';

describe('the outliner page', () => {
  it('M00-11 its example is a valid sketch with types, three levels and a collapsed block', () => {
    const doc = sketchSchema().nodeFromJSON(EXAMPLE);
    expect(() => {
      doc.check();
    }).not.toThrow();
    const blocks = places(doc);
    const types = new Set(blocks.map(({ node }) => node.attrs['type'] as unknown));
    expect([...types].every((type) => (BLOCK_TYPES as readonly unknown[]).includes(type))).toBe(
      true,
    );
    expect(types.size).toBeGreaterThanOrEqual(5);
    expect(Math.max(...blocks.map(({ place }) => place.level))).toBe(3);
    expect(blocks.filter(({ node }) => node.attrs['collapsed'] === true)).toHaveLength(1);
  });

  it('M00-11 the page loads its own entry and links back to the lab', () => {
    expect(pageHtml).toContain('src="/src/outliner/main.ts"');
    expect(pageHtml).toContain('<a href="/">Spike lab</a>');
  });
});
