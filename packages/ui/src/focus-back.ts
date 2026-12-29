/**
 * The `ref` of what lies over the page, a list or a dialog: gives the focus back to where it came
 * from in the moment in which the layer goes. React Aria does so a frame later. Until then a key
 * reaches nothing, and a dialog that the list was opened from can take the focus for lost: half a
 * second after it opened it looks where the focus is, for VoiceOver, and fetches it to itself.
 */
export function focusBack(layer: HTMLElement | null) {
  // React Aria moves the focus into the layer later than this.
  const before = document.activeElement;
  return () => {
    // Not when it is elsewhere already, such as on the heading of another view.
    if (!(before instanceof HTMLElement) || layer?.contains(document.activeElement) !== true)
      return;
    before.focus({ preventScroll: true });
  };
}
