// loro-prosemirror imports the bare `loro-crdt`, whose browser entry blocks the main thread while
// it loads (spikes/crdt/src/loro.ts); the lab and the browser tests resolve it to `loro-crdt/web`,
// so that the binding and the document share one Loro, started once with startLoro.
import type { LoroDoc } from 'loro-crdt/web';
import type { LoroSyncPlugin } from 'loro-prosemirror';

type BindingDoc = Parameters<typeof LoroSyncPlugin>[0]['doc'];

/**
 * loro-prosemirror types its document as one with the root maps `doc` and `data`, which it uses
 * only without a container ID; with one, as here, any document is bound.
 */
export const bindingDoc = (doc: LoroDoc): BindingDoc => doc as BindingDoc;
