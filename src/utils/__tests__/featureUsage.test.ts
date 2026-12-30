import { describe, expect, it } from 'vitest';
import { isUsageEvent } from '../featureUsage';

describe('usage events', () => {
  it('allows only fixed event names, never route or camera details', () => {
    expect(isUsageEvent('drive_result')).toBe(true);
    expect(isUsageEvent('layer_trafficCameras')).toBe(true);
    expect(isUsageEvent('drive_result/Burlington')).toBe(false);
    expect(isUsageEvent('camera_open?camera=1')).toBe(false);
    expect(isUsageEvent('layer_unknown')).toBe(false);
  });
});
