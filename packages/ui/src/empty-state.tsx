import type { ReactNode } from 'react';

interface EmptyStateProps {
  /** What is the case, in one sentence: the heading of the view. */
  readonly title: ReactNode;
  /** Why, in one sentence. */
  readonly children: ReactNode;
  /** The one way on: a button or a link. */
  readonly action: ReactNode;
}

/**
 * A view without content (docs/ux/components.md#empty-state): a sentence, its explanation and one
 * action, with two parts of the free height above them and three below. Fills its flex column.
 */
export function EmptyState({ title, children, action }: EmptyStateProps) {
  return (
    // The margins do not grow with the text, which needs the room on a small phone.
    <div className="flex flex-1 flex-col items-center px-[16px] py-10 text-center wrap-break-word before:grow-2 after:grow-3 tablet:px-[32px]">
      <div className="max-w-[440px]">
        <h1 className="text-ui-title text-balance">{title}</h1>
        <p className="mt-2 text-ui-body text-balance text-ink-muted">{children}</p>
        <div className="mt-6">{action}</div>
      </div>
    </div>
  );
}
