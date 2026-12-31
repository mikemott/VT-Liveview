import { afterEach, expect, it, vi } from 'vitest';
import { cachedLoader } from '../c2c.js';

afterEach(() => vi.useRealTimers());

it('does not silently return an expired value when stale fallback is disabled', async () => {
  vi.useFakeTimers();
  const load = vi
    .fn()
    .mockResolvedValueOnce('fresh')
    .mockRejectedValueOnce(new Error('upstream unavailable'));
  const cache = cachedLoader(1000, load, false);
  await expect(cache.get()).resolves.toBe('fresh');
  vi.advanceTimersByTime(1001);
  await expect(cache.get()).rejects.toThrow('upstream unavailable');
});
