// Stand-ins for the Argon2id worker that run in the thread of the test.
import { stretch } from '../argon2id.ts';
import type { DerivationAnswer, DerivationRequest } from '../argon2id-protocol.ts';
import type { StartWorker } from '../passphrase-key.ts';
import type { Bytes } from '../result.ts';

/** Argon2id itself, for vectors and where its time does not matter. */
export const argon2idHere: StartWorker = standIn(({ passphrase, parameters }) =>
  stretch(passphrase, parameters),
);

/**
 * A key that depends on the passphrase alone. So a test that changes the parameters shows whether
 * anything but another derivation notices it.
 */
export const parametersIgnored: StartWorker = standIn(
  async ({ passphrase }) => new Uint8Array(await crypto.subtle.digest('SHA-256', passphrase)),
);

function standIn(derive: (request: DerivationRequest) => Promise<Bytes>): StartWorker {
  return () => {
    let answerTo: (event: { readonly data: DerivationAnswer }) => void = () => undefined;
    return {
      addEventListener: (type, listener) => {
        if (type === 'message') answerTo = listener;
      },
      postMessage: (request) => {
        void derive(request).then(async (raw) => {
          const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, [
            ...request.uses,
          ]);
          answerTo({ data: { key, deriveMs: 1 } });
        });
      },
      terminate: () => undefined,
    };
  };
}
