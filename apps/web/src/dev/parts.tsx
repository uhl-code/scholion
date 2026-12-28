// What the pages of the gallery are made of: a section for each component, a group for each kind, a
// caption for each state.
import { useLingui } from '@lingui/react';
import { availableLocales } from '@scholion/i18n';
import { pseudoText } from '@scholion/i18n/pseudo';
import { type ReactNode, useId } from 'react';
import type { HeldState } from './held.tsx';

/** A text as the chosen pseudo-locale would show it; other languages keep the English one. */
export function useSample(): (text: string) => string {
  const { i18n } = useLingui();
  const locale = availableLocales(true).find((candidate) => candidate === i18n.locale) ?? 'en';
  return (text) => pseudoText(text, locale);
}

export const HELD: readonly (readonly [caption: string, state: HeldState])[] = [
  ['hover', 'hovered'],
  ['focus', 'focus-visible'],
  ['pressed', 'pressed'],
];

export function Section({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  const heading = useId();
  return (
    <section aria-labelledby={heading} className="mt-10">
      <h2 id={heading} className="text-ui-title">
        {title}
      </h2>
      {children}
    </section>
  );
}

interface GroupProps {
  readonly title: string;
  /** Specimens stand on one line; those that differ below their control hang from one instead. */
  readonly align?: 'top' | 'bottom';
  readonly children: ReactNode;
}

export function Group({ title, align = 'bottom', children }: GroupProps) {
  const heading = useId();
  return (
    <div role="group" aria-labelledby={heading} className="mt-6">
      <h3 id={heading} className="text-ui-small font-medium">
        {title}
      </h3>
      <div
        className={`mt-2 flex flex-wrap gap-x-6 gap-y-4 ${align === 'top' ? 'items-start' : 'items-end'}`}
      >
        {children}
      </div>
    </div>
  );
}

export function Specimen({
  state,
  children,
}: {
  readonly state: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex max-w-full flex-col items-start gap-1">
      {children}
      <span className="text-ui-caption text-ink-muted">{state}</span>
    </div>
  );
}

/** A field is as wide as its place. */
export const Place = ({ children }: { readonly children: ReactNode }) => (
  <div className="w-60 max-w-full">{children}</div>
);
