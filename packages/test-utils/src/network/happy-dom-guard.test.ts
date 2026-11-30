import { describe, expect, it } from 'vitest';
import { guardHappyDomSyncRequests, type HappyDomApi } from './happy-dom-guard.ts';

function window(): { api: HappyDomApi; requests: string[]; seen: string[] } {
  const seen: string[] = [];
  const api: HappyDomApi = {
    settings: {
      fetch: {
        // An interceptor the test set up itself stays in place behind the guard.
        interceptor: {
          beforeSyncRequest: ({ request }) => {
            seen.push(request.url);
          },
        },
      },
    },
  };
  const requests: string[] = [];
  guardHappyDomSyncRequests(api, { add: (request) => requests.push(request) });
  return { api, requests, seen };
}

function send(api: HappyDomApi, url: string): unknown {
  return api.settings.fetch.interceptor?.beforeSyncRequest?.({ request: { url, method: 'GET' } });
}

describe("the guard of happy-dom's synchronous requests", () => {
  it.each([
    'http://127.0.0.1:4390/data.json',
    'https://localhost/data.json',
    'http://[::1]:8080/',
    'data:text/plain,local',
    'blob:http://localhost:3000/5c2e',
    'file:///tmp/data.json',
  ])('M00-13d lets %s through to the interceptor behind it', (url) => {
    const { api, requests, seen } = window();

    expect(send(api, url)).toBeUndefined();
    expect(requests).toEqual([]);
    expect(seen).toEqual([url]);
  });

  it.each([
    'http://192.0.2.1/sync.json',
    'https://example.com/',
    'ws://192.0.2.1/socket',
    'file://fileserver/share/data.json',
    'not a url',
  ])('M00-13d refuses %s and notes it', (url) => {
    const { api, requests, seen } = window();

    expect(() => send(api, url)).toThrow(
      `Blocked by the network guard of the tests: happy-dom sync GET ${url} is not loopback`,
    );
    expect(requests).toEqual([`happy-dom sync GET ${url}`]);
    expect(seen).toEqual([]);
  });

  it('M00-13d guarding the same window twice adds no second guard', () => {
    const { api, requests } = window();
    guardHappyDomSyncRequests(api, { add: (request) => requests.push(`again: ${request}`) });

    expect(() => send(api, 'http://192.0.2.1/')).toThrow();
    expect(requests).toEqual(['happy-dom sync GET http://192.0.2.1/']);
  });
});
