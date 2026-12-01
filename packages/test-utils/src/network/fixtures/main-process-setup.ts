// Global setup that only the fixture runs of the guards' self-test load (scripts/src/vitest/config.ts,
// SCHOLION_VITEST_FIXTURES=1): a request from Vitest's main process, which no test can be failed
// for, so the run must fail when Vitest closes (network/after-run.ts).
import { get } from 'node:http';
import { REMOTE } from './remote.ts';

export default function requestFromMainProcess(): void {
  get(`http://${REMOTE}:8006/main-process`).on('error', () => undefined);
}
