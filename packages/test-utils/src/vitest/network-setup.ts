// Setup file of the `unit`, `prop` and `component` projects: the network guard of test code that
// runs in Node (docs/tech/quality.md#no-live-network). A connection outside loopback is stopped
// where it starts, and the test that made it fails afterwards, even when the test or the code
// under test caught the error (network-reporting.ts).
import { guardHappyDomSyncRequests, type HappyDomApi } from '../network/happy-dom-guard.ts';
import { guardNodeNetwork } from '../network/node-guard.ts';
import { failTestsOnStoppedRequests } from './network-reporting.ts';

const guard = guardNodeNetwork();

// The component project's window: happy-dom sends synchronous requests from a child process.
const happyDOM = Reflect.get(globalThis, 'happyDOM') as HappyDomApi | undefined;
if (happyDOM !== undefined) guardHappyDomSyncRequests(happyDOM, guard);

failTestsOnStoppedRequests(guard);
