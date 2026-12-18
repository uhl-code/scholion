// Entry of the page outliner/index.html: the sketch outliner of M00-11 on an example outline, for
// trying it by keyboard and touch (M00-11c) and with screen readers on the devices (M00-11d).
import '@scholion/spike-editor/outliner.css';
import { startLoro } from '@scholion/spike-crdt';
import { createSketchEditor } from '@scholion/spike-editor';
import { LoroDoc } from 'loro-crdt/web';
import { EXAMPLE } from './example.ts';

const container = document.getElementById('lab');
if (container === null) throw new Error('outliner/index.html has no element #lab');

await startLoro(() => performance.now());
const doc = new LoroDoc();
const sketch = createSketchEditor({
  element: container,
  doc,
  containerId: doc.getMap('sketch:sec-0000000a').id,
  random: (bytes) => crypto.getRandomValues(bytes),
  lang: 'en',
});
await sketch.ready;
sketch.editor.commands.setContent(EXAMPLE);
