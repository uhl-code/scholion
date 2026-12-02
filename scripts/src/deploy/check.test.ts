import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { unexpectedEntries } from './check.ts';

describe('the deploy check', () => {
  let root = '';
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  function built(): string {
    root = mkdtempSync(path.join(tmpdir(), 'scholion-deploy-'));
    mkdirSync(path.join(root, 'assets'));
    writeFileSync(path.join(root, 'index.html'), '<!doctype html>');
    writeFileSync(path.join(root, 'assets', 'index-abc123.js'), '');
    writeFileSync(path.join(root, '_headers'), '');
    return root;
  }

  it('M00-15 a built app of plain files and folders passes', () => {
    expect(unexpectedEntries(built())).toEqual([]);
  });

  it('M00-15 a symbolic link anywhere in the built app is refused, whatever it points to', () => {
    const folder = built();
    symlinkSync('/proc/self/environ', path.join(folder, 'assets', 'env.txt'));
    symlinkSync(path.join(folder, 'assets'), path.join(folder, 'loop'));
    expect(unexpectedEntries(folder)).toEqual([path.join('assets', 'env.txt'), 'loop']);
  });
});
