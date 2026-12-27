// The fields and choices of the gallery (docs/ux/components.md#inputs).
import { Button, SegmentedControl, TextField } from '@scholion/ui';
import { BookOpen, FileText, ListTree } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Held } from './held.tsx';
import { Group, Section, Specimen, useSample } from './parts.tsx';

/** A field is as wide as its place. */
const Place = ({ children }: { readonly children: ReactNode }) => (
  <div className="w-60 max-w-full">{children}</div>
);

/** The identifier, wherever it stands in what was pasted. */
const DOI = /10\.\d{4,}\//;

/**
 * To try with a screen reader, which reads the error out when the field loses the focus, and with a
 * finger: the button moves when the error appears, and has to work all the same.
 */
function Doi() {
  const sample = useSample();
  const [text, setText] = useState('');
  const [isWrong, setIsWrong] = useState(false);
  return (
    <>
      <TextField
        label={sample('DOI')}
        description={sample('Begins with 10.')}
        error={isWrong ? sample('This isn’t a DOI. Copy it from the article’s page.') : undefined}
        isCode
        value={text}
        onChange={(value) => {
          setText(value);
          if (value === '' || DOI.test(value)) setIsWrong(false);
        }}
        onBlur={() => {
          setIsWrong(text !== '' && !DOI.test(text));
        }}
      />
      <div className="mt-2">
        <Button
          kind="quiet"
          onPress={() => {
            setText('');
            setIsWrong(false);
          }}
        >
          {sample('Clear')}
        </Button>
      </div>
    </>
  );
}

export function TextFields() {
  const sample = useSample();
  const label = sample('Title');
  const value = sample('Perpetual Peace');
  const description = sample('As on the title page');
  const error = sample('Enter a title.');
  return (
    <Section title="TextField">
      <Group title="States" align="top">
        <Specimen state="default">
          <Place>
            <TextField label={label} />
          </Place>
        </Specimen>
        <Specimen state="focus">
          <Place>
            <Held state="focus-visible">
              <TextField label={label} />
            </Held>
          </Place>
        </Specimen>
        <Specimen state="filled">
          <Place>
            <TextField label={label} description={description} defaultValue={value} />
          </Place>
        </Specimen>
        <Specimen state="with an example">
          <Place>
            <TextField label={label} description={description} placeholder={value} />
          </Place>
        </Specimen>
        <Specimen state="error">
          <Place>
            <TextField label={label} description={description} error={error} />
          </Place>
        </Specimen>
        <Specimen state="error, focus">
          <Place>
            <Held state="focus-visible">
              <TextField label={label} description={description} error={error} />
            </Held>
          </Place>
        </Specimen>
        <Specimen state="disabled">
          <Place>
            <TextField label={label} description={description} defaultValue={value} isDisabled />
          </Place>
        </Specimen>
      </Group>
      <Group title="In use">
        <Specimen state="checked when it loses the focus">
          <Place>
            <Doi />
          </Place>
        </Specimen>
      </Group>
      <Group title="Long texts">
        <Specimen state="in 200 px">
          <div className="w-50 max-w-full" lang="de">
            <TextField
              label="Wiederherstellungsschlüssel für dieses Projekt"
              description="Du hast ihn beim Einrichten des Schutzes gespeichert oder ausgedruckt."
              error="Der Wiederherstellungsschlüssel passt nicht zu diesem Projekt. Prüfe, ob alle Gruppen da sind."
              defaultValue="ABCD-EFGH-JKMN-PQRS-TVWX-YZ01"
              isCode
            />
          </div>
        </Specimen>
      </Group>
    </Section>
  );
}

const VIEWS = [
  { value: 'sketch', label: 'Sketch', icon: <ListTree /> },
  { value: 'text', label: 'Text', icon: <FileText /> },
  { value: 'sources', label: 'Sources', icon: <BookOpen /> },
] as const;
type View = (typeof VIEWS)[number]['value'];

interface ViewsProps {
  readonly hasIcons?: boolean;
  readonly isDisabled?: boolean;
}

function Views({ hasIcons = true, isDisabled = false }: ViewsProps) {
  const sample = useSample();
  const [view, setView] = useState<View>('sketch');
  return (
    <SegmentedControl
      aria-label={sample('View')}
      segments={VIEWS.map(({ icon, ...segment }) => ({
        ...segment,
        label: sample(segment.label),
        ...(hasIcons ? { icon } : {}),
      }))}
      value={view}
      onChange={setView}
      isDisabled={isDisabled}
    />
  );
}

/** Hover and press belong to a segment that is not chosen, the focus to the one that is. */
const HELD_SEGMENTS = [
  ['hover', 'hovered', ':nth-child(2) > label'],
  ['focus', 'focus-visible', ':first-child > label'],
  ['pressed', 'pressed', ':nth-child(2) > label'],
] as const;

function LongViews() {
  const [chosen, setChosen] = useState<'one' | 'two'>('two');
  return (
    <SegmentedControl
      aria-label="Ansicht"
      segments={[
        { value: 'one', label: 'Literaturverwaltung', icon: <BookOpen /> },
        { value: 'two', label: 'Wiederherstellungsschlüssel verwenden', icon: <FileText /> },
      ]}
      value={chosen}
      onChange={setChosen}
    />
  );
}

export function SegmentedControls() {
  return (
    <Section title="SegmentedControl">
      <Group title="With icons">
        <Specimen state="default">
          <Views />
        </Specimen>
        {HELD_SEGMENTS.map(([caption, state, on]) => (
          <Specimen key={state} state={caption}>
            <Held state={state} on={on}>
              <Views />
            </Held>
          </Specimen>
        ))}
        <Specimen state="disabled">
          <Views isDisabled />
        </Specimen>
      </Group>
      <Group title="Text only">
        <Specimen state="default">
          <Views hasIcons={false} />
        </Specimen>
      </Group>
      <Group title="Long labels">
        <Specimen state="in 200 px">
          <div className="w-50 max-w-full" lang="de">
            <LongViews />
          </div>
        </Specimen>
      </Group>
    </Section>
  );
}
