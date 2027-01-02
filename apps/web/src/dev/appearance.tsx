// Theme and text size of the gallery, to look at both on a device. For this visit only: the setting of
// the app, which remembers them, comes with M01-18a.
import { SegmentedControl } from '@scholion/ui';
import { useEffect, useId, useState } from 'react';

const THEMES = [
  { value: 'system', label: 'Automatic' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'reading-room', label: 'Reading room' },
  { value: 'high-contrast', label: 'High contrast' },
] as const;

const TEXT_SIZES = [
  { value: '100%', label: '100 %' },
  { value: '150%', label: '150 %' },
  { value: '200%', label: '200 %' },
] as const;

export function Appearance() {
  const [theme, setTheme] = useState<(typeof THEMES)[number]['value']>('system');
  const [textSize, setTextSize] = useState<(typeof TEXT_SIZES)[number]['value']>('100%');
  const themeLabel = useId();
  const textSizeLabel = useId();

  useEffect(() => {
    if (theme === 'system') return;
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    return () => {
      root.removeAttribute('data-theme');
    };
  }, [theme]);
  useEffect(() => {
    if (textSize === '100%') return;
    const { style } = document.documentElement;
    style.fontSize = textSize;
    return () => {
      style.fontSize = '';
    };
  }, [textSize]);

  return (
    <div className="mt-4 flex flex-wrap gap-x-6 gap-y-4">
      <div className="max-w-full">
        <p id={themeLabel} className="mb-1 text-ui-small font-medium">
          Theme
        </p>
        <SegmentedControl
          aria-labelledby={themeLabel}
          segments={THEMES}
          value={theme}
          onChange={setTheme}
        />
      </div>
      <div className="max-w-full">
        <p id={textSizeLabel} className="mb-1 text-ui-small font-medium">
          Text size
        </p>
        <SegmentedControl
          aria-labelledby={textSizeLabel}
          segments={TEXT_SIZES}
          value={textSize}
          onChange={setTextSize}
        />
      </div>
    </div>
  );
}
