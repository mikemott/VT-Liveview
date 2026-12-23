import { describe, expect, it } from 'vitest';
import { CORRIDORS } from '../../data/corridors';
import {
  buildCorridorReport,
  corridorPath,
  mentionsRoute,
  projectOntoPath,
  townPoint,
  type CorridorSources,
} from '../corridors';
import type { RoadWeatherStation } from '../../services/roadWeatherApi';
import type { TrafficCamera } from '../../services/cameraApi';
import type { HighwaySign } from '../../services/highwaySignApi';
import type { TravelIncident } from '../../services/travelApi';
import type { AlertFeature } from '../../types/detailPanel';

const corridor = (id: string) => CORRIDORS.find((c) => c.id === id)!;

const station = (over: Partial<RoadWeatherStation>): RoadWeatherStation => ({
  id: over.name ?? 'x',
  name: 'X',
  lat: 0,
  lng: 0,
  roadway: 'I-89',
  direction: 'North',
  location: null,
  surface: null,
  pavementTempC: -1,
  airTempC: -3,
  dewPointC: -5,
  friction: 0.38,
  precip: null,
  observedAt: null,
  ...over,
});
const camera = (
  id: string,
  lat: number,
  lng: number,
  roadway: string,
  online = true,
): TrafficCamera => ({
  id,
  name: id,
  lat,
  lng,
  roadway,
  direction: 'North',
  online,
});
const sign = (
  name: string,
  lat: number,
  lng: number,
  roadway: string,
  pages: string[][],
): HighwaySign => ({
  id: name,
  name,
  lat,
  lng,
  roadway,
  direction: 'North',
  pages,
  postedAt: null,
});
const incident = (
  over: Partial<TravelIncident> & { type: TravelIncident['type'] },
): TravelIncident =>
  ({
    id: over.title ?? 'i',
    title: 'Something',
    description: '',
    location: { lat: 0, lng: 0 },
    geometry: null,
    severity: 'MODERATE',
    startTime: null,
    endTime: null,
    source: 'VT 511',
    roadName: 'I-89 in Williston',
    affectedLanes: null,
    ...over,
  }) as TravelIncident;
const empty: CorridorSources = {
  alerts: [],
  roadWeather: [],
  cameras: [],
  signs: [],
  incidents: [],
};

describe('corridor list', () => {
  it('names only towns that exist, with a forecast town on the way', () => {
    for (const c of CORRIDORS) {
      expect(
        c.via.filter((t) => !townPoint(t)),
        c.id,
      ).toEqual([]);
      expect(c.via, c.id).toContain(c.forecastTown);
      expect(corridorPath(c).length, c.id).toBeGreaterThanOrEqual(2);
    }
    expect(new Set(CORRIDORS.map((c) => c.id)).size).toBe(CORRIDORS.length);
  });
});

describe('route matching', () => {
  it('finds a route named on a sign', () => {
    expect(mentionsRoute('-TRUCKS- VT RT 9 WEST / CHAIN UP REQUIRED', 'VT-9')).toBe(true);
    expect(mentionsRoute('-TRUCKS- VERMONT ROUTE 9 / CHAIN UP REQUIRED', 'VT-9')).toBe(true);
    expect(mentionsRoute('I-89 SB / CLOSED / EXIT 5', 'I-89')).toBe(true);
    expect(mentionsRoute('EXIT 9 / 2 MILES', 'VT-9')).toBe(false);
    expect(mentionsRoute('VT-108 NOTCH RD CLOSED', 'VT-100')).toBe(false);
    expect(mentionsRoute('ROUTE 91', 'VT-9')).toBe(false);
  });

  it('measures distance from the path and progress along it', () => {
    const path = corridorPath(corridor('i89-burlington-montpelier'));
    const waterbury = projectOntoPath([44.338, -72.756], path);
    expect(waterbury.distanceMi).toBeLessThan(5);
    const richmond = projectOntoPath([44.4, -72.99], path);
    expect(richmond.alongMi).toBeLessThan(waterbury.alongMi);
    expect(projectOntoPath([43.0, -73.1], path).distanceMi).toBeGreaterThan(50);
  });
});

