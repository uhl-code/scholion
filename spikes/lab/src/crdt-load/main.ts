// Entry of the page crdt-load/index.html: Loro, or Yjs with `?crdt=yjs` (mount.ts).
import { mountCrdtLoad } from './mount.ts';

const container = document.getElementById('lab');
if (container === null) throw new Error('crdt-load/index.html has no element #lab');

mountCrdtLoad({ container, search: location.search, build: __LAB_BUILD__ });
