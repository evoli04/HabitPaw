import { HttpStatus, Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as dns from 'node:dns';
import * as net from 'node:net';
import {
  Agent,
  fetch as undiciFetch,
  type RequestInfo as UndiciRequestInfo,
  type RequestInit as UndiciRequestInit,
} from 'undici';
import { ApiException } from '../../common/exceptions/api.exception';

function forbidden(message: string): ApiException {
  return new ApiException(
    HttpStatus.BAD_REQUEST,
    'LLM_BASE_URL_FORBIDDEN',
    message,
  );
}

/**
 * Custom fetch wrapper that refuses HTTP redirects so an OpenAI-compatible
 * endpoint cannot redirect requests toward internal hosts or metadata IPs.
 */
export const noRedirectFetch = (
  input: Parameters<typeof fetch>[0],
  init?: Parameters<typeof fetch>[1],
): Promise<Response> => fetch(input, { ...init, redirect: 'error' });

/**
 * Walks an error's `.cause` chain (e.g. `APIConnectionError` -> `TypeError` -> `ApiException`)
 * to surface SSRF rejections thrown during `connect.lookup`.
 */
export function findCauseApiException(
  error: unknown,
): ApiException | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 6 && current; depth++) {
    if (current instanceof ApiException) {
      return current;
    }
    if (typeof current === 'object' && 'cause' in current) {
      current = (current as { cause?: unknown }).cause;
    } else {
      break;
    }
  }
  return undefined;
}

/** Returns true if an IPv4 dotted-quad belongs to any non-public / unsafe range. */
export function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.');
  if (parts.length !== 4) return true;
  const octets = parts.map((p) => Number(p));
  if (
    octets.some(
      (n) => !Number.isInteger(n) || n < 0 || n > 255 || Number.isNaN(n),
    )
  ) {
    return true;
  }

  const [a, b] = octets;

  // 0.0.0.0/8 ("this network")
  if (a === 0) return true;
  // 10.0.0.0/8 (RFC 1918 private)
  if (a === 10) return true;
  // 100.64.0.0/10 (RFC 6598 CGNAT)
  if (a === 100 && b >= 64 && b <= 127) return true;
  // 127.0.0.0/8 (loopback)
  if (a === 127) return true;
  // 169.254.0.0/16 (link-local, incl. 169.254.169.254 cloud metadata)
  if (a === 169 && b === 254) return true;
  // 172.16.0.0/12 (RFC 1918 private)
  if (a === 172 && b >= 16 && b <= 31) return true;
  // 192.168.0.0/16 (RFC 1918 private)
  if (a === 192 && b === 168) return true;
  // 224.0.0.0/4 (multicast) and 240.0.0.0/4 (reserved + 255.255.255.255 broadcast)
  if (a >= 224) return true;

  return false;
}

/** Parses an IPv6 address (including :: and embedded IPv4 tail) into 8 16-bit groups. */
function parseIpv6Groups(raw: string): number[] | null {
  // Strip zone index (e.g. fe80::1%eth0)
  const zoneIdx = raw.indexOf('%');
  const addr = (zoneIdx === -1 ? raw : raw.slice(0, zoneIdx)).toLowerCase();

  const doubleColonParts = addr.split('::');
  if (doubleColonParts.length > 2) return null;

  const parseSegment = (segment: string): number[] | null => {
    if (!segment) return [];
    const tokens = segment.split(':');
    const out: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (token.includes('.')) {
        // Embedded IPv4 must be the final token
        if (i !== tokens.length - 1) return null;
        const v4Parts = token.split('.');
        if (v4Parts.length !== 4) return null;
        const octets = v4Parts.map((p) => Number(p));
        if (
          octets.some(
            (n) => !Number.isInteger(n) || n < 0 || n > 255 || Number.isNaN(n),
          )
        ) {
          return null;
        }
        out.push((octets[0] << 8) | octets[1]);
        out.push((octets[2] << 8) | octets[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(token)) return null;
        out.push(parseInt(token, 16));
      }
    }
    return out;
  };

  if (doubleColonParts.length === 1) {
    const groups = parseSegment(doubleColonParts[0]);
    return groups && groups.length === 8 ? groups : null;
  }

  const head = parseSegment(doubleColonParts[0]);
  const tail = parseSegment(doubleColonParts[1]);
  if (!head || !tail) return null;
  const missing = 8 - head.length - tail.length;
  if (missing < 1) return null;

  return [...head, ...new Array<number>(missing).fill(0), ...tail];
}

