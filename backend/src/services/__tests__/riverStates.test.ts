import { describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '../../test/msw.js';
import { createRiverService, parseGauges, type RiverState } from '../rivers.js';

const NWPS = 'https://api.water.noaa.gov/nwps/v1/gauges';
const sample = {
  gauges: [
    {
      lid: 'NH001',
      name: 'Suncook River at Allenstown',
      state: { abbreviation: 'NH' },
      latitude: 43.1,
      longitude: -71.5,
    },
    {
      lid: 'NH002',
      name: 'Connecticut River at Dalton',
      state: { abbreviation: 'NH' },
      latitude: 44.4,
      longitude: -71.6,
    },
    {
      lid: 'VT001',
      name: 'Connecticut River at Norwich',
      state: { abbreviation: 'VT' },
      latitude: 43.7,
      longitude: -72.3,
    },
    {
      lid: 'VT002',
      name: 'Winooski River at Montpelier',
      state: { abbreviation: 'VT' },
      latitude: 44.2,
      longitude: -72.6,
    },
    {
      lid: 'ME001',
      name: 'Androscoggin River',
      state: { abbreviation: 'ME' },
      latitude: 44.4,
      longitude: -70.9,
    },
  ],
};

describe('state-scoped river gauges', () => {
  it('keeps NH and shared Connecticut River gauges, without unrelated neighboring gauges', () => {
    expect(parseGauges(sample, 'NH').map((g) => g.id)).toEqual(['NH002', 'VT001', 'NH001']);
    expect(parseGauges(sample).map((g) => g.id)).toEqual(['NH002', 'VT001', 'VT002']);
    expect(parseGauges(sample, 'NH')[0]).toMatchObject({
      category: 'unknown',
      observedAt: null,
      forecastCategory: null,
    });
  });

  it('uses the selected bounds and independent caches with explicit EPSG:4326', async () => {
    const xmins: string[] = [];
    server.use(
      http.get(NWPS, ({ request }) => {
        const q = new URL(request.url).searchParams;
        expect(q.get('srid')).toBe('EPSG_4326');
        xmins.push(q.get('bbox.xmin')!);
        return HttpResponse.json(sample);
      }),
    );
    const vt = createRiverService('test');
    const nh = createRiverService('test', Date.now, 'NH');
    expect((await vt.getGauges()).map((g) => g.id)).toContain('VT002');
    expect((await nh.getGauges()).map((g) => g.id)).toContain('NH001');
    await Promise.all([vt.getGauges(), nh.getGauges()]);
    expect(xmins).toEqual(['-73.5', '-72.6']);
  });

  it('rejects unrecognized states rather than defaulting silently', () => {
    expect(() => createRiverService('test', Date.now, 'XX' as RiverState)).toThrow(
      'Unsupported river state',
    );
    expect(() => parseGauges(sample, 'XX' as RiverState)).toThrow('Unsupported river state');
  });
});
