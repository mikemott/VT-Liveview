import { describe, expect, it } from 'vitest';
import type { DriveRoute } from '../../services/routeApi';
import type { RoadWeatherStation } from '../../services/roadWeatherApi';
import type { TrafficCamera } from '../../services/cameraApi';
import type { HighwaySign } from '../../services/highwaySignApi';
import type { TravelIncident } from '../../services/travelApi';
import type { PlowTruck } from '../../services/plowApi';
import {
  buildDriveReport,
  formatDistance,
  formatDuration,
  type DriveSources,
} from '../driveReport';

const BTV_STOWE_ROUTE: DriveRoute = {
  distanceMi: 36.3,
  durationSec: 2940,
  trafficDelaySec: 0,
  points: [
    [44.4759, -73.2121], // Burlington
    [44.4054, -72.9935], // Richmond
    [44.3435, -72.7536], // Waterbury
    [44.4654, -72.6874], // Stowe Village
    [44.5303, -72.7817], // Stowe Mountain
  ],
};

const EMPTY_SOURCES: DriveSources = {
  alerts: [],
  roadWeather: [],
  cameras: [],
  signs: [],
  incidents: [],
  plows: [],
};

const makeStation = (overrides: Partial<RoadWeatherStation>): RoadWeatherStation => ({
  id: 'st-1',
  name: 'I-89 Richmond',
  lat: 44.406,
  lng: -72.994,
  roadway: 'I-89',
  direction: 'East',
  location: null,
  surface: 'Wet',
  pavementTempC: 2,
  airTempC: 3,
  dewPointC: 0,
  friction: 0.72,
  precip: null,
  observedAt: new Date().toISOString(),
  ...overrides,
});

const makeCamera = (overrides: Partial<TrafficCamera>): TrafficCamera => ({
  id: 'cam-1',
  name: 'I-89 Waterbury',
  lat: 44.344,
  lng: -72.754,
  roadway: 'I-89',
  direction: 'East',
  online: true,
  ...overrides,
});

describe('formatDuration & formatDistance', () => {
  it('formats minutes, hours, and miles cleanly', () => {
    expect(formatDuration(2940)).toBe('49 min');
    expect(formatDuration(3600)).toBe('1 hr');
    expect(formatDuration(4500)).toBe('1 hr 15 min');
    expect(formatDistance(36.3)).toBe('36.3 mi');
    expect(formatDistance(124.6)).toBe('125 mi');
  });
});

