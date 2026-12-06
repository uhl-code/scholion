// Copying a result. Some browsers refuse the clipboard (no permission, an embedded view, an older
// Safari); then the text is selected, so that the system's own copy command takes it.

export type CopyOutcome = 'copied' | 'selected';

export interface SelectableText {
  focus: () => void;
  select: () => void;
}

export interface ClipboardLike {
  writeText: (text: string) => Promise<void>;
}

export async function copyText(
  text: string,
  field: SelectableText,
  clipboard: ClipboardLike | undefined,
): Promise<CopyOutcome> {
  if (clipboard !== undefined) {
    try {
      await clipboard.writeText(text);
      return 'copied';
    } catch {
      // Refused: select it instead.
    }
  }
  field.focus();
  field.select();
  return 'selected';
}
