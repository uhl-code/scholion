// What makes the app installable (PLT-01): icons, manifest and the tags in the page.
import { crc32, inflateSync } from 'node:zlib';
import { APP_NAME } from '@scholion/core';
import tokens from '@scholion/ui/tokens.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import { SAFE_SHARE } from './icons.ts';
import { headTags, installableFiles, manifest } from './installable.ts';

const files = installableFiles();

interface Image {
  readonly size: number;
  /** Red, green, blue and opacity of a pixel. */
  readonly at: (x: number, y: number) => readonly number[];
}

/** Reads a PNG file of the kind the icons are: 8 bits, RGBA, each row against the one above. */
function readPng(name: string): Image {
  const file = files.get(name);
  if (!(file instanceof Uint8Array)) throw new Error(`no image ${name}`);
  const data = Buffer.from(file);
  expect(data.subarray(1, 4).toString('latin1')).toBe('PNG');
  const parts = new Map<string, Buffer>();
  for (let offset = 8; offset < data.length;) {
    const length = data.readUInt32BE(offset);
    const content = data.subarray(offset + 4, offset + 8 + length);
    expect(data.readUInt32BE(offset + 8 + length)).toBe(crc32(content));
    parts.set(content.subarray(0, 4).toString('latin1'), content.subarray(4));
    offset += length + 12;
  }
  expect([...parts.keys()]).toEqual(['IHDR', 'IDAT', 'IEND']);
  const header = parts.get('IHDR') ?? Buffer.alloc(13);
  const size = header.readUInt32BE(0);
  expect([...header.subarray(4)]).toEqual([...header.subarray(0, 4), 8, 6, 0, 0, 0]);
  const rows = inflateSync(parts.get('IDAT') ?? Buffer.alloc(0));
  const width = size * 4;
  expect(rows).toHaveLength(size * (width + 1));
  const pixels = new Uint8Array(size * width);
  for (let row = 0; row < size; row += 1) {
    expect(rows[row * (width + 1)]).toBe(2);
    for (let byte = 0; byte < width; byte += 1) {
      const above = row === 0 ? 0 : (pixels[(row - 1) * width + byte] ?? 0);
      pixels[row * width + byte] = (rows[row * (width + 1) + 1 + byte] ?? 0) + above;
    }
  }
  return { size, at: (x, y) => [...pixels.subarray((y * size + x) * 4, (y * size + x) * 4 + 4)] };
}

const color = (hex: string): number[] => [...Buffer.from(hex.slice(1), 'hex'), 255];
const { gesso, vellum, lapis, ink } = tokens.themes.light.color;

describe('the icons', () => {
  it('PLT-01 every icon of the manifest is there, in its size', () => {
    for (const { src, sizes } of manifest.icons) {
      const { size } = readPng(src.slice(1));
      expect(`${String(size)}x${String(size)}`, src).toBe(sizes);
    }
    expect(readPng('icons/apple-touch-icon.png').size).toBe(180);
  });

  it('PLT-01 they show a page of vellum with one lapis mark on a gesso ground', () => {
    const { size, at } = readPng('icons/maskable-512.png');
    expect(at(0, 0)).toEqual(color(gesso));
    expect(at(size / 2, size / 2)).toEqual(color(vellum));
    // The mark stands right of the middle, 6 of the 22 units of the drawing away.
    expect(at(Math.round(size * (0.5 + (6 / 22) * SAFE_SHARE)), size / 2)).toEqual(color(lapis));
  });

  it('PLT-01 a system may cut a maskable icon to a circle of 80 % without touching the page', () => {
    for (const name of ['icons/maskable-192.png', 'icons/maskable-512.png']) {
      const { size, at } = readPng(name);
      let widest = 0;
      for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
          if (at(x, y).join() === color(gesso).join()) continue;
          widest = Math.max(widest, Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / size);
        }
      }
      expect(widest, name).toBeLessThanOrEqual(0.4 + 1 / size);
      expect(widest, name).toBeGreaterThan(0.38);
    }
  });

  it('PLT-01 other systems get round corners, Android’s themed icons only the shape', () => {
    const plain = readPng('icons/icon-512.png');
    expect(plain.at(0, 0)).toEqual([0, 0, 0, 0]);
    expect(plain.at(256, 4)).toEqual(color(gesso));

    const themed = readPng('icons/monochrome-512.png');
    // Ground and page are open, the mark in it is not.
    expect(themed.at(4, 256)[3]).toBe(0);
    expect(themed.at(256, 256)[3]).toBe(0);
    expect(themed.at(Math.round(512 * (0.5 + (6 / 22) * SAFE_SHARE)), 256)[3]).toBe(255);
  });

  it('PLT-01 the favicon has a page of its own, or it would vanish on a tab of the other scheme', () => {
    const favicon = files.get('favicon.svg');
    expect(favicon).toContain(`fill="${vellum}" stroke="${ink}"`);
    expect(favicon).toContain(`fill="${lapis}"`);
  });
});

describe('the manifest and the page', () => {
  it('PLT-01 the manifest names the app as APP_NAME and nothing else in words', () => {
    expect(JSON.parse(String(files.get('manifest.webmanifest')))).toEqual(manifest);
    expect([manifest.name, manifest.short_name]).toEqual([APP_NAME, APP_NAME]);
    // A description would be in one language for everyone (I18N-01).
    expect(manifest).not.toHaveProperty('description');
  });

  it('PLT-01 the page names each file under the name it has', () => {
    const hrefs = headTags.map(({ attrs }) => attrs?.['href']).filter((href) => href !== undefined);
    expect(hrefs).toHaveLength(3);
    for (const href of hrefs) expect([...files.keys()].map((name) => `/${name}`)).toContain(href);
  });
});