describe('buildDriveReport', () => {
  it('matches sensors, cameras, incidents, signs, and plows near the route in driving order', () => {
    const stWaterbury = makeStation({
      id: 'st-2',
      name: 'I-89 Waterbury',
      lat: 44.344,
      lng: -72.754,
      pavementTempC: -3.5,
      friction: 0.35,
    });
    const stRichmond = makeStation({
      id: 'st-1',
      name: 'I-89 Richmond',
      lat: 44.406,
      lng: -72.994,
      pavementTempC: 1.0,
    });
    const stFar = makeStation({
      id: 'st-far',
      name: 'I-91 Brattleboro',
      lat: 42.86,
      lng: -72.58,
      pavementTempC: -12,
    });
    const cam1 = makeCamera({ id: 'c1', name: 'Cam BTV', lat: 44.475, lng: -73.21 });
    const cam2 = makeCamera({ id: 'c2', name: 'Cam Stowe', lat: 44.466, lng: -72.688 });
    const camOffline = makeCamera({
      id: 'c3',
      name: 'Cam Offline',
      lat: 44.344,
      lng: -72.754,
      online: false,
    });
    const sign: HighwaySign = {
      id: 'sign-1',
      name: 'I-89 EB Richmond',
      lat: 44.405,
      lng: -72.993,
      roadway: 'I-89',
      direction: 'East',
      pages: [['WINTER DRIVING', 'CONDITIONS']],
      postedAt: null,
    };
    const incident: TravelIncident = {
      id: 'inc-1',
      type: 'ACCIDENT',
      title: 'Crash on I-89 EB near Waterbury',
      description: 'Right lane blocked',
      roadName: 'I-89',
      location: { lat: 44.344, lng: -72.754 },
      severity: 'MAJOR',
      geometry: null,
      startTime: new Date().toISOString(),
      endTime: null,
      source: 'VT 511',
      affectedLanes: 'Right lane closed',
    };
    const plow: PlowTruck = {
      id: 'plow-1',
      name: 'VTrans 412',
      heading: 90,
      lat: 44.406,
      lng: -72.99,
      reportedAt: new Date().toISOString(),
      trail: [],
    };

    const report = buildDriveReport(
      { ...BTV_STOWE_ROUTE, trafficDelaySec: 480 },
      {
        alerts: [],
        roadWeather: [stWaterbury, stFar, stRichmond],
        cameras: [cam2, camOffline, cam1],
        signs: [sign],
        incidents: [incident],
        plows: [plow],
      },
      new Date('2026-01-15T15:00:00Z'),
    );

    expect(report.stations.map((s) => s.id)).toEqual(['st-1', 'st-2']);
    expect(report.coldest?.id).toBe('st-2');
    expect(report.lowestGrip?.id).toBe('st-2');
    expect(report.cameras.map((c) => c.camera.id)).toEqual(['c1', 'c2']);
    expect(report.incidents).toHaveLength(1);
    expect(report.signs).toHaveLength(1);
    expect(report.plows).toHaveLength(1);
    expect(report.status.tone).toBe('bad');
    expect(report.status.headline).toContain('Collision reported');
    expect(report.status.reasons.some((r) => r.includes('+8 min traffic delay'))).toBe(true);
  });

  it('keeps every online route camera in order while limiting the preview to five', () => {
    const points = Array.from(
      { length: 8 },
      (_, i) => [44.4, -73.2 + i * 0.02] as [number, number],
    );
    const cameras = points.map(([lat, lng], i) => makeCamera({ id: `cam-${i}`, lat, lng }));
    const route = { ...BTV_STOWE_ROUTE, points };
    const report = buildDriveReport(route, { ...EMPTY_SOURCES, cameras: [...cameras].reverse() });
    expect(report.cameras).toHaveLength(5);
    expect(report.allCameras.map(({ camera }) => camera.id)).toEqual(cameras.map(({ id }) => id));

    const reversed = buildDriveReport(
      { ...route, points: [...points].reverse() },
      { ...EMPTY_SOURCES, cameras },
    );
    expect(reversed.allCameras.map(({ camera }) => camera.id)).toEqual(
      [...cameras].reverse().map(({ id }) => id),
    );
  });

  it('keeps the Notch Road closure sign on I-89 informational for St. Albans to Burlington', () => {
    const route: DriveRoute = {
      distanceMi: 29.8,
      durationSec: 2760,
      trafficDelaySec: 0,
      points: [
        [44.81, -73.08],
        [44.72, -73.11],
        [44.6, -73.17],
        [44.48, -73.21],
      ],
    };
    const notchSign: HighwaySign = {
      id: 'notch-on-i89',
      name: 'I-89 SB MM 114.9 - St Albans',
      lat: 44.81,
      lng: -73.08,
      roadway: 'I-89',
      direction: 'South',
      pages: [['VT-108 NOTCH RD CLOSED'], ['FOR THE SEASON']],
      postedAt: null,
    };
    const result = buildDriveReport(
      route,
      { ...EMPTY_SOURCES, signs: [notchSign] },
      new Date('2026-12-23T18:00:00Z'),
    );
    expect(result.signs).toEqual([notchSign]);
    expect(result.seasonalWarnings).toEqual([]);
    expect(result.status.tone).toBe('ok');
    expect(result.status.reasons).toEqual([]);
    const localSafety = { ...notchSign, id: 'ice', pages: [['ICY ROAD CONDITIONS']] };
    const warned = buildDriveReport(route, { ...EMPTY_SOURCES, signs: [notchSign, localSafety] });
    expect(warned.status.tone).toBe('warn');
    expect(warned.status.headline).toContain('ICY ROAD CONDITIONS');
    expect(warned.status.reasons.join(' ')).not.toContain('NOTCH RD');
  });

  it('flags when a route crosses a seasonally closed notch in winter', () => {
    const notchRoute: DriveRoute = {
      distanceMi: 12.1,
      durationSec: 1500,
      trafficDelaySec: 0,
      points: [
        [44.5303, -72.7817],
        [44.5555, -72.7956], // right on Smugglers' Notch VT-108
        [44.6448, -72.8268],
      ],
    };
    const report = buildDriveReport(notchRoute, EMPTY_SOURCES, new Date('2026-01-15T15:00:00Z'));
    expect(report.seasonalWarnings).toHaveLength(1);
    expect(report.seasonalWarnings[0]?.road.id).toBe('smugglers-notch');
    expect(report.status.tone).toBe('bad');
    expect(report.status.headline).toContain("Smugglers' Notch");
  });

  it('reports ok without claiming clear when feeds are quiet', () => {
    const report = buildDriveReport(
      BTV_STOWE_ROUTE,
      {
        ...EMPTY_SOURCES,
        roadWeather: [makeStation({})],
        cameras: [makeCamera({})],
      },
      new Date('2026-07-15T15:00:00Z'),
    );
    expect(report.status.tone).toBe('ok');
    expect(report.status.headline).toBe('No problems reported right now');
    expect(report.unavailable).toEqual([]);
  });
});
