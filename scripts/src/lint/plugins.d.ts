// eslint-plugin-jsx-a11y ships no type declarations; this covers the part that config.ts uses.
declare module 'eslint-plugin-jsx-a11y' {
  import type { ESLint, Linter } from 'eslint';

  const plugin: ESLint.Plugin & {
    readonly flatConfigs: Readonly<
      Record<'recommended' | 'strict', Linter.Config & { readonly rules: Linter.RulesRecord }>
    >;
  };
  export default plugin;
}
