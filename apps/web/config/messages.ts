import { fileURLToPath } from 'node:url';
import { getCatalogs } from '@lingui/cli/api';
import { getConfig } from '@lingui/conf';
import { lingui } from '@lingui/vite-plugin';
import type { Plugin } from 'vite';

// Lingui's loader for its configuration would run whatever lies ready in the shared /tmp/jiti.
process.env['JITI_FS_CACHE'] ??= 'false';

const CONFIG = fileURLToPath(new URL('../../../packages/i18n/lingui.config.ts', import.meta.url));

/**
 * Compiles the message macros and the catalogs of packages/i18n. A build stops at a message that has
 * no translation in one of them, that is no valid ICU message, or that no catalog knows yet
 * (I18N-05); the last would otherwise show its ID, because a build keeps nothing else in the code.
 */
export function messages(configPath: string = CONFIG): Plugin[] {
  return [
    {
      name: 'scholion:messages-in-catalog',
      apply: 'build',
      async buildStart() {
        const config = getConfig({ configPath });
        for (const catalog of await getCatalogs(config)) {
          const inCode = await catalog.collect();
          if (inCode === undefined) this.error('The messages in the code could not be read.');
          const known = (await catalog.read(config.sourceLocale)) ?? {};
          const unknown = Object.entries(inCode).filter(([id]) => !(id in known));
          if (unknown.length === 0) continue;
          this.error(
            [
              'Messages in the code that no catalog has; run `pnpm i18n:extract` and translate them:',
              ...unknown.map(([id, { message }]) => `  ${message ?? id}`),
            ].join('\n'),
          );
        }
      },
    },
    ...lingui({
      configPath,
      macroTransform: true,
      // Before a missing translation is replaced by the English text.
      failOnMissing: 'catalog',
      failOnCompileError: true,
    }),
  ];
}
