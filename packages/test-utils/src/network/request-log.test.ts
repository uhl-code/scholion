import { describe, expect, it } from 'vitest';
import { createRequestLog, networkReport } from './request-log.ts';

describe('the request log of the network guards', () => {
  it('M00-13d keeps what a test caused apart from what came outside tests', () => {
    const log = createRequestLog();
    log.add('at import');
    log.beginTest();
    log.add('in the first test');
    const first = log.endTest();
    log.add('between tests');
    log.beginTest();
    const second = log.endTest();
    log.add('after the last test');

    expect(first).toEqual(['in the first test']);
    expect(second).toEqual([]);
    expect(log.takeOutsideTests()).toEqual(['at import', 'between tests', 'after the last test']);
    expect(log.takeOutsideTests()).toEqual([]);
  });

  it('M00-13d the report lists each stopped request once, with a count', () => {
    expect(networkReport([], 'during this test')).toEqual([]);
    expect(
      networkReport(
        ['Node TCP 192.0.2.1:80', 'GET http://192.0.2.1/', 'Node TCP 192.0.2.1:80'],
        'during this test',
      ),
    ).toEqual([
      'Network guard: during this test, 3 request(s) went to an address outside loopback and were stopped. Tests use recorded responses, never the network (docs/tech/quality.md):',
      '  Node TCP 192.0.2.1:80 (2×)',
      '  GET http://192.0.2.1/',
    ]);
  });
});
