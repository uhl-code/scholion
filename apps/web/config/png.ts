// Draws rectangles with round corners into a PNG: all that the icons of the installed app need
// (icons.ts), so that no image library and no binary file has to live in the repository.
import { crc32, deflateSync } from 'node:zlib';
import type { RoundRect } from '@scholion/ui/app-mark-shape';

/** A filled rectangle, in pixels of the image. */
export interface Shape {
  readonly rect: RoundRect;
  /** `#RRGGBB`, or `none` to cut the rectangle out of what is below it. */
  readonly color: string;
}

const CHANNELS = 4;

function channels(color: string): readonly [number, number, number] | undefined {
  if (color === 'none') return undefined;
  const digits = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(color)?.slice(1);
  if (digits === undefined) throw new Error(`an icon takes colours like #1D2330, not ${color}`);
  const [red = 0, green = 0, blue = 0] = digits.map((pair) => Number.parseInt(pair, 16));
  return [red, green, blue];
}

/** How much of the pixel at (x, y) the rectangle covers, from 0 to 1. */
function coverage({ x, y, width, height, rx }: RoundRect, column: number, row: number): number {
  // Distance of the pixel's middle from the edge, negative inside.
  const right = Math.abs(column + 0.5 - (x + width / 2)) - (width / 2 - rx);
  const below = Math.abs(row + 0.5 - (y + height / 2)) - (height / 2 - rx);
  const distance =
    Math.hypot(Math.max(right, 0), Math.max(below, 0)) + Math.min(Math.max(right, below), 0) - rx;
  return Math.min(Math.max(0.5 - distance, 0), 1);
}

/** The shapes one above the other on a transparent square, as red, green, blue and opacity. */
export function draw(size: number, shapes: readonly Shape[]): Uint8Array {
  const pixels = new Uint8Array(size * size * CHANNELS);
  const painted = shapes.map(({ rect, color }) => ({ rect, color: channels(color) }));
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      let opacity = 0;
      const mixed = [0, 0, 0];
      for (const { rect, color } of painted) {
        const cover = coverage(rect, column, row);
        for (const channel of mixed.keys()) {
          mixed[channel] = (color?.[channel] ?? 0) * cover + (mixed[channel] ?? 0) * (1 - cover);
        }
        opacity = (color === undefined ? 0 : cover) + opacity * (1 - cover);
      }
      // A PNG keeps the colour apart from the opacity.
      const offset = (row * size + column) * CHANNELS;
      for (const [channel, value] of mixed.entries()) {
        pixels[offset + channel] = opacity === 0 ? 0 : Math.round(value / opacity);
      }
      pixels[offset + 3] = Math.round(opacity * 255);
    }
  }
  return pixels;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const content = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(content));
  return Buffer.concat([length, content, checksum]);
}

/** A square image of `draw` as a PNG file (W3C Portable Network Graphics, 8 bits, RGBA). */
export function encodePng(size: number, pixels: Uint8Array): Uint8Array {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8);
  // Each row as its difference from the row above (filter 2), which hardly ever changes here.
  const width = size * CHANNELS;
  const rows = Buffer.alloc(size * (width + 1));
  for (let row = 0; row < size; row += 1) {
    const start = row * (width + 1);
    rows[start] = 2;
    for (let byte = 0; byte < width; byte += 1) {
      const above = row === 0 ? 0 : (pixels[(row - 1) * width + byte] ?? 0);
      rows[start + 1 + byte] = ((pixels[row * width + byte] ?? 0) - above) & 0xff;
    }
  }
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(rows, { level: 9 })),
      chunk('IEND', new Uint8Array()),
    ]),
  );
}
