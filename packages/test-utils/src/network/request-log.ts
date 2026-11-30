// What a network guard stopped, split into the current test and everything outside tests, and the
// failure message that lists it (docs/tech/quality.md#no-live-network).

export interface RequestLog {
  /** Starts a test; what arrived since the previous test ended belongs to no test. */
  readonly beginTest: () => void;
  /** Ends a test and returns what arrived during it. */
  readonly endTest: () => string[];
  /** Returns what arrived outside any test, and anything still unclaimed, and forgets it. */
  readonly takeOutsideTests: () => string[];
}

export interface WritableRequestLog extends RequestLog {
  readonly add: (request: string) => void;
}

export function createRequestLog(): WritableRequestLog {
  let current: string[] = [];
  let outside: string[] = [];
  const take = (): string[] => {
    const taken = current;
    current = [];
    return taken;
  };
  return {
    add: (request) => {
      current.push(request);
    },
    beginTest: () => {
      outside.push(...take());
    },
    endTest: take,
    takeOutsideTests: () => {
      const taken = [...outside, ...take()];
      outside = [];
      return taken;
    },
  };
}

/** Failure message for stopped requests, a repeated one counted once; empty when none. */
export function networkReport(requests: readonly string[], when: string): string[] {
  if (requests.length === 0) return [];
  const counts = new Map<string, number>();
  for (const request of requests) counts.set(request, (counts.get(request) ?? 0) + 1);
  return [
    `Network guard: ${when}, ${String(requests.length)} request(s) went to an address outside loopback and were stopped. Tests use recorded responses, never the network (docs/tech/quality.md):`,
    ...[...counts].map(
      ([request, count]) => `  ${request}${count > 1 ? ` (${String(count)}×)` : ''}`,
    ),
  ];
}
