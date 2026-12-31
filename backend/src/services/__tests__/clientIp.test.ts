import { describe, expect, it } from 'vitest';
import { rateLimitClientIp } from '../clientIp.js';

describe('rate-limit client IP', () => {
  it('uses independent visitor addresses behind Cloudflare IPv4 and IPv6', () => {
    expect(rateLimitClientIp('104.16.1.2', '203.0.113.1', 'fallback')).toBe('203.0.113.1');
    expect(rateLimitClientIp('2606:4700::1111', '2001:db8::1', 'fallback')).toBe('2001:db8::1');
  });

  it('ignores spoofed or invalid visitor headers and falls back safely', () => {
    expect(rateLimitClientIp('198.51.100.5', '203.0.113.1', 'fallback')).toBe('198.51.100.5');
    expect(rateLimitClientIp('104.16.1.2', '203.0.113.1, 198.51.100.1', 'fallback')).toBe(
      '104.16.1.2',
    );
    expect(rateLimitClientIp('invalid', '203.0.113.1', 'fallback')).toBe('fallback');
  });
});
