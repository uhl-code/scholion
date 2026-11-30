// Which hosts the network guards let through (docs/tech/quality.md#no-live-network). The answer
// comes from the spelling alone, never from a resolver: a name that a hosts file or DNS could
// point anywhere is not loopback, except `localhost` itself.
import { BlockList, isIP } from 'node:net';

const LOOPBACK = new BlockList();
LOOPBACK.addSubnet('127.0.0.0', 8, 'ipv4');
// BlockList compares addresses, not text: `0:0:0:0:0:0:0:1` matches too, and an IPv4-mapped
// address such as `::ffff:127.0.0.1` matches the IPv4 subnet.
LOOPBACK.addAddress('::1', 'ipv6');

/**
 * True for `localhost` (in any case, but not `localhost.` or a subdomain, which a resolver would
 * answer), an IPv4 address in 127.0.0.0/8 and the IPv6 address ::1, with or without the brackets
 * of a URL. Shorthand IPv4 forms such as `127.1` and addresses with a zone (`::1%lo`) are not.
 */
export function isLoopbackHost(host: string): boolean {
  const bare = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  if (bare.toLowerCase() === 'localhost') return true;
  switch (isIP(bare)) {
    case 4:
      return LOOPBACK.check(bare, 'ipv4');
    case 6:
      return !bare.includes('%') && LOOPBACK.check(bare, 'ipv6');
    default:
      return false;
  }
}
