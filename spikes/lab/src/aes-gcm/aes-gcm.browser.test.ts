// The benchmark and its page with each engine's real Web Crypto, on sizes small enough for a test.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { describeDevice } from '../shared/device.ts';
import { mountLabPage } from '../shared/page.ts';
import { type AesGcmSettings, aesGcmTable, benchmarkAesGcm } from './benchmark.ts';
import labIndexHtml from '../../index.html?raw';
import pageHtml from '../../aes-gcm/index.html?raw';

const SMALL: AesGcmSettings = { bytes: 4096, segmentBytes: 1024, warmup: 1, runs: 3 };
const now = (): number => performance.now();

/** Web Crypto whose decryption flips one bit, as a broken implementation might. */
function brokenCrypto(): Crypto {
  const subtle: Pick<SubtleCrypto, 'generateKey' | 'encrypt' | 'decrypt'> = {
    generateKey: crypto.subtle.generateKey.bind(crypto.subtle),
    encrypt: crypto.subtle.encrypt.bind(crypto.subtle),
    decrypt: async (algorithm, key, data) => {
      const plain = await crypto.subtle.decrypt(algorithm, key, data);
      const bytes = new Uint8Array(plain);
      bytes[0] = (bytes[0] ?? 0) ^ 1;
      return plain;
    },
  };
  return {
    getRandomValues: crypto.getRandomValues.bind(crypto),
    subtle,
  } as unknown as Crypto;
}

describe('the AES-256-GCM benchmark', () => {
  it('M00-15a measures both modes with real Web Crypto and checks the round trip', async () => {
    const notes: string[] = [];
    const results = await benchmarkAesGcm(SMALL, {
      crypto,
      now,
      progress: (note) => notes.push(note),
    });

    expect(results).toMatchObject({ algorithm: 'AES-256-GCM', ...SMALL });
    expect(results.modes.map(({ mode, segments }) => [mode, segments])).toEqual([
      ['one call', 1],
      ['segments', 4],
    ]);
    for (const mode of results.modes) {
      for (const timing of [mode.encrypt, mode.decrypt]) {
        expect(timing.runs).toBe(SMALL.runs);
        expect(timing.minMs).toBeGreaterThanOrEqual(0);
        expect(timing.medianMs).toBeGreaterThanOrEqual(timing.minMs);
        expect(timing.p95Ms).toBeGreaterThanOrEqual(timing.medianMs);
        expect(timing.maxMs).toBeGreaterThanOrEqual(timing.p95Ms);
      }
    }
    expect(notes).toEqual([
      'Encrypting (one call)…',
      'Decrypting (one call)…',
      'Encrypting (segments)…',
      'Decrypting (segments)…',
    ]);
  });

  it('M00-15a fails instead of reporting numbers when decryption changes the data', async () => {
    await expect(benchmarkAesGcm(SMALL, { crypto: brokenCrypto(), now })).rejects.toThrow(
      'AES-GCM did not return the original data (one call)',
    );
  });

  it('M00-15a refuses settings without runs', async () => {
    await expect(benchmarkAesGcm({ ...SMALL, runs: 0 }, { crypto, now })).rejects.toThrow(
      RangeError,
    );
  });

  it('M00-15a the table shows median, p95 and throughput per mode and step', async () => {
    const table = aesGcmTable(await benchmarkAesGcm(SMALL, { crypto, now }));
    expect(table.caption).toBe('AES-256-GCM over 4 KiB, 3 runs, times in ms');
    const mib = { ...SMALL, bytes: 1024 * 1024, segmentBytes: 512 * 1024, runs: 1 };
    expect(aesGcmTable(await benchmarkAesGcm(mib, { crypto, now })).caption).toBe(
      'AES-256-GCM over 1 MiB, 1 runs, times in ms',
    );
    expect(table.head).toEqual(['Mode', 'Step', 'Median', 'p95', 'MiB/s']);
    expect(table.rows.map(([mode, operation]) => [mode, operation])).toEqual([
      ['One call', 'Encrypt'],
      ['One call', 'Decrypt'],
      ['4 × 1 KiB', 'Encrypt'],
      ['4 × 1 KiB', 'Decrypt'],
    ]);
  });
});

