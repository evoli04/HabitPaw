import { HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as dns from 'node:dns';
import { ApiException } from '../../common/exceptions/api.exception';
import {
  assertSafeBaseUrl,
  BaseUrlGuard,
  createSsrfSafeLookup,
  isBlockedIp,
  noRedirectFetch,
} from './base-url.guard';

function expectForbidden(error: unknown): void {
  expect(error).toBeInstanceOf(ApiException);
  const apiErr = error as ApiException;
  expect(apiErr.getStatus()).toBe(HttpStatus.BAD_REQUEST);
  expect(apiErr.getResponse()).toMatchObject({
    statusCode: HttpStatus.BAD_REQUEST,
    code: 'LLM_BASE_URL_FORBIDDEN',
  });
}

describe('BaseUrlGuard / SSRF protection', () => {
  let lookupSpy: jest.SpyInstance;

  beforeEach(() => {
    lookupSpy = jest.spyOn(dns.promises, 'lookup');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('rejects private, loopback, link-local, CGNAT, and special IP literals', () => {
    const blockedUrls = [
      ['127.0.0.1 (loopback)', 'https://127.0.0.1/v1'],
      ['10.0.0.5 (RFC1918 10/8)', 'https://10.0.0.5/v1'],
      ['172.16.3.4 (RFC1918 172.16/12)', 'https://172.16.3.4/v1'],
      ['192.168.1.1 (RFC1918 192.168/16)', 'https://192.168.1.1/v1'],
      ['169.254.169.254 (cloud metadata)', 'https://169.254.169.254/latest'],
      ['100.64.0.1 (CGNAT 100.64/10)', 'https://100.64.0.1/v1'],
      ['0.0.0.0 (0.0.0.0/8)', 'https://0.0.0.0/v1'],
      ['224.0.0.1 (multicast)', 'https://224.0.0.1/v1'],
      ['255.255.255.255 (broadcast)', 'https://255.255.255.255/v1'],
      ['::1 (IPv6 loopback)', 'https://[::1]/v1'],
      [':: (IPv6 unspecified)', 'https://[::]/v1'],
      ['fc00::1 (IPv6 unique local)', 'https://[fc00::1]/v1'],
      ['fe80::1 (IPv6 link-local)', 'https://[fe80::1]/v1'],
      [
        '::ffff:127.0.0.1 (IPv4-mapped loopback)',
        'https://[::ffff:127.0.0.1]/v1',
      ],
      [
        '::ffff:169.254.169.254 (IPv4-mapped metadata)',
        'https://[::ffff:169.254.169.254]/v1',
      ],
      ['100::1 (IPv6 discard-only)', 'https://[100::1]/v1'],
      ['2001:db8::1 (IPv6 documentation)', 'https://[2001:db8::1]/v1'],
      ['2002:7f00:0001::1 (IPv6 6to4)', 'https://[2002:7f00:0001::1]/v1'],
      [
        '64:ff9b::127.0.0.1 (NAT64 embedded loopback)',
        'https://[64:ff9b::127.0.0.1]/v1',
      ],
      [
        '64:ff9b::10.0.0.1 (NAT64 embedded private)',
        'https://[64:ff9b::10.0.0.1]/v1',
      ],
    ] as const;

    it.each(blockedUrls)('rejects %s', async (_label, url) => {
      await expect(assertSafeBaseUrl(url, false)).rejects.toSatisfy((err) => {
        expectForbidden(err);
        return true;
      });
      expect(lookupSpy).not.toHaveBeenCalled();
    });

    it('detects direct isBlockedIp checks for dotted IPv4-mapped IPv6 and special IPv6 ranges', () => {
      expect(isBlockedIp('::ffff:127.0.0.1')).toBe(true);
      expect(isBlockedIp('::ffff:10.0.0.5')).toBe(true);
      expect(isBlockedIp('::ffff:93.184.216.34')).toBe(false);
      expect(isBlockedIp('93.184.216.34')).toBe(false);
      expect(isBlockedIp('2002:0808:0808::1')).toBe(true);
      expect(isBlockedIp('100::abcd')).toBe(true);
      expect(isBlockedIp('2001:db8::42')).toBe(true);
      expect(isBlockedIp('64:ff9b::169.254.169.254')).toBe(true);
      expect(isBlockedIp('64:ff9b::93.184.216.34')).toBe(false);
    });
  });

  describe('scheme and userinfo checks', () => {
    it('rejects http:// when LLM_ALLOW_PRIVATE_BASE_URL is false', async () => {
      try {
        await assertSafeBaseUrl('http://api.openrouter.ai/v1', false);
        fail('Expected ApiException');
      } catch (err) {
        expectForbidden(err);
      }
    });

    it('rejects non-http(s) protocols even when allowPrivateBaseUrl is true', async () => {
      try {
        await assertSafeBaseUrl('file:///etc/passwd', true);
        fail('Expected ApiException');
      } catch (err) {
        expectForbidden(err);
      }
    });

    it.each([
      'https://user:pass@api.example.com/v1',
      'https://user@api.example.com/v1',
      'https://:pass@api.example.com/v1',
      'https://@api.example.com/v1',
    ])('rejects URL with userinfo: %s', async (url) => {
      try {
        await assertSafeBaseUrl(url, false);
        fail('Expected ApiException');
      } catch (err) {
        expectForbidden(err);
      }
    });

    it('rejects malformed URLs', async () => {
      try {
        await assertSafeBaseUrl('not-a-url', false);
        fail('Expected ApiException');
      } catch (err) {
        expectForbidden(err);
      }
    });
  });

  describe('DNS resolution checks', () => {
    it('allows a public hostname when dns.promises.lookup returns a public IP', async () => {
      lookupSpy.mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);

      const result = await assertSafeBaseUrl(
        'https://openrouter.ai/api/v1',
        false,
      );

      expect(result).toBe('https://openrouter.ai/api/v1');
      expect(lookupSpy).toHaveBeenCalledWith('openrouter.ai', { all: true });
    });

    it('rejects a hostname resolving to a private IP', async () => {
      lookupSpy.mockResolvedValue([{ address: '127.0.0.1', family: 4 }]);

      try {
        await assertSafeBaseUrl('https://internal.evil.example/v1', false);
        fail('Expected ApiException');
      } catch (err) {
        expectForbidden(err);
      }
    });

    it('rejects when any returned DNS record is private', async () => {
      lookupSpy.mockResolvedValue([
        { address: '93.184.216.34', family: 4 },
        { address: '10.0.0.5', family: 4 },
      ]);

      try {
        await assertSafeBaseUrl('https://dual.evil.example/v1', false);
        fail('Expected ApiException');
      } catch (err) {
        expectForbidden(err);
      }
    });

    it('rejects when DNS lookup fails', async () => {
      lookupSpy.mockRejectedValue(new Error('ENOTFOUND'));

      try {
        await assertSafeBaseUrl('https://nonexistent.invalid/v1', false);
        fail('Expected ApiException');
      } catch (err) {
        expectForbidden(err);
      }
    });
  });

  describe('BaseUrlGuard service with ConfigService', () => {
    it('allows http://localhost when LLM_ALLOW_PRIVATE_BASE_URL=true', async () => {
      const config = {
        get: jest.fn().mockReturnValue(true),
      } as unknown as ConfigService;
      const guard = new BaseUrlGuard(config);

      const url = await guard.assertSafe('http://127.0.0.1:11434/v1');
      expect(url).toBe('http://127.0.0.1:11434/v1');
    });

    it('blocks http://localhost when LLM_ALLOW_PRIVATE_BASE_URL=false', async () => {
      const config = {
        get: jest.fn().mockReturnValue(false),
      } as unknown as ConfigService;
      const guard = new BaseUrlGuard(config);

      try {
        await guard.assertSafe('http://127.0.0.1:11434/v1');
        fail('Expected ApiException');
      } catch (err) {
        expectForbidden(err);
      }
    });

    it('returns noRedirectFetch when LLM_ALLOW_PRIVATE_BASE_URL=true and a pinning fetch when false', async () => {
      const allowConfig = {
        get: jest.fn().mockReturnValue(true),
      } as unknown as ConfigService;
      const allowGuard = new BaseUrlGuard(allowConfig);
      expect(allowGuard.getFetch()).toBe(noRedirectFetch);

      const strictConfig = {
        get: jest.fn().mockReturnValue(false),
      } as unknown as ConfigService;
      const strictGuard = new BaseUrlGuard(strictConfig);
      expect(strictGuard.getFetch()).not.toBe(noRedirectFetch);
      await strictGuard.onModuleDestroy();
    });
  });

  describe('connect-time DNS rebinding protection (createSsrfSafeLookup)', () => {
    it('allows public single and all-records lookups', (done) => {
      const mockLookup = jest.fn(
        (
          _host: string,
          opts: dns.LookupOptions,
          cb: (...args: unknown[]) => void,
        ) => {
          if (opts.all) {
            cb(null, [{ address: '93.184.216.34', family: 4 }]);
          } else {
            cb(null, '93.184.216.34', 4);
          }
        },
      ) as unknown as typeof dns.lookup;

      const safeLookup = createSsrfSafeLookup(mockLookup);
      safeLookup('openrouter.ai', { all: false }, (err, address, family) => {
        expect(err).toBeNull();
        expect(address).toBe('93.184.216.34');
        expect(family).toBe(4);

        safeLookup('openrouter.ai', { all: true }, (errAll, list) => {
          expect(errAll).toBeNull();
          expect(list).toEqual([{ address: '93.184.216.34', family: 4 }]);
          done();
        });
      });
    });

    it('rejects private IP at connect time even if initial check passed (DNS rebinding)', (done) => {
      const mockLookup = jest.fn(
        (
          _host: string,
          opts: dns.LookupOptions,
          cb: (...args: unknown[]) => void,
        ) => {
          if (opts.all) {
            cb(null, [
              { address: '93.184.216.34', family: 4 },
              { address: '169.254.169.254', family: 4 },
            ]);
          } else {
            cb(null, '127.0.0.1', 4);
          }
        },
      ) as unknown as typeof dns.lookup;

      const safeLookup = createSsrfSafeLookup(mockLookup);
      safeLookup('rebind.evil', { all: false }, (err) => {
        expectForbidden(err);

        safeLookup('rebind.evil', { all: true }, (errAll) => {
          expectForbidden(errAll);
          done();
        });
      });
    });
  });
});

// Custom matcher helper without extra deps
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace jest {
    interface Matchers<R> {
      toSatisfy(predicate: (value: unknown) => boolean): R;
    }
  }
}

expect.extend({
  toSatisfy(received: unknown, predicate: (value: unknown) => boolean) {
    try {
      const pass = predicate(received);
      return {
        pass,
        message: () => 'Expected value to satisfy predicate',
      };
    } catch (error) {
      return {
        pass: false,
        message: () => (error instanceof Error ? error.message : String(error)),
      };
    }
  },
});
