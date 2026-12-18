import { describe, expect, it } from 'vitest';
import { headingName, minutesSinceReport, trailMiles } from '../plows';

describe('plow helpers', () => {
  it('names the heading', () => {
    expect(headingName(0)).toBe('north');
    expect(headingName(277)).toBe('west');
    expect(headingName(162)).toBe('south');
    expect(headingName(338)).toBe('north');
    expect(headingName(-45)).toBe('northwest');
    expect(headingName(null)).toBeNull();
  });

  it('counts minutes since the last report', () => {
    const now = new Date('2026-12-17T22:15:00Z');
    expect(minutesSinceReport({ reportedAt: '2026-12-17T22:09:11Z' }, now)).toBe(5);
    expect(minutesSinceReport({ reportedAt: 'nope' }, now)).toBe(Infinity);
  });

  it('measures the trail in miles', () => {
    // One minute of latitude is a nautical mile, 1.15 statute miles
    expect(
      trailMiles([
        [-72.5, 44],
        [-72.5, 44 + 1 / 60],
      ]),
    ).toBeCloseTo(1.15, 2);
    expect(trailMiles([[-72.5, 44]])).toBe(0);
  });
});