describe('buildCorridorReport', () => {
  const i89 = corridor('i89-burlington-montpelier');

  it('collects stations on the route along the way, coldest and lowest grip first', () => {
    const r = buildCorridorReport(i89, {
      ...empty,
      roadWeather: [
        station({ name: 'I-89 BOLTON', lat: 44.3795, lng: -72.9119, pavementTempC: -1.5 }),
        station({
          name: 'I-89 WILLISTON',
          lat: 44.4338,
          lng: -73.0629,
          pavementTempC: -1.4,
          friction: 0.13,
        }),
        station({ name: 'US-2 CABOT', roadway: 'US-2', lat: 44.39, lng: -72.31 }), // other route
        station({ name: 'I-89 BROOKFIELD', lat: 44.03, lng: -72.6, pavementTempC: -5 }), // other stretch
      ],
    });
    expect(r.stations.map((s) => s.name)).toEqual(['I-89 WILLISTON', 'I-89 BOLTON']);
    expect(r.coldest?.name).toBe('I-89 BOLTON');
    expect(r.lowestGrip?.name).toBe('I-89 WILLISTON');
    expect(r.status).toEqual({
      tone: 'bad',
      headline: 'Very poor grip measured at I-89 WILLISTON',
      reasons: ['Pavement at or below freezing at 1 of 2 stations'],
    });
  });

  it('counts a sign elsewhere that names the route, once per message', () => {
    const vt9 = corridor('vt9-brattleboro-bennington');
    const chains = [
      ['-TRUCKS-', 'VT RT 9', 'WEST'],
      ['CHAIN', 'UP', 'REQUIRED'],
    ];
    const r = buildCorridorReport(vt9, {
      ...empty,
      roadWeather: [
        station({
          name: 'VT-9 SEARSBURG',
          roadway: 'VT-9',
          lat: 42.87,
          lng: -72.93,
          friction: 0.38,
        }),
      ],
      signs: [
        sign('I-91 SB MM 12.2 - Brattleboro', 42.86, -72.58, 'I-91', chains),
        sign('VT-9 WB - Brattleboro', 42.85, -72.6, 'VT-9', chains),
        sign('I-89 Williston', 44.43, -73.06, 'I-89', chains), // far away
      ],
    });
    expect(r.signs.map((s) => s.name)).toHaveLength(2);
    expect(r.status.tone).toBe('bad');
    expect(r.status.headline).toBe('Highway message: -TRUCKS- VT RT 9 WEST / CHAIN UP REQUIRED');
    expect(r.status.reasons).toEqual(['Pavement at or below freezing at 1 of 1 station']);
  });

  it('does not turn a Notch Road message posted on I-89 into a corridor warning', () => {
    const result = buildCorridorReport(i89, {
      ...empty,
      signs: [
        sign('I-89 Richmond', 44.4, -72.99, 'I-89', [
          ['VT-108 NOTCH RD CLOSED'],
          ['FOR THE SEASON'],
        ]),
        sign('I-89 Williston', 44.43, -73.06, 'I-89', [['VT-108'], ['CHAIN UP REQUIRED']]),
      ],
    });
    expect(result.signs).toHaveLength(2);
    expect(result.status).toEqual({
      tone: 'ok',
      headline: 'No problems reported right now',
      reasons: [],
    });
  });

  it('reports closures, collisions and alerts covering the towns', () => {
    const alert: AlertFeature = {
      type: 'Feature',
      properties: {
        id: 'a',
        event: 'Winter Weather Advisory',
        severity: 'Moderate',
      } as AlertFeature['properties'],
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-73.2, 44.2],
            [-72.4, 44.2],
            [-72.4, 44.6],
            [-73.2, 44.6],
            [-73.2, 44.2],
          ],
        ],
      },
    };
    const r = buildCorridorReport(i89, {
      ...empty,
      alerts: [alert],
      incidents: [
        incident({
          type: 'ACCIDENT',
          title: 'Crash I-89 NB',
          location: { lat: 44.36, lng: -72.8 },
          roadName: 'I-89 in Waterbury',
        }),
        incident({
          type: 'CONSTRUCTION',
          title: 'Paving VT-100',
          location: { lat: 44.36, lng: -72.75 },
          roadName: 'VT-100 in Waterbury',
        }),
        incident({
          type: 'CONSTRUCTION',
          title: 'Exit 14 lane closures',
          location: { lat: 44.47, lng: -73.18 },
          roadName: 'I-89 in South Burlington',
        }),
      ],
    });
    expect(r.incidents.map((i) => i.title)).toEqual(['Exit 14 lane closures', 'Crash I-89 NB']);
    expect(r.status).toEqual({
      tone: 'bad',
      headline: 'Collision reported: Crash I-89 NB',
      reasons: ['Winter Weather Advisory', '1 construction or lane-closure report'],
    });
  });

  it('spreads up to four camera sites along the road, online only', () => {
    const cams = [
      camera('a', 44.45, -73.15, 'I-89'),
      camera('b', 44.43, -73.06, 'I-89'),
      camera('c', 44.4, -72.99, 'I-89'),
      camera('d', 44.38, -72.91, 'I-89'),
      camera('e', 44.34, -72.75, 'I-89'),
      camera('f', 44.3, -72.62, 'I-89'),
      camera('off', 44.35, -72.8, 'I-89', false),
      camera('vt100', 44.36, -72.75, 'VT-100'),
    ];
    const r = buildCorridorReport(i89, { ...empty, cameras: cams });
    expect(r.cameras.map((c) => c.camera.id)).toHaveLength(4);
    expect(r.cameras[0]!.camera.id).toBe('a');
    expect(r.cameras[3]!.camera.id).toBe('f');
    expect(r.cameras.map((c) => c.camera.id)).not.toContain('off');
  });

  it("doesn't let routine work outrank the weather", () => {
    const r = buildCorridorReport(i89, {
      ...empty,
      roadWeather: [
        station({ name: 'I-89 BOLTON', lat: 44.3795, lng: -72.9119, pavementTempC: -2 }),
      ],
      signs: [
        sign('I-89 NB Richmond', 44.4, -72.99, 'I-89', [
          ['ROADS MAY BE SLIPPERY'],
          ['WATCH YOUR SPEED'],
        ]),
      ],
      incidents: [
        incident({
          type: 'CONSTRUCTION',
          title: 'Exit 14 lane closures',
          location: { lat: 44.47, lng: -73.18 },
          roadName: 'I-89 in South Burlington',
        }),
      ],
    });
    expect(r.status).toEqual({
      tone: 'warn',
      headline: 'Highway message: ROADS MAY BE SLIPPERY / WATCH YOUR SPEED',
      reasons: [
        'Pavement at or below freezing at 1 of 1 station',
        '1 construction or lane-closure report',
      ],
    });
    const onlyWork = buildCorridorReport(i89, { ...empty, incidents: r.incidents });
    expect(onlyWork.status).toEqual({
      tone: 'ok',
      headline: 'No problems reported right now',
      reasons: ['1 construction or lane-closure report'],
    });
  });

  it("puts what's posted and measured on the road ahead of an area-wide statement", () => {
    const statement: AlertFeature = {
      type: 'Feature',
      properties: {
        id: 's',
        event: 'Special Weather Statement',
        severity: 'Moderate',
      } as AlertFeature['properties'],
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-73.5, 42.7],
            [-71.4, 42.7],
            [-71.4, 45.1],
            [-73.5, 45.1],
            [-73.5, 42.7],
          ],
        ],
      },
    };
    const slush = [['SLUSH AND SNOW'], ['TAKE IT SLOW']];
    const r = buildCorridorReport(i89, {
      ...empty,
      alerts: [statement],
      roadWeather: [
        station({ name: 'I-89 WILLISTON', lat: 44.4338, lng: -73.0629, pavementTempC: -7 }),
      ],
      signs: [
        sign('I-89 NB MM 81.3 - Williston', 44.43, -73.06, 'I-89', slush),
        sign('I-89 NB MM 77.45 - Richmond', 44.4, -72.99, 'I-89', slush),
      ],
    });
    expect(r.status).toEqual({
      tone: 'warn',
      headline: 'Highway message: SLUSH AND SNOW / TAKE IT SLOW',
      reasons: ['Pavement at or below freezing at 1 of 1 station', 'Special Weather Statement'],
    });
  });

  it('says nothing is reported, and which feeds are missing', () => {
    const r = buildCorridorReport(i89, empty);
    expect(r.status).toEqual({
      tone: 'ok',
      headline: 'No problems reported right now',
      reasons: [],
    });
    expect(r.unavailable).toEqual(['road temperatures', 'cameras']);
    expect(r.forecastPoint).toEqual({ lat: townPoint('Bolton')![0], lng: townPoint('Bolton')![1] });
  });

  it('deduplicates identical VT 511 incidents on the same stretch', () => {
    const first = incident({
      id: 'vt511-incident-1',
      type: 'CONSTRUCTION',
      title: 'Exit 14 lane closures',
      location: { lat: 44.47, lng: -73.18 },
      roadName: 'I-89 in South Burlington',
    });
    const duplicate = incident({
      id: 'vt511-closure-1',
      type: 'CONSTRUCTION',
      title: 'Exit 14 lane closures',
      description: 'Exit 14 lane closures with schedule.',
      location: { lat: 44.47, lng: -73.18 },
      roadName: 'I-89 in South Burlington',
    });
    const r = buildCorridorReport(i89, { ...empty, incidents: [first, duplicate] });
    expect(r.incidents).toHaveLength(1);
    expect(r.incidents[0]?.id).toBe('vt511-closure-1');
  });
});
