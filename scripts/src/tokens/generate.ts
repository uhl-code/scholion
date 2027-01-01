// The stylesheets of the design tokens, in the repository's format.
import path from 'node:path';
import { format, resolveConfig } from 'prettier';
import { themeCss, tokensCss } from './css.ts';
import { fontsCss, fontStandInsCss } from './fonts.ts';
import { type Tokens, UI } from './tokens.ts';

/** Path and content of every generated file. */
export async function generateStylesheets(tokens: Tokens): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  for (const [name, css] of [
    ['src/tokens.css', tokensCss(tokens)],
    ['src/theme.css', themeCss(tokens)],
    ['src/fonts.css', fontsCss(tokens)],
    ['src/font-stand-ins.css', fontStandInsCss(tokens)],
  ] as const) {
    const file = path.join(UI, name);
    files.set(file, await format(css, { ...(await resolveConfig(file)), filepath: file }));
  }
  return files;
}
