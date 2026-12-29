// The gallery of the components at /dev/gallery (docs/ux/components.md#gallery-and-visual-regression):
// the components in every state, for whoever checks the design and for the visual tests. Its own
// words are for developers and in English; the samples follow the pseudo-locales. A build for the
// public does not contain it (vite.config.ts, test aids).
import {
  AppMark,
  Button,
  type ButtonKind,
  ButtonLink,
  EmptyState,
  IconButton,
  TOOLTIP_LOOK,
} from '@scholion/ui';
import { Bold, PanelRight, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { usePageTitle } from '../shell/page-title.ts';
import { Dialogs } from './dialogs.tsx';
import { Held } from './held.tsx';
import { SegmentedControls, TextFields } from './inputs.tsx';
import { Appearance } from './appearance.tsx';
import { Menus, Selects } from './lists.tsx';
import { Group, HELD, Section, Specimen, useSample } from './parts.tsx';
import { Toasts } from './toasts.tsx';

const KINDS: readonly (readonly [title: string, kind: ButtonKind, label: string])[] = [
  ['Primary', 'primary', 'Export'],
  ['Secondary', 'secondary', 'Compare'],
  ['Quiet', 'quiet', 'Import'],
  ['Danger', 'danger', 'Delete'],
  ['Irreversible', 'irreversible', 'Delete for good'],
];

/** To try with a screen reader, which hears of the waiting only while the button has the focus. */
function Lookup() {
  const sample = useSample();
  const [isWaiting, setIsWaiting] = useState(false);
  useEffect(() => {
    if (!isWaiting) return;
    const timer = setTimeout(() => {
      setIsWaiting(false);
    }, 2000);
    return () => {
      clearTimeout(timer);
    };
  }, [isWaiting]);
  return (
    <Button
      icon={<Search />}
      loading={isWaiting ? sample('Looking up the DOI') : undefined}
      onPress={() => {
        setIsWaiting(true);
      }}
    >
      {sample('Look up')}
    </Button>
  );
}

function Buttons() {
  const sample = useSample();
  return (
    <Section title="Button">
      {KINDS.map(([title, kind, text]) => {
        const label = sample(text);
        return (
          <Group key={kind} title={title}>
            <Specimen state="default">
              <Button kind={kind}>{label}</Button>
            </Specimen>
            {HELD.map(([caption, state]) => (
              <Specimen key={state} state={caption}>
                <Held state={state}>
                  <Button kind={kind}>{label}</Button>
                </Held>
              </Specimen>
            ))}
            <Specimen state="disabled">
              <Button kind={kind} isDisabled>
                {label}
              </Button>
            </Specimen>
            <Specimen state="with an icon">
              <Button kind={kind} icon={<Search />}>
                {label}
              </Button>
            </Specimen>
            <Specimen state="loading">
              <Button kind={kind} icon={<Search />} loading={sample('Waiting for the network')}>
                {label}
              </Button>
            </Specimen>
            <Specimen state="compact">
              <Button kind={kind} size="compact">
                {label}
              </Button>
            </Specimen>
          </Group>
        );
      })}
      <Group title="In use">
        <Specimen state="waits two seconds after a press">
          <Lookup />
        </Specimen>
      </Group>
      <Group title="Short label">
        <Specimen state="default">
          <Button>{sample('OK')}</Button>
        </Specimen>
        <Specimen state="compact">
          <Button size="compact">{sample('OK')}</Button>
        </Specimen>
      </Group>
      <Group title="Long label">
        <Specimen state="with an icon">
          <div className="w-50 max-w-full">
            <Button icon={<Search />}>
              {sample('Look for further publications with the same title')}
            </Button>
          </div>
        </Specimen>
        <Specimen state="without">
          <div className="w-50 max-w-full">
            <Button>{sample('Look for further publications with the same title')}</Button>
          </div>
        </Specimen>
        <Specimen state="a German word">
          <div className="w-50 max-w-full" lang="de">
            <Button>Wiederherstellungsschlüssel verwenden</Button>
          </div>
        </Specimen>
      </Group>
    </Section>
  );
}

function ButtonLinks() {
  const label = useSample()('Go to the start page');
  return (
    <Section title="ButtonLink">
      <Group title="Primary">
        <Specimen state="default">
          <ButtonLink href="/">{label}</ButtonLink>
        </Specimen>
        {HELD.map(([caption, state]) => (
          <Specimen key={state} state={caption}>
            <Held state={state}>
              <ButtonLink href="/">{label}</ButtonLink>
            </Held>
          </Specimen>
        ))}
      </Group>
    </Section>
  );
}

function IconButtons() {
  const sample = useSample();
  const [bold, setBold] = useState(false);
  const [inspector, setInspector] = useState(true);
  return (
    <Section title="IconButton">
      <Group title="Action">
        <Specimen state="default">
          <IconButton label={sample('Close')}>
            <X />
          </IconButton>
        </Specimen>
        {HELD.map(([caption, state]) => (
          <Specimen key={state} state={caption}>
            <Held state={state}>
              <IconButton label={sample('Close')}>
                <X />
              </IconButton>
            </Held>
          </Specimen>
        ))}
        <Specimen state="disabled">
          <IconButton label={sample('Close')} isDisabled>
            <X />
          </IconButton>
        </Specimen>
      </Group>
      <Group title="On and off">
        <Specimen state="off">
          <IconButton
            label={sample('Bold')}
            isSelected={bold}
            onPress={() => {
              setBold(!bold);
            }}
          >
            <Bold />
          </IconButton>
        </Specimen>
        <Specimen state="on">
          <IconButton
            label={sample('Inspector')}
            isDirectional
            isSelected={inspector}
            onPress={() => {
              setInspector(!inspector);
            }}
          >
            <PanelRight />
          </IconButton>
        </Specimen>
        {HELD.map(([caption, state]) => (
          <Specimen key={state} state={`on, ${caption}`}>
            <Held state={state}>
              <IconButton label={sample('Inspector')} isDirectional isSelected>
                <PanelRight />
              </IconButton>
            </Held>
          </Specimen>
        ))}
        <Specimen state="on, disabled">
          <IconButton label={sample('Inspector')} isDirectional isSelected isDisabled>
            <PanelRight />
          </IconButton>
        </Specimen>
      </Group>
    </Section>
  );
}

function Tooltips() {
  const sample = useSample();
  return (
    <Section title="Tooltip">
      <Group title="Held open">
        <Specimen state="short">
          <div className={TOOLTIP_LOOK}>{sample('Close')}</div>
        </Specimen>
        <Specimen state="long">
          <div className={TOOLTIP_LOOK}>
            {sample('Show the outline beside the text, and hide it again')}
          </div>
        </Specimen>
      </Group>
    </Section>
  );
}

/** The height of a view, which it divides around the text. */
function EmptyStates() {
  const sample = useSample();
  return (
    <Section title="EmptyState">
      <Group title="In a view">
        <Specimen state="with its one way on">
          <div className="flex min-h-100 w-80 max-w-full flex-col border border-line">
            <EmptyState
              title={sample('No sources yet')}
              heading="h4"
              action={<Button kind="primary">{sample('Add a source')}</Button>}
            >
              {sample('What you cite stands here, with the places where you cite it.')}
            </EmptyState>
          </div>
        </Specimen>
      </Group>
    </Section>
  );
}

const AppMarks = () => (
  <Section title="AppMark">
    <Group title="In the bar">
      <Specimen state="on gesso">
        <div className="bg-gesso p-4">
          <AppMark />
        </div>
      </Specimen>
    </Group>
  </Section>
);

export function Gallery() {
  usePageTitle('Gallery');
  return (
    <div lang="en" className="px-[16px] pt-6 pb-16 tablet:px-[32px]">
      <h1 className="text-ui-heading">Gallery</h1>
      <p className="mt-2 max-w-[560px] text-ink-muted">
        The components in every state. “Test: right to left” and “Test: longer text” in the list of
        languages change direction and length.
      </p>
      <Appearance />
      <Buttons />
      <ButtonLinks />
      <IconButtons />
      <Tooltips />
      <TextFields />
      <SegmentedControls />
      <Selects />
      <Menus />
      <Dialogs />
      <Toasts />
      <EmptyStates />
      <AppMarks />
    </div>
  );
}
