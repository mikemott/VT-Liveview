import { describe, expect, it } from 'vitest';
import { loadJson } from '../../__fixtures__/load.js';
import {
  parseDuration,
  parseValidTime,
  summarizeWinterOutlook,
  type GridpointProperties,
} from '../winterOutlook.js';

// Recorded for Burlington (BTV 89,56) on Dec 16 2026, during a Winter Weather Advisory
const grid = loadJson<{ properties: GridpointProperties }>('noaa/gridpoint.json').properties;
const AT_2PM = Date.parse('2026-12-16T19:00:00Z');

describe('ISO 8601 times', () => {
  it('parses NWS durations', () => {
    expect(parseDuration('PT6H')).toBe(6 * 3600_000);
    expect(parseDuration('P1D')).toBe(24 * 3600_000);
    expect(parseDuration('P1DT6H')).toBe(30 * 3600_000);
    expect(parseDuration('PT30M')).toBe(30 * 60_000);
    expect(parseDuration('P')).toBeNull();
    expect(parseDuration('6 hours')).toBeNull();
  });
  it('parses a validTime into a span', () => {
    expect(parseValidTime('2026-12-16T18:00:00+00:00/PT6H')).toEqual([
      Date.parse('2026-12-16T18:00:00Z'),
      Date.parse('2026-12-17T00:00:00Z'),
    ]);
    expect(parseValidTime('2026-12-16T18:00:00+00:00')).toBeNull();
    expect(parseValidTime('soon/PT1H')).toBeNull();
  });
});

describe('summarizeWinterOutlook', () => {
  it('sums the next 24 hours, prorating the block already under way', () => {
    // 35.56 mm in 18–00Z (5 of 6 hours left at 19Z) + 5.08 mm in 00–06Z = 34.7 mm
    expect(summarizeWinterOutlook(grid, AT_2PM)).toEqual({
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
    });
  });

  it('reports no snow once the storm has passed', () => {
    const later = summarizeWinterOutlook(grid, Date.parse('2026-12-17T12:00:00Z'));
    expect(later).toMatchObject({ snowIn: 0, snowStart: null, heaviestStart: null });
  });

  it('counts ice and ignores layers in unexpected units', () => {
    const icy: GridpointProperties = {
      iceAccumulation: {
        uom: 'wmoUnit:mm',
        values: [{ validTime: '2026-12-16T18:00:00+00:00/PT6H', value: 2.54 }],
      },
      snowfallAmount: {
        uom: 'wmoUnit:in', // not what NWS sends: not trusted
        values: [{ validTime: '2026-12-16T18:00:00+00:00/PT6H', value: 3 }],
      },
      windGust: {
        uom: 'wmoUnit:m_s-1',
        values: [{ validTime: '2026-12-16T18:00:00+00:00/PT6H', value: 20 }],
      },
    };
    expect(summarizeWinterOutlook(icy, Date.parse('2026-12-16T18:00:00Z'))).toMatchObject({
      iceIn: 0.1,
      snowIn: 0,
      maxGustMph: null,
      minWindChillF: null,
      updatedAt: null,
    });
  });

  it('skips null values and junk times', () => {
    const odd: GridpointProperties = {
      snowfallAmount: {
        uom: 'wmoUnit:mm',
        values: [
          { validTime: '2026-12-16T18:00:00+00:00/PT6H', value: null },
          { validTime: 'nope', value: 50 },
        ],
      },
    };
    expect(summarizeWinterOutlook(odd, AT_2PM).snowIn).toBe(0);
  });
});