function ipv4FromHighLow(high: number, low: number): string {
  return `${(high >> 8) & 0xff}.${high & 0xff}.${(low >> 8) & 0xff}.${low & 0xff}`;
}

/** Returns true if an IPv6 address belongs to any non-public / unsafe range. */
export function isBlockedIpv6(ip: string): boolean {
  const g = parseIpv6Groups(ip);
  if (!g) return true;

  const allZeroPrefix5 =
    g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0;

  // :: (unspecified)
  if (allZeroPrefix5 && g[5] === 0 && g[6] === 0 && g[7] === 0) return true;

  // ::1 (loopback)
  if (allZeroPrefix5 && g[5] === 0 && g[6] === 0 && g[7] === 1) return true;

  // ::ffff:0:0/96 (IPv4-mapped IPv6)
  if (allZeroPrefix5 && g[5] === 0xffff) {
    return isBlockedIpv4(ipv4FromHighLow(g[6], g[7]));
  }

  // ::0:0/96 (deprecated IPv4-compatible IPv6)
  if (allZeroPrefix5 && g[5] === 0) {
    return isBlockedIpv4(ipv4FromHighLow(g[6], g[7]));
  }

  // 100::/64 (RFC 6666 discard-only)
  if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return true;

  // 64:ff9b::/96 (RFC 6052 NAT64 well-known prefix embedding IPv4)
  if (
    g[0] === 0x0064 &&
    g[1] === 0xff9b &&
    g[2] === 0 &&
    g[3] === 0 &&
    g[4] === 0 &&
    g[5] === 0
  ) {
    return isBlockedIpv4(ipv4FromHighLow(g[6], g[7]));
  }

  // 2001:db8::/32 (RFC 3849 documentation)
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true;

  // 2002::/16 (RFC 3056 6to4, can encapsulate arbitrary IPv4)
  if (g[0] === 0x2002) return true;

  // fc00::/7 (unique local address)
  if ((g[0] & 0xfe00) === 0xfc00) return true;

  // fe80::/10 (link-local)
  if ((g[0] & 0xffc0) === 0xfe80) return true;

  // ff00::/8 (multicast)
  if ((g[0] & 0xff00) === 0xff00) return true;

  return false;
}

/** Returns true if an IPv4 or IPv6 address is blocked by the SSRF policy. */
export function isBlockedIp(ip: string): boolean {
  const unbracketed =
    ip.startsWith('[') && ip.endsWith(']') ? ip.slice(1, -1) : ip;
  const version = net.isIP(unbracketed);
  if (version === 4) return isBlockedIpv4(unbracketed);
  if (version === 6) return isBlockedIpv6(unbracketed);
  return true;
}

/**
 * Connect-time DNS lookup wrapper that re-validates every resolved IP against
 * `isBlockedIp` right before TCP connection, defeating DNS rebinding (TOCTOU).
 */
export function createSsrfSafeLookup(
  lookupFn: typeof dns.lookup = dns.lookup,
): net.LookupFunction {
  return (hostname, options, callback) => {
    lookupFn(hostname, options, (err, address, family) => {
      if (err) {
        (callback as (err: NodeJS.ErrnoException | null) => void)(err);
        return;
      }

      if (Array.isArray(address)) {
        for (const entry of address) {
          if (isBlockedIp(entry.address)) {
            (callback as (err: NodeJS.ErrnoException | null) => void)(
              forbidden('Base URL resolves to a forbidden IP address'),
            );
            return;
          }
        }
        callback(null, address);
        return;
      }

      if (typeof address !== 'string' || isBlockedIp(address)) {
        (callback as (err: NodeJS.ErrnoException | null) => void)(
          forbidden('Base URL resolves to a forbidden IP address'),
        );
        return;
      }

      callback(null, address, family);
    });
  };
}

