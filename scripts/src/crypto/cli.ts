// `pnpm crypto:reference`: whether the reference decryptor in Python, written from
// docs/tech/encryption.md alone, computes the fixed vectors and opens a project that
// packages/crypto has just encrypted (M00-09d, ADR-0012).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { sampleProject, type SampleProject } from '@scholion/crypto/testing';
import { REPO_ROOT } from '../workspace.ts';
import { differences, writeFiles } from './folder.ts';
import { mustRun, referencePython, run } from './python.ts';

const python = referencePython();
console.log(mustRun(python, ['-m', 'unittest', '--quiet', 'test_reference']).trim());
const vectors = path.join(REPO_ROOT, 'fixtures/crypto');
console.log(mustRun(python, ['check_vectors.py', vectors]).trim());

const folder = mkdtempSync(path.join(tmpdir(), 'scholion-reference-'));
try {
  const sample = await sampleProject();
  opensWith(sample, 'passphrase', sample.typedPassphrase);
  opensWith(sample, 'recovery key', sample.recoveryKey.toLowerCase(), '--recovery-key');
  noticesAChange(sample);
} finally {
  rmSync(folder, { recursive: true });
}
console.log('The reference decryptor opens a fresh project with passphrase and recovery key.');

function opensWith(
  { files, contents }: SampleProject,
  secret: string,
  text: string,
  ...options: string[]
): void {
  const [project, target] = [path.join(folder, secret), path.join(folder, `${secret} opened`)];
  writeFiles(project, files);
  const { status, output } = decrypt(project, target, text, options);
  const problems = status === 0 ? differences(target, contents) : [output];
  if (problems.length > 0) throw new Error(`With the ${secret}:\n${problems.join('\n')}`);
}

/** Otherwise a decryptor that always reports success would pass. */
function noticesAChange({ files, contents, recoveryKey }: SampleProject): void {
  const name = 'changes/chg-0sample0.json';
  const changed = Uint8Array.from(files.get(`.scholion/${name}`) ?? []);
  changed[90] = (changed[90] ?? 0) ^ 1;
  const [project, target] = [path.join(folder, 'changed'), path.join(folder, 'changed opened')];
  writeFiles(project, new Map([...files, [`.scholion/${name}`, changed]]));
  const { status, output } = decrypt(project, target, recoveryKey, ['--recovery-key']);
  const others = new Map([...contents].filter(([other]) => other !== name));
  const problems = differences(target, others);
  if (status === 0 || problems.length > 0) {
    throw new Error(`With a changed file:\n${[output, ...problems].join('\n')}`);
  }
}

function decrypt(
  project: string,
  target: string,
  secret: string,
  options: readonly string[],
): ReturnType<typeof run> {
  return run(python, ['scholion_reference.py', project, target, ...options], `${secret}\n`);
}
