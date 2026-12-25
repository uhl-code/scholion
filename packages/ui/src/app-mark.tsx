/**
 * The mark of the app in its bar: a page of vellum with one margin mark in lapis
 * (docs/ux/design-system.md#imagery-app-icon-and-sound). The name stands beside it, so a screen
 * reader hears nothing here. It is a sign, not a control with a direction, so nothing mirrors it.
 * The icon of the app takes this drawing over in M00-07.
 */
export function AppMark() {
  return (
    <svg className="size-5.5 shrink-0" viewBox="0 0 22 22" aria-hidden="true">
      <rect
        className="fill-vellum stroke-line"
        x="0.5"
        y="0.5"
        width="21"
        height="21"
        rx="4.5"
      ></rect>
      <rect className="fill-lapis" x="16" y="5" width="2" height="12" rx="1"></rect>
    </svg>
  );
}
