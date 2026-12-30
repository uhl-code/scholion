import { describe, expect, it } from 'vitest';
import { isVaultFolder, isVaultPath } from './paths.ts';

describe('STO-02 the paths of a vault', () => {
  it.each([
    'scholion.json',
    '.scholion/snapshots/dev-0sample0-20261224T120000.000Z.loro',
    'sections/01-strafbarkeit-des-t.md',
    'sources/files/BGH, Urt. v. 1.1.2020 – 1 StR 1⁄20 (Volltext).pdf',
    'media/Übung/図 1.png',
    'a…b',
    '..a',
    'console/comb/null.md',
    'a~1b/entwurf~2 (alt).docx',
    'Scholion/Scholion.md',
    `${'ü'.repeat(127)}a`,
    `${`${'ü'.repeat(127)}/`.repeat(4)}1234`,
    `${'a/'.repeat(31)}a`,
  ])('are taken: %s', (path) => {
    expect(isVaultPath(path)).toBe(true);
    expect(isVaultFolder(path)).toBe(true);
  });

  it.each([
    ['nothing', ''],
    ['an absolute path', '/etc/passwd'],
    ['a way out', '../other/scholion.json'],
    ['a way out further on', 'sections/../../other'],
    ['a way out that Windows would see', 'sections/.. /.. /other'],
    ['a way out in Windows syntax', 'sections\\..\\other'],
    ['a drive', 'C:/other'],
    ['a stream of another file', 'scholion.json:hidden'],
    ['an empty part', 'sections//a.md'],
    ['a part that means the folder itself', 'sections/./a.md'],
    ['a name that Windows cuts short', 'sections/a.md.'],
    ['a device', 'sections/NUL'],
    ['a device with an ending', 'com1.md'],
    ['a question', 'sections/warum?.md'],
    ['a pattern', 'sections/*.md'],
    ['a quotation', 'sources/files/"BGH".pdf'],
    ['a redirection', 'a>b'],
    ['a pipe', 'a|b'],
    ['a console', 'CONOUT$'],
    ['a port with a raised number', 'lpt¹.txt'],
    ['a port without a number of its own', 'COM0'],
    ['the short name of another file', 'SCHOLI~1/keys/0-1.json'],
    ['a short name with an ending', 'scholi~1.jso'],
    ['the second part of a file on macOS', 'scholion.json/..namedfork/rsrc'],
    ['the machine data in capitals', '.SCHOLION/keys/0-1.json'],
    ['the machine data with another s', 'prj-0000test/.\u017fcholion/keys/0-1.json'],
    ['the machine data with a character that shows nothing', '.scho\u200clion/keys/0-1.json'],
    ['the manifest in capitals', 'Scholion.json'],
    ['a control character', 'a\u0000b'],
    ['half a character', 'a\ud800'],
    ['a name that is too long', 'ü'.repeat(128)],
    ['a path that is too long', `${`${'ü'.repeat(127)}/`.repeat(4)}12345`],
    ['too many folders', `${'a/'.repeat(32)}a`],
    ['a file that is still being written', 'sections/.scholion-0.tmp'],
  ])('are not %s', (_, path) => {
    expect(isVaultPath(path)).toBe(false);
  });

  it('name the root only as a folder', () => {
    expect(isVaultFolder('')).toBe(true);
    expect(isVaultFolder('..')).toBe(false);
  });
});
