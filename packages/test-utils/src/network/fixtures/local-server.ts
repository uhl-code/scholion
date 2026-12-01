// A server on loopback for the fixture tests, the one address the guards let through.
import { createServer } from 'node:http';

export interface LocalServer {
  readonly origin: string;
  readonly close: () => Promise<void>;
}

/** Answers every request with `local`; CORS allows happy-dom's documents, which live elsewhere. */
export async function serveLocally(): Promise<LocalServer> {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'access-control-allow-origin': '*' }).end('local');
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('The server is not on TCP.');
  return {
    origin: `http://127.0.0.1:${String(address.port)}`,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((error) => {
          if (error === undefined) resolve();
          else reject(error);
        });
      }),
  };
}

export { REMOTE, REMOTE_V6 } from './remote.ts';
