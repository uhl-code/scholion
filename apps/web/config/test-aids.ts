/**
 * Whether a build has the test aids (docs/tech/platforms-release.md#test-aids): it does unless
 * SCHOLION_TEST_AIDS is `off`. Any other value stops the build, so that a slip (`false`, `OFF`) in the
 * workflow of a release cannot publish them.
 */
export function hasTestAids(choice: string | undefined): boolean {
  if (choice === undefined || choice === 'on') return true;
  if (choice === 'off') return false;
  throw new Error(`SCHOLION_TEST_AIDS is "${choice}", but only "on" and "off" have a meaning.`);
}
