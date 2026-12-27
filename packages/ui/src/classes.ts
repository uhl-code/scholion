/**
 * One list of classes out of several. Its arguments are no text for users, which the lint rule
 * against unlocalized strings knows by the name of this function (scripts/src/lint/config.ts).
 */
export const classes = (...parts: readonly (string | undefined)[]): string =>
  parts.filter((part) => part !== undefined).join(' ');