export function createSafeFetch(
  allowPrivateBaseUrl: boolean,
  lookupFn: typeof dns.lookup = dns.lookup,
): { fetch: typeof fetch; close: () => Promise<void> } {
  if (allowPrivateBaseUrl) {
    return {
      fetch: noRedirectFetch,
      close: () => Promise.resolve(),
    };
  }

  const dispatcher = new Agent({
    connect: {
      lookup: createSsrfSafeLookup(lookupFn),
    },
  });

  const safeFetch: typeof fetch = (input, init) =>
    undiciFetch(input as UndiciRequestInfo, {
      ...(init as UndiciRequestInit),
      dispatcher,
      redirect: 'error',
    }) as unknown as Promise<Response>;

  return {
    fetch: safeFetch,
    close: () => dispatcher.close(),
  };
}

function hasRawUserinfo(rawUrl: string): boolean {
  const schemeEnd = rawUrl.indexOf('://');
  if (schemeEnd === -1) return false;
  const afterScheme = rawUrl.slice(schemeEnd + 3);
  const authorityEnd = afterScheme.search(/[/?#]/);
  const authority =
    authorityEnd === -1 ? afterScheme : afterScheme.slice(0, authorityEnd);
  return authority.includes('@');
}

/**
 * Validates an OpenAI-compatible base URL against SSRF rules.
 * Throws `ApiException(400, 'LLM_BASE_URL_FORBIDDEN', ...)` on any violation.
 */
export async function assertSafeBaseUrl(
  rawUrl: string,
  allowPrivateBaseUrl: boolean,
): Promise<string> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw forbidden('Base URL is not a valid URL');
  }

  if (
    parsed.username !== '' ||
    parsed.password !== '' ||
    hasRawUserinfo(rawUrl)
  ) {
    throw forbidden('Base URL must not contain userinfo credentials');
  }

  if (allowPrivateBaseUrl) {
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw forbidden('Base URL must use http or https protocol');
    }
  } else if (parsed.protocol !== 'https:') {
    throw forbidden('Base URL must use https protocol');
  }

  const rawHostname = parsed.hostname;
  if (!rawHostname) {
    throw forbidden('Base URL must specify a host');
  }

  if (allowPrivateBaseUrl) {
    return parsed.toString();
  }

  const host =
    rawHostname.startsWith('[') && rawHostname.endsWith(']')
      ? rawHostname.slice(1, -1)
      : rawHostname;

  const ipVersion = net.isIP(host);
  if (ipVersion !== 0) {
    if (isBlockedIp(host)) {
      throw forbidden('Base URL points to a forbidden IP address');
    }
    return parsed.toString();
  }

  let addresses: dns.LookupAddress[];
  try {
    addresses = await dns.promises.lookup(host, { all: true });
  } catch {
    throw forbidden('Base URL host could not be resolved');
  }

  if (!addresses || addresses.length === 0) {
    throw forbidden('Base URL host resolved to no addresses');
  }

  for (const record of addresses) {
    if (isBlockedIp(record.address)) {
      throw forbidden('Base URL resolves to a forbidden IP address');
    }
  }

  return parsed.toString();
}

@Injectable()
export class BaseUrlGuard implements OnModuleDestroy {
  private safeFetchHandle: {
    allowPrivate: boolean;
    fetch: typeof fetch;
    close: () => Promise<void>;
  } | null = null;

  constructor(private readonly config: ConfigService) {}

  async assertSafe(rawUrl: string): Promise<string> {
    const allowPrivate = this.config.get<boolean>(
      'LLM_ALLOW_PRIVATE_BASE_URL',
      false,
    );
    return assertSafeBaseUrl(rawUrl, allowPrivate);
  }

  getFetch(): typeof fetch {
    const allowPrivate = this.config.get<boolean>(
      'LLM_ALLOW_PRIVATE_BASE_URL',
      false,
    );
    if (
      !this.safeFetchHandle ||
      this.safeFetchHandle.allowPrivate !== allowPrivate
    ) {
      if (this.safeFetchHandle) {
        void this.safeFetchHandle.close();
      }
      const created = createSafeFetch(allowPrivate);
      this.safeFetchHandle = { allowPrivate, ...created };
    }
    return this.safeFetchHandle.fetch;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.safeFetchHandle) {
      await this.safeFetchHandle.close();
      this.safeFetchHandle = null;
    }
  }
}
