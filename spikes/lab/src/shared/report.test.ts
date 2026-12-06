import { describe, expect, it } from 'vitest';
import type { DeviceInfo } from './device.ts';
import { labReport, REPORT_VERSION, reportJson } from './report.ts';

const device: DeviceInfo = {
  userAgent: 'test',
  clientHints: null,
  cores: 4,
  memoryGiB: null,
  touchPoints: 0,
  screen: { width: 1280, height: 800, pixelRatio: 1 },
  crossOriginIsolated: true,
  timerResolutionMs: 0.005,
};

const common = {
  spike: 'aes-gcm',
  build: 'abc1234',
  label: '  S21 FE ',
  measuredAt: new Date(Date.UTC(2026, 11, 6, 12, 30)),
  device,
};

describe('the copied report', () => {
  it('M00-15a names lab version, spike, build, device and time, with the results', () => {
    const report = labReport({ ...common, outcome: { results: { medianMs: 1.25 } } });
    expect(report).toEqual({
      lab: REPORT_VERSION,
      spike: 'aes-gcm',
      build: 'abc1234',
      label: 'S21 FE',
      measuredAt: '2026-12-06T12:30:00.000Z',
      device,
      results: { medianMs: 1.25 },
      error: null,
    });
  });

  it('M00-15a a failed run is reported too, with what went wrong', () => {
    const report = labReport({
      ...common,
      outcome: { error: new DOMException('The operation failed', 'OperationError') },
    });
    expect(report.results).toBeNull();
    expect(report.error).toBe('OperationError: The operation failed');
    expect(labReport({ ...common, outcome: { error: 'plain' } }).error).toBe('plain');
  });

  it('M00-15a the JSON is indented and reads back as the same report', () => {
    const report = labReport({ ...common, outcome: { results: [1, 2] } });
    const json = reportJson(report);
    expect(json).toContain('\n  "spike": "aes-gcm",\n');
    expect(JSON.parse(json)).toEqual(report);
  });
});
