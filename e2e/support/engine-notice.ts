// Global setup: says which engine this machine leaves out, once per run (same rule and wording as
// the browser tests of Vitest, docs/tech/quality.md#browser-engines).
import { enginesHere } from '@scholion/test-utils/engines';

export default function engineNotice(): void {
  const { notice } = enginesHere();
  if (notice !== undefined) console.warn(`\n${notice}\n`);
}
