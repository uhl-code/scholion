// The selects and menus of the gallery (docs/ux/components.md#select, #popover-and-menu).
import {
  Button,
  IconButton,
  Menu,
  type MenuGroups,
  MenuList,
  POPOVER_LOOK,
  Select,
  SelectField,
  SelectList,
} from '@scholion/ui';
import { Ellipsis } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';
import { Held } from './held.tsx';
import { Group, HELD, Place, Section, Specimen, useSample } from './parts.tsx';

const STYLES = [
  { value: 'footnotes', label: 'Footnotes' },
  { value: 'author-date', label: 'Author and year' },
  { value: 'numbers', label: 'Numbers' },
] as const;
type Style = (typeof STYLES)[number]['value'];

function useStyles() {
  const sample = useSample();
  const [style, setStyle] = useState<Style>('author-date');
  return {
    label: sample('Citations'),
    options: STYLES.map(({ value, label }) => ({ value, label: sample(label) })),
    value: style,
    onChange: setStyle,
  };
}

/** The surface of a popover, and a name for the list in it. */
function HeldOpen({ children }: { readonly children: (nameId: string) => ReactNode }) {
  const name = useId();
  return (
    <div className={`${POPOVER_LOOK} max-w-full`}>
      <span id={name} hidden>
        Held open
      </span>
      {children(name)}
    </div>
  );
}

/** Its label ends in a colon, because the value follows on the same line. */
function QuietSelect({ isDisabled = false }: { readonly isDisabled?: boolean }) {
  return <Select {...useStyles()} label={useSample()('Citations:')} isDisabled={isDisabled} />;
}

function FormSelect({ isDisabled = false }: { readonly isDisabled?: boolean }) {
  return (
    <Place>
      <SelectField
        {...useStyles()}
        description={useSample()('For the whole project')}
        isDisabled={isDisabled}
      />
    </Place>
  );
}

function Options() {
  const { options, value } = useStyles();
  return (
    <HeldOpen>
      {(name) => <SelectList aria-labelledby={name} options={options} value={value} />}
    </HeldOpen>
  );
}

/** The entries of a held list that show a state: the second option is the chosen one. */
const HELD_ENTRIES = '[role=option]:nth-child(-n + 2)';
/** Neither the disabled one nor the lines between groups. */
const HELD_ACTIONS = '[role=menuitem]:first-child, [role=menuitem]:last-child';

function LongSelects() {
  const [kind, setKind] = useState<'long' | 'short'>('long');
  const label = 'Wissenschaftliche Veröffentlichungsform';
  const choice = {
    options: [
      { value: 'long', label: 'Rechtswissenschaftliche Dissertationsschrift', lang: 'de' },
      { value: 'short', label: 'Aufsatz', lang: 'de' },
    ],
    value: kind,
    onChange: setKind,
  } as const;
  return (
    <>
      <Select {...choice} label={`${label}:`} />
      <SelectField {...choice} label={label} />
    </>
  );
}

export function Selects() {
  return (
    <Section title="Select">
      <Group title="Beside other actions">
        <Specimen state="default">
          <QuietSelect />
        </Specimen>
        {HELD.map(([caption, state]) => (
          <Specimen key={state} state={caption}>
            <Held state={state}>
              <QuietSelect />
            </Held>
          </Specimen>
        ))}
        <Specimen state="disabled">
          <QuietSelect isDisabled />
        </Specimen>
      </Group>
      <Group title="In a form" align="top">
        <Specimen state="default">
          <FormSelect />
        </Specimen>
        {HELD.map(([caption, state]) => (
          <Specimen key={state} state={caption}>
            <Held state={state}>
              <FormSelect />
            </Held>
          </Specimen>
        ))}
        <Specimen state="disabled">
          <FormSelect isDisabled />
        </Specimen>
      </Group>
      <Group title="Held open">
        <Specimen state="default">
          <Held>
            <Options />
          </Held>
        </Specimen>
        {HELD.map(([caption, state]) => (
          <Specimen key={state} state={caption}>
            <Held state={state} on={HELD_ENTRIES}>
              <Options />
            </Held>
          </Specimen>
        ))}
      </Group>
      <Group title="Long texts">
        <Specimen state="in 200 px">
          <div className="flex w-50 max-w-full flex-col gap-4" lang="de">
            <LongSelects />
          </div>
        </Specimen>
      </Group>
    </Section>
  );
}

/** What a menu of the gallery does: it says so. */
function useActions(onAction: (what: string) => void): MenuGroups {
  const sample = useSample();
  const entry = (id: string, label: string, more = {}) => ({
    id,
    label: sample(label),
    onAction: () => {
      onAction(sample(label));
    },
    ...more,
  });
  return [
    [
      entry('duplicate', 'Duplicate', { shortcut: 'Ctrl+D' }),
      // Last in the menu, although it does not stand last here.
      entry('delete', 'Delete', { shortcut: 'Del', isDestructive: true }),
      // The last key is a sign, which must not move to the front from right to left.
      entry('move', 'Move to another section', { shortcut: 'Ctrl+.' }),
    ],
    [entry('history', 'Show the history', { isDisabled: true })],
  ];
}

const ignore = (): void => undefined;

function Actions() {
  const groups = useActions(ignore);
  return <HeldOpen>{(name) => <MenuList aria-labelledby={name} groups={groups} />}</HeldOpen>;
}

/** To try with keyboard, finger and screen reader; the line below says which action was chosen. */
function MenusInUse() {
  const sample = useSample();
  const [last, setLast] = useState<string>();
  const groups = useActions(setLast);
  const label = sample('Block');
  return (
    <>
      <div className="flex items-center gap-2">
        <Menu
          label={label}
          trigger={
            <Button kind="quiet" size="compact">
              {label}
            </Button>
          }
          groups={groups}
        />
        <Menu
          label={sample('More actions')}
          trigger={
            <IconButton label={sample('More actions')}>
              <Ellipsis />
            </IconButton>
          }
          groups={groups}
        />
      </div>
      <p role="status" className="text-ui-small">
        {last ?? sample('Nothing chosen yet')}
      </p>
    </>
  );
}

const LONG_ACTIONS: MenuGroups = [
  [
    {
      id: 'key',
      label: 'Wiederherstellungsschlüssel verwenden',
      shortcut: 'Strg+Umschalt+H',
      onAction: ignore,
    },
    { id: 'sources', label: 'In die Literaturverwaltung übernehmen', onAction: ignore },
  ],
];

export function Menus() {
  return (
    <Section title="Menu">
      <Group title="Held open">
        <Specimen state="default">
          <Held>
            <Actions />
          </Held>
        </Specimen>
        {HELD.map(([caption, state]) => (
          <Specimen key={state} state={caption}>
            <Held state={state} on={HELD_ACTIONS}>
              <Actions />
            </Held>
          </Specimen>
        ))}
      </Group>
      <Group title="In use">
        <Specimen state="a button and an icon button">
          <MenusInUse />
        </Specimen>
      </Group>
      <Group title="Long texts">
        <Specimen state="in 200 px">
          <div className="w-50 max-w-full" lang="de">
            <Held>
              <HeldOpen>
                {(name) => <MenuList aria-labelledby={name} groups={LONG_ACTIONS} />}
              </HeldOpen>
            </Held>
          </div>
        </Specimen>
      </Group>
    </Section>
  );
}
