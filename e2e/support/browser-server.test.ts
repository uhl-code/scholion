import { describe, expect, it } from 'vitest';
import {
  BROWSER_CONTAINER,
  BROWSER_IMAGE,
  BROWSER_SERVER,
  dockerRunArguments,
  isLocalDockerEndpoint,
  playwrightCoreVersion,
  refuseConnectOverrides,
} from './browser-server.ts';

describe('the browser server of the visual projects', () => {
  it('M00-13b the image is Playwright’s for the installed version, pinned by digest', () => {
    // ADR-0015: browsers of another version would not speak the client's protocol. Docker ignores
    // the tag when a digest is given, so the start also compares the image's own version label.
    const version = playwrightCoreVersion().replaceAll('.', '\\.');
    expect(BROWSER_IMAGE).toMatch(
      new RegExp(`^mcr\\.microsoft\\.com/playwright:v${version}-noble@sha256:[0-9a-f]{64}$`),
    );
  });

  it('M00-13b the container serves on loopback only, never pulls and drops its privileges', () => {
    expect(BROWSER_SERVER).toBe('ws://127.0.0.1:4391/');
    const args = dockerRunArguments('/store/playwright-core');
    expect(args.slice(0, 1)).toEqual(['run']);
    expect(args).toEqual(
      expect.arrayContaining([
        '--rm',
        '--pull=never',
        `--name=${BROWSER_CONTAINER}`,
        '--network=host',
        '--user=pwuser',
        '--cap-drop=ALL',
        '--security-opt=no-new-privileges',
        '--volume=/store/playwright-core:/opt/playwright-core:ro',
      ]),
    );
    // Neither --unsafe nor extension mode: the server drops launch arguments and executables.
    expect(args.slice(args.indexOf(BROWSER_IMAGE) + 1)).toEqual([
      'timeout',
      '3600',
      'node',
      '/opt/playwright-core/cli.js',
      'run-server',
      '--host=127.0.0.1',
      '--port=4391',
    ]);
  });

  it('M00-13b only a Docker on this machine starts the browsers', () => {
    expect(isLocalDockerEndpoint('unix:///var/run/docker.sock')).toBe(true);
    expect(isLocalDockerEndpoint('npipe:////./pipe/docker_engine')).toBe(true);
    expect(isLocalDockerEndpoint('tcp://192.0.2.1:2376')).toBe(false);
    expect(isLocalDockerEndpoint('ssh://user@192.0.2.1')).toBe(false);
  });

  it('M00-13b Playwright’s connect variables cannot route the tests around the guards', () => {
    expect(() => {
      refuseConnectOverrides({});
    }).not.toThrow();
    for (const name of [
      'PW_TEST_CONNECT_WS_ENDPOINT',
      'PW_TEST_CONNECT_EXPOSE_NETWORK',
      'PW_TEST_CONNECT_HEADERS',
    ]) {
      expect(() => {
        refuseConnectOverrides({ [name]: 'x' });
      }).toThrow(name);
    }
  });
});
