import { Fragment, type ReactElement } from 'react';
import { Menu as AriaMenu, MenuItem, MenuTrigger } from 'react-aria-components/Menu';
import { Separator } from 'react-aria-components/Separator';
import { classes } from './classes.ts';
import { type Align, ENTRY, ListPopover } from './list-popover.tsx';
import { useOpen } from './open.tsx';

export interface MenuEntry {
  readonly id: string;
  /** What it does: a verb. Typing its first letters finds it. */
  readonly label: string;
  /** The keys that do the same without the menu, as the platform writes them: “Ctrl+D”. */
  readonly shortcut?: string;
  /** Takes something away: in `rubric`, after everything else. */
  readonly isDestructive?: boolean;
  readonly isDisabled?: boolean;
  readonly onAction: () => void;
}

/** Entries that belong together; a line stands between two groups. */
export type MenuGroups = readonly (readonly MenuEntry[])[];

/** What takes something away comes last, in a group of its own, wherever the caller has it. */
function inOrder(groups: MenuGroups): MenuGroups {
  const isLast = (entry: MenuEntry) => entry.isDestructive === true;
  return [
    ...groups.map((group) => group.filter((entry) => !isLast(entry))),
    groups.flat().filter(isLast),
  ].filter((group) => group.length > 0);
}

interface MenuListProps {
  readonly 'aria-labelledby': string;
  readonly groups: MenuGroups;
}

/** The entries without their popover: only for `Menu` and for the gallery, which holds them open. */
export function MenuList({ groups, ...name }: MenuListProps) {
  return (
    <AriaMenu {...name} className="outline-none">
      {inOrder(groups).map((group, index) => (
        <Fragment key={group[0]?.id}>
          {index > 0 && <Separator className="my-1 border-t border-line" />}
          {group.map(
            ({ id, label, shortcut, isDestructive = false, isDisabled = false, onAction }) => (
              <MenuItem
                key={id}
                id={id}
                textValue={label}
                isDisabled={isDisabled}
                onAction={onAction}
                className={classes(
                  ENTRY,
                  // With large text on a phone the keys take a line of their own, still at the end.
                  'flex-wrap',
                  isDestructive ? 'not-data-disabled:text-rubric' : undefined,
                )}
              >
                <span className="max-w-full wrap-break-word">{label}</span>
                {/* Part of the entry's name, as in the menus of the systems: “Delete Del”. React Aria's
                    own element would describe the entry with it and leave a name that is not all of
                    what the entry shows. A device with touch alone has no use for it. */}
                {shortcut !== undefined && (
                  <>
                    {' '}
                    <kbd className="ms-auto hidden font-ui text-ui-small text-ink-muted any-pointer-fine:inline in-data-disabled:text-ink-faint">
                      <bdi dir="ltr">{shortcut}</bdi>
                    </kbd>
                  </>
                )}
              </MenuItem>
            ),
          )}
        </Fragment>
      ))}
    </AriaMenu>
  );
}

interface MenuProps {
  /** What its actions are for, for screen readers (“This section”). */
  readonly label: string;
  /** The button that opens it: a `Button` or an `IconButton`. */
  readonly trigger: ReactElement;
  readonly groups: MenuGroups;
  readonly align?: Align;
}

/** A button and the actions behind it (docs/ux/components.md#popover-and-menu). */
export function Menu({ label, trigger, groups, align = 'start' }: MenuProps) {
  const [isOpen, setIsOpen] = useOpen();
  return (
    <MenuTrigger isOpen={isOpen} onOpenChange={setIsOpen}>
      {trigger}
      <ListPopover name={label} align={align}>
        {(nameId) => <MenuList aria-labelledby={nameId} groups={groups} />}
      </ListPopover>
    </MenuTrigger>
  );
}
