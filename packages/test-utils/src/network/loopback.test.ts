import { describe, expect, it } from 'vitest';
import { isLoopbackHost } from './loopback.ts';

describe('the loopback check', () => {
  it.each([
    'localhost',
    'LocalHost',
    '127.0.0.1',
    '127.255.0.9',
    '::1',
    '0:0:0:0:0:0:0:1',
    '[::1]',
    '::ffff:127.0.0.1',
  ])('M00-13d %s is loopback', (host) => {
    expect(isLoopbackHost(host)).toBe(true);
  });

  it.each([
    // Names a resolver would answer, so anything could stand behind them.
    'localhost.',
    'app.localhost',
    'localhost.example.com',
    'example.com',
    // Spellings that only some parsers read as 127.0.0.1.
    '127.1',
    '0x7f.0.0.1',
    '2130706433',
    '127.000.000.001',
    // Addresses that are not loopback.
    '0.0.0.0',
    '::',
    '128.0.0.1',
    '126.255.255.255',
    '::2',
    '::ffff:192.0.2.1',
    '192.0.2.1',
    '2001:db8::1',
    '[2001:db8::1]',
    // A zone makes it a different address; brackets only around the whole host.
    '::1%lo',
    '[::1',
    '',
  ])('M00-13d %j is not loopback', (host) => {
    expect(isLoopbackHost(host)).toBe(false);
  });
});
