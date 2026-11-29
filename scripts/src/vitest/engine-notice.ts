// Global setup of the `browser` project: says which engine this machine leaves out, once per run.
import { enginesHere } from '@scholion/test-utils/engines';

export default function engineNotice(): void {
  const { notice } = enginesHere();
  if (notice !== undefined) console.warn(`\n${notice}\n`);
}
