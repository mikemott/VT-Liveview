import { describe, expect, it } from 'vitest';
import { describeIce, describeSnow, describeWinterOutlook } from '../winterOutlook';
import type { WinterOutlookData } from '../../services/graphqlClient';

// Burlington, Dec 16 2026 at 2 PM EST (the backend fixture's summary)
const STORM: WinterOutlookData = {
  hours: 24,
  snowIn: 1.4,
  iceIn: 0,
  snowStart: '2026-12-16T19:00:00.000Z',
  snowEnd: '2026-12-17T06:00:00.000Z',
  heaviestStart: '2026-12-16T19:00:00.000Z',
  heaviestEnd: '2026-12-17T00:00:00.000Z',
  minWindChillF: 15,
  maxGustMph: 36,
  updatedAt: '2026-12-16T18:35:58.000Z',
};
const NOW = Date.parse('2026-12-16T19:00:00Z');
const quiet = {
  ...STORM,
  snowIn: 0,
  snowStart: null,
  snowEnd: null,
  heaviestStart: null,
  heaviestEnd: null,
  minWindChillF: 30,
  maxGustMph: 12,
};

describe('winter outlook text', () => {
  it('rounds snow to the half inch and describes small amounts', () => {
    expect(describeSnow(0.3)).toBe('Under ½″ of snow');
    expect(describeSnow(1.37)).toBe('About 1.5″ of snow');
    expect(describeSnow(5.9)).toBe('About 6″ of snow');
    expect(describeIce(0.02)).toBe('A light glaze of ice');
    expect(describeIce(0.12)).toBe('About 0.12″ of ice');
  });

  it('describes a storm in Vermont time', () => {
    expect(describeWinterOutlook(STORM, NOW)).toEqual({
      headline: 'About 1.5″ of snow',
      details: ['heaviest 2 PM–7 PM', 'wind chill as low as 15°F', 'gusts to 36 mph'],
    });
  });

  it('says when snow starts later', () => {
    const later = {
      ...STORM,
      snowStart: '2026-12-16T23:00:00.000Z',
      heaviestStart: '2026-12-17T00:00:00.000Z',
      heaviestEnd: '2026-12-17T06:00:00.000Z',
    };
    expect(describeWinterOutlook(later, NOW)?.details.slice(0, 2)).toEqual([
      'starting 6 PM',
      'heaviest 7 PM–1 AM',
    ]);
  });

  it('joins snow and ice', () => {
    expect(describeWinterOutlook({ ...STORM, iceIn: 0.03 }, NOW)?.headline).toBe(
      'About 1.5″ of snow and a light glaze of ice',
    );
  });

  it('stays quiet on an ordinary day, and speaks up for bitter cold or strong wind alone', () => {
    expect(describeWinterOutlook(quiet, NOW)).toBeNull();
    expect(describeWinterOutlook({ ...quiet, minWindChillF: -12 }, NOW)).toEqual({
      headline: null,
      details: ['wind chill as low as -12°F'],
    });
    expect(describeWinterOutlook({ ...quiet, maxGustMph: 45 }, NOW)).toEqual({
      headline: null,
      details: ['gusts to 45 mph'],
    });
  });
});
