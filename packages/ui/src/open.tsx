import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';

/** Calls `close` before another view appears; the result stops that. */
type OnLeave = (close: () => void) => () => void;

const LeaveContext = createContext<OnLeave>(() => () => undefined);

interface LeaveProviderProps {
  /** The app says when a view goes: this package knows no router. It keeps its identity. */
  readonly onLeave: OnLeave;
  readonly children: ReactNode;
}

/**
 * Around the app, so that no list, menu or dialog outlives the view it was opened in. While one is open
 * the page behind it is inert and only the browser's own back and forward change the view, whose
 * heading could not take the focus from there (docs/ux/accessibility.md#keyboard).
 */
export function LeaveProvider({ onLeave, children }: LeaveProviderProps) {
  return <LeaveContext value={onLeave}>{children}</LeaveContext>;
}

/** Whether something over the page is open. It closes when the view goes. */
export function useOpen(): readonly [isOpen: boolean, setIsOpen: (isOpen: boolean) => void] {
  const [isOpen, setIsOpen] = useState(false);
  const onLeave = useContext(LeaveContext);
  useEffect(() => {
    if (!isOpen) return;
    return onLeave(() => {
      setIsOpen(false);
    });
  }, [isOpen, onLeave]);
  return [isOpen, setIsOpen];
}
