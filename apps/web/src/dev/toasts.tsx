// The toasts of the gallery (docs/ux/components.md#toast): as part of the page, and in use at the
// lower edge of the window.
import { Button, showToast, ToastSurface } from '@scholion/ui';
import { Held } from './held.tsx';
import { Group, HELD, Section, Specimen, useSample } from './parts.tsx';

export function Toasts() {
  const sample = useSample();
  const undo = { label: sample('Undo'), onPress: () => undefined };
  const full = sample('This device has no room for the copy. Free some space first.');
  const save = () => {
    showToast({
      message: full,
      action: { label: sample('Try again'), onPress: save },
    });
  };
  return (
    <Section title="Toast">
      <Group title="Action">
        <Specimen state="default">
          <ToastSurface message={sample('Block deleted')} action={undo} />
        </Specimen>
        {HELD.map(([caption, state]) => (
          <Specimen key={state} state={caption}>
            <Held state={state} drawsRing>
              <ToastSurface message={sample('Block deleted')} action={undo} />
            </Held>
          </Specimen>
        ))}
      </Group>
      <Group title="Message">
        <Specimen state="alone">
          <ToastSurface message={sample('Exported as Word')} />
        </Specimen>
        <Specimen state="long">
          <Held>
            <ToastSurface message={full} action={{ ...undo, label: sample('Try again') }} />
          </Held>
        </Specimen>
      </Group>
      <Group title="In use">
        <Specimen state="can be undone">
          <Button
            kind="danger"
            onPress={() => {
              showToast({ message: sample('Block deleted'), action: undo });
            }}
          >
            {sample('Delete the block')}
          </Button>
        </Specimen>
        <Specimen state="fails">
          <Button onPress={save}>{sample('Save a copy')}</Button>
        </Specimen>
      </Group>
    </Section>
  );
}
