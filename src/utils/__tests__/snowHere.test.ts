import { describe, expect, it } from 'vitest';
import type { SnowReport } from '../../services/snowApi';
import { describeDepth, nearestSnowReports } from '../snowHere';

const report = (over: Partial<SnowReport>): SnowReport => ({
  place: 'Williston',
  county: 'Chittenden',
  state: 'VT',
  lat: 44.4367,
  lng: -73.07155,
  amount: 2.3,
  kind: '24h',
  source: 'COCORAHS',
  observedAt: '2026-12-21T12:00:00.000Z',
  ...over,
});

// Essex Junction
const HERE = { lat: 44.53, lng: -73.1 };

describe('nearestSnowReports', () => {
  it('keeps the newest report per spot, nearest first, within 10 miles', () => {
    const near = nearestSnowReports(
      [
        report({}),
        report({ amount: 3.1, kind: 'storm', observedAt: '2026-12-21T15:00:00.000Z' }),
        report({ place: '', lat: 44.627, lng: -73.041, amount: 3.6 }),
        report({ place: 'Far away', lat: 45.0, lng: -72.0 }),
      ],
      HERE.lat,
      HERE.lng,
    );
    expect(near.map((n) => [n.place, n.report.amount])).toEqual([
      ['Williston', 3.1],
      ['Westford', 3.6],
    ]);
    expect(near[0]!.distanceMi).toBeLessThan(near[1]!.distanceMi);
  });

  it('shows at most three', () => {
    const many = [0, 1, 2, 3, 4].map((i) => report({ lat: 44.53 + i * 0.01 }));
    expect(nearestSnowReports(many, HERE.lat, HERE.lng)).toHaveLength(3);
  });
});

describe('describeDepth', () => {
  it('rounds to the inch and names trace and none', () => {
    expect(describeDepth(6.7)).toBe('About 7″');
    expect(describeDepth(0.5)).toBe('A trace');
    expect(describeDepth(0)).toBe('None');
  });
});
