import { describe, expect, it } from 'vitest';
import { routeSignRisk } from '../highwaySigns';

describe('routeSignRisk', () => {
  const sign = (roadway: string | null, text: string) => ({ roadway, pages: [[text]] });
  it('does not infer route closures from a roadside sign location', () => {
    expect(routeSignRisk(sign('I-89', 'VT-108 NOTCH RD CLOSED FOR THE SEASON'))).toBeNull();
    expect(routeSignRisk(sign('I-89', 'I-89 CLOSED AHEAD'))).toBeNull();
    expect(routeSignRisk(sign('I-89', 'RAMP CLOSED DUE TO SNOW'))).toBeNull();
  });
  it('preserves general driving warnings but checks explicitly named roads', () => {
    expect(routeSignRisk(sign('I-89', 'ICY SPOTS'))).toBe('warn');
    expect(routeSignRisk(sign('I-89', 'POOR VISIBILITY'))).toBe('warn');
    expect(routeSignRisk(sign('I-89', 'VT-108 CHAIN UP REQUIRED'))).toBeNull();
    expect(routeSignRisk(sign('I-91', 'VT RT 9 CHAIN UP REQUIRED'), 'VT-9')).toBe('bad');
    expect(routeSignRisk(sign('I-89', 'INTERSTATE 89 FREEZING RAIN'))).toBe('warn');
    expect(routeSignRisk(sign('US-7', 'VT-7 CHAIN UP REQUIRED'))).toBeNull();
  });
});
