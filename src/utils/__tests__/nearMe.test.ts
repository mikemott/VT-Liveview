import { describe, expect, it } from 'vitest';
import { buildNearMe } from '../nearMe';
import {
  makeAlertFeature,
  makeRoadWeatherStation,
  makeVT511Incident,
} from '../../__fixtures__/components/data';
import type { HighwaySign } from '../../services/highwaySignApi';
import type { PlowTruck } from '../../services/plowApi';

// Montpelier, on I-89
const HERE = { lat: 44.2601, lng: -72.5754 };
const NOW = new Date('2026-12-21T15:00:00Z');
const minutesAgo = (m: number): string => new Date(NOW.getTime() - m * 60_000).toISOString();

const sign = (over: Partial<HighwaySign>): HighwaySign => ({
  id: 's1',
  name: 'I-89 NB Berlin',
  lat: 44.22,
  lng: -72.58,
  roadway: 'I-89',
  direction: 'NB',
  pages: [['SNOW SHOWERS', 'ROADS MAY BE SLIPPERY']],
  postedAt: null,
  ...over,
});
const plow = (over: Partial<PlowTruck>): PlowTruck => ({
  id: 'p1',
  name: '17917',
  heading: 90,
  lat: 44.27,
  lng: -72.6,
  reportedAt: minutesAgo(5),
  trail: [],
  ...over,
});
const box = {
  type: 'Polygon' as const,
  coordinates: [
    [
      [-72.7, 44.2],
      [-72.4, 44.2],
      [-72.4, 44.35],
      [-72.7, 44.35],
      [-72.7, 44.2],
    ],
  ],
};

const empty = { alerts: [], roadWeather: [], cameras: [], signs: [], incidents: [], plows: [] };

describe('buildNearMe', () => {
  it('names the town and finds the road pages through it, nearest first', () => {
    const near = buildNearMe(HERE.lat, HERE.lng, empty, NOW);
    expect(near.town?.name).toBe('Montpelier');
    expect(near.roads.map((r) => r.item.corridor.route)).toContain('I-89');
    expect(near.roads.length).toBeLessThanOrEqual(2);
    expect(near.roads[0]!.distanceMi).toBeLessThanOrEqual(near.roads.at(-1)!.distanceMi);
  });

  it('keeps alerts covering the point and the nearest station with a pavement reading', () => {
    const covering = { ...makeAlertFeature(), geometry: box };
    const elsewhere = makeAlertFeature();
    const near = buildNearMe(
      HERE.lat,
      HERE.lng,
      {
        ...empty,
        alerts: [covering, elsewhere],
        roadWeather: [
          makeRoadWeatherStation({ id: 'noread', lat: 44.26, lng: -72.57, pavementTempC: null }),
          makeRoadWeatherStation({ id: 'berlin' }),
          makeRoadWeatherStation({ id: 'far', lat: 45, lng: -72 }),
        ],
      },
      NOW,
    );
    expect(near.alerts).toEqual([covering]);
    expect(near.station?.item.id).toBe('berlin');
  });

  it('lists serious reports within 10 miles but roadwork only close by', () => {
    const crash = makeVT511Incident({
      id: 'crash',
      type: 'ACCIDENT',
      location: { lat: 44.35, lng: -72.6 },
    });
    const nearWork = makeVT511Incident({
      id: 'work',
      type: 'CONSTRUCTION',
      location: { lat: 44.27, lng: -72.58 },
    });
    const farWork = makeVT511Incident({
      id: 'far',
      type: 'CONSTRUCTION',
      location: { lat: 44.35, lng: -72.6 },
    });
    const near = buildNearMe(
      HERE.lat,
      HERE.lng,
      { ...empty, incidents: [farWork, nearWork, crash] },
      NOW,
    );
    expect(near.incidents.map((n) => n.item.id)).toEqual(['crash', 'work']);
  });

  it('keeps highway messages with text and plows that reported in the last 20 minutes', () => {
    const near = buildNearMe(
      HERE.lat,
      HERE.lng,
      {
        ...empty,
        signs: [sign({}), sign({ id: 'blank', pages: [] })],
        plows: [
          plow({}),
          plow({ id: 'parked', reportedAt: minutesAgo(45) }),
          plow({ id: 'far', lat: 45 }),
        ],
      },
      NOW,
    );
    expect(near.signs.map((s) => s.item.id)).toEqual(['s1']);
    expect(near.plows.map((p) => p.item.id)).toEqual(['p1']);
  });
});