describe('the lab page', () => {
  let container: HTMLElement | undefined;

  afterEach(() => {
    container?.remove();
    container = undefined;
  });

  function mount(options: {
    run: () => Promise<unknown>;
    clipboard?: { writeText: (text: string) => Promise<void> };
  }): { stored: Map<string, string>; byId: (id: string) => HTMLElement } {
    container = document.createElement('div');
    document.body.append(container);
    const stored = new Map<string, string>([['scholion-lab:device-label', 'Laptop']]);
    mountLabPage({
      container,
      spike: 'aes-gcm',
      build: 'test',
      run: options.run,
      table: () => ({ caption: 'Test', head: ['A'], rows: [['1']] }),
      device: () =>
        describeDevice({ navigator, screen, devicePixelRatio, crossOriginIsolated, now }),
      clock: () => new Date(Date.UTC(2026, 11, 6)),
      storage: {
        getItem: (key) => stored.get(key) ?? null,
        setItem: (key, value) => stored.set(key, value),
      },
      clipboard: options.clipboard,
    });
    const byId = (id: string): HTMLElement => {
      const found = container?.querySelector<HTMLElement>(`#${id}`);
      if (found === null || found === undefined) throw new Error(`#${id} is missing`);
      return found;
    };
    return { stored, byId };
  }

  const button = (name: string): HTMLButtonElement => {
    const found = [...(container?.querySelectorAll('button') ?? [])].find(
      (candidate) => candidate.textContent === name,
    );
    if (found === undefined) throw new Error(`no button "${name}"`);
    return found;
  };

  it('M00-15a Run measures, shows the results and Copy results copies the JSON', async () => {
    const copied: string[] = [];
    const { stored, byId } = mount({
      run: () => benchmarkAesGcm(SMALL, { crypto, now }),
      clipboard: {
        writeText: (text) => {
          copied.push(text);
          return Promise.resolve();
        },
      },
    });
    const label = byId('lab-label') as HTMLInputElement;
    // The name given on an earlier visit, under its visible label.
    expect(label.value).toBe('Laptop');
    expect(label.labels?.[0]?.textContent).toBe('Device name ');
    label.value = 'Test device';

    button('Run').click();
    const status = byId('lab-status');
    await vi.waitFor(() => {
      expect(status.textContent).toBe('Done. Copy the results and paste them into the session.');
    });
    expect(status.getAttribute('role')).toBe('status');
    expect(stored.get('scholion-lab:device-label')).toBe('Test device');

    const json = (byId('lab-json') as HTMLTextAreaElement).value;
    const report: unknown = JSON.parse(json);
    expect(report).toMatchObject({
      lab: 1,
      spike: 'aes-gcm',
      build: 'test',
      label: 'Test device',
      measuredAt: '2026-12-06T00:00:00.000Z',
      device: { userAgent: navigator.userAgent },
      results: { algorithm: 'AES-256-GCM' },
      error: null,
    });
    expect(container?.querySelectorAll('tbody tr')).toHaveLength(1);
    // Nothing had the focus any more: it goes on where the results are.
    expect(document.activeElement).toBe(byId('lab-results-heading'));

    button('Copy results').click();
    await vi.waitFor(() => {
      expect(byId('lab-copy-status').textContent).toBe(
        'Copied. Paste the results into the session.',
      );
    });
    expect(copied).toEqual([json]);
  });

  it('M00-15a a failed run still offers its report, and a refused clipboard selects it', async () => {
    const { byId } = mount({
      run: () => Promise.reject(new Error('no Web Crypto')),
      clipboard: { writeText: () => Promise.reject(new Error('denied')) },
    });
    button('Run').click();
    const status = byId('lab-status');
    await vi.waitFor(() => {
      expect(status.textContent).toMatch(/^The run failed \(Error: no Web Crypto\)/);
    });
    const field = byId('lab-json') as HTMLTextAreaElement;
    expect(JSON.parse(field.value)).toMatchObject({ results: null, error: 'Error: no Web Crypto' });
    expect(container?.querySelector('table')?.hidden).toBe(true);

    button('Copy results').click();
    await vi.waitFor(() => {
      expect(byId('lab-copy-status').textContent).toMatch(
        /^This browser does not let the page copy\./,
      );
    });
    expect(document.activeElement).toBe(field);
    expect(field.selectionStart).toBe(0);
    expect(field.selectionEnd).toBe(field.value.length);
  });
});

describe('the page aes-gcm/index.html', () => {
  it('M00-15a is linked from the start page and loads its entry into #lab', () => {
    const parse = (html: string): Document => new DOMParser().parseFromString(html, 'text/html');
    const links = [...parse(labIndexHtml).querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(links).toContain('/aes-gcm/');
    const page = parse(pageHtml);
    expect(page.getElementById('lab')).not.toBeNull();
    const scripts = [...page.querySelectorAll('script')].map((script) => [
      script.type,
      script.getAttribute('src'),
    ]);
    expect(scripts).toEqual([['module', '/src/aes-gcm/main.ts']]);
  });

  it('M00-15a its entry measures 1 MiB with the browser’s own crypto, storage and clock', async () => {
    const globals = globalThis as Record<string, unknown>;
    globals['__LAB_BUILD__'] = 'test';
    const container = document.createElement('div');
    container.id = 'lab';
    document.body.append(container);
    try {
      await import('./main.ts');
      const run = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Run');
      if (run === undefined) throw new Error('main.ts rendered no Run button');
      run.click();
      const status = container.querySelector('[role="status"]');
      await vi.waitFor(
        () => {
          expect(status?.textContent).toBe(
            'Done. Copy the results and paste them into the session.',
          );
        },
        { timeout: 30_000, interval: 100 },
      );
      const json = container.querySelector('textarea')?.value ?? '';
      expect(JSON.parse(json)).toMatchObject({
        spike: 'aes-gcm',
        build: 'test',
        device: { userAgent: navigator.userAgent },
        results: { bytes: 1024 * 1024, segmentBytes: 64 * 1024, warmup: 5, runs: 50 },
        error: null,
      });
      const { device } = JSON.parse(json) as { device: { timerResolutionMs: unknown } };
      expect(device.timerResolutionMs).toBeTypeOf('number');
    } finally {
      container.remove();
      localStorage.removeItem('scholion-lab:device-label');
      delete globals['__LAB_BUILD__'];
    }
  }, 60_000);
});
