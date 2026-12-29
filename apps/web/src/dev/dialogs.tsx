// The dialogs of the gallery (docs/ux/components.md#dialog-and-sheet), on a phone sheets. They have
// no states to hold: the visual tests open them.
import { Button, Dialog, SelectField, showToast, TextField } from '@scholion/ui';
import { useState } from 'react';
import { Group, Section, Specimen, useSample } from './parts.tsx';

function Question() {
  const sample = useSample();
  return (
    <Dialog
      title={sample('Delete “Perpetual Peace” for good?')}
      trigger={<Button kind="danger">{sample('Delete the project')}</Button>}
      dismiss={sample('Cancel')}
      action={{
        label: sample('Delete for good'),
        kind: 'irreversible',
        onPress: (close) => {
          showToast({ message: sample('Project deleted for good') });
          close();
        },
      }}
    >
      {sample('The project and its 14 sources are gone then. Nothing brings them back.')}
    </Dialog>
  );
}

const FORMATS = [
  { value: 'word', label: 'Word', done: 'Exported as Word' },
  { value: 'latex', label: 'LaTeX', done: 'Exported as LaTeX' },
  { value: 'markdown', label: 'Markdown', done: 'Exported as Markdown' },
] as const;
type Format = (typeof FORMATS)[number]['value'];

function Form() {
  const sample = useSample();
  const [format, setFormat] = useState<Format>('word');
  const [name, setName] = useState('');
  return (
    <Dialog
      title={sample('Export')}
      size="medium"
      trigger={<Button>{sample('Export')}</Button>}
      onOpen={() => {
        setFormat('word');
        setName('');
      }}
      keepsInput={format !== 'word' || name !== ''}
      dismiss={sample('Cancel')}
      action={{
        label: sample('Export'),
        onPress: (close) => {
          const chosen = FORMATS.find(({ value }) => value === format) ?? FORMATS[0];
          showToast({ message: sample(chosen.done) });
          close();
        },
      }}
    >
      <div className="flex flex-col gap-4">
        <SelectField
          label={sample('Format')}
          options={FORMATS}
          value={format}
          onChange={setFormat}
        />
        <TextField label={sample('File name')} value={name} onChange={setName} />
      </div>
    </Dialog>
  );
}

const NOTES = Array.from({ length: 24 }, (_, index) => index + 1);

function LongText() {
  const sample = useSample();
  return (
    <Dialog
      title={sample('What the review changes')}
      size="large"
      trigger={<Button>{sample('Show the review')}</Button>}
      dismiss={sample('Close')}
    >
      <ol className="flex flex-col gap-3">
        {NOTES.map((note) => (
          <li key={note}>
            {note}.{' '}
            {sample('The second sentence takes up the question and answers it more briefly.')}
          </li>
        ))}
      </ol>
    </Dialog>
  );
}

export function Dialogs() {
  return (
    <Section title="Dialog">
      <Group title="In use">
        <Specimen state="a question that nothing can undo, a form, a long text">
          <div className="flex flex-wrap gap-3">
            <Question />
            <Form />
            <LongText />
          </div>
        </Specimen>
      </Group>
    </Section>
  );
}
