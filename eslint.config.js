// ESLint 10 loads an eslint.config.ts only through the jiti package or behind an unstable flag that
// every script and editor would have to pass. This JavaScript file imports the TypeScript rules
// instead, which Node 26 runs directly (scripts/src/lint/config.ts).
import { createLintConfig } from './scripts/src/lint/config.ts';

export default createLintConfig(import.meta.dirname);
