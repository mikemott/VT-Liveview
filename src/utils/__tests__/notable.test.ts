import { describe, expect, it } from 'vitest';
import type { RiverGauge } from '../../services/riverApi';
import type { AirQualityMonitor } from '../../services/airQualityApi';
import type { FireDangerArea } from '../../services/fireDangerApi';
import type { RoadWeatherStation } from '../../services/roadWeatherApi';
import type { TravelIncident } from '../../services/travelApi';
import {
  airSeverity,
  fireSeverity,
  incidentSeverity,
  riverSeverity,
  roadWeatherSeverity,
  signSeverity,
} from '../notable';

const NOW = new Date('2026-12-17T17:00:00Z');
const FRESH = '2026-12-17T16:30:00Z';
const OLD = '2026-12-15T16:30:00Z';

describe('notable rules', () => {
  it('rivers: the worse of now and forecast', () => {
    const g = (category: string, forecastCategory: string | null) =>
      ({ category, forecastCategory }) as unknown as RiverGauge;
    expect(riverSeverity(g('no_flooding', null))).toBe(0);
    expect(riverSeverity(g('action', null))).toBe(1);
    expect(riverSeverity(g('action', 'minor'))).toBe(2);
    expect(riverSeverity(g('major', 'minor'))).toBe(4);
  });

  it('air: from unhealthy for sensitive groups up, only with a current reading', () => {
    const m = (category: number, observedAt = FRESH) =>
      ({ category, observedAt }) as unknown as AirQualityMonitor;
    expect(airSeverity(m(2), NOW)).toBe(0);
    expect(airSeverity(m(3), NOW)).toBe(1);
    expect(airSeverity(m(4), NOW)).toBe(2);
    expect(airSeverity(m(6), NOW)).toBe(4);
    expect(airSeverity(m(5, OLD), NOW)).toBe(0);
  });

  it('fire: high and up, only while the rating is current', () => {
    const a = (rating: number | null) => ({ rating }) as unknown as FireDangerArea;
    expect(fireSeverity(a(2), { updatedAt: FRESH }, NOW)).toBe(0);
    expect(fireSeverity(a(3), { updatedAt: FRESH }, NOW)).toBe(1);
    expect(fireSeverity(a(5), { updatedAt: FRESH }, NOW)).toBe(3);
    expect(fireSeverity(a(null), { updatedAt: FRESH }, NOW)).toBe(0);
    expect(fireSeverity(a(5), { updatedAt: null }, NOW)).toBe(0);
  });

  it('road weather: a measured hazard on a current reading', () => {
    const s = (friction: number) =>
      ({
        surface: 'Unknown',
        pavementTempC: -3,
        friction,
        precip: null,
        observedAt: new Date().toISOString(),
      }) as unknown as RoadWeatherStation;
    expect(roadWeatherSeverity(s(0.2))).toBe(3);
    expect(roadWeatherSeverity(s(0.7))).toBe(0);
  });

  it('signs: chains, then closures, then winter warnings', () => {
    const sign = (...lines: string[]) => ({ pages: [lines] });
    expect(signSeverity(sign('CHAINS REQUIRED', 'VT 9'))).toBe(3);
    expect(signSeverity(sign('RAMP CLOSED'))).toBe(2);
    expect(signSeverity(sign('SLUSH AND SNOW', 'TAKE IT SLOW'))).toBe(1);
    expect(signSeverity(sign('BUCKLE UP'))).toBe(0);
  });

  it('incidents: flooding, collisions and full closures; not construction', () => {
    const i = (type: string, title = '') =>
      ({ type, title, description: '', affectedLanes: null }) as unknown as TravelIncident;
    expect(incidentSeverity(i('FLOODING'))).toBe(3);
    expect(incidentSeverity(i('ACCIDENT'))).toBe(2);
    expect(incidentSeverity(i('CLOSURE', 'Road closed'))).toBe(2);
    expect(incidentSeverity(i('CONSTRUCTION'))).toBe(0);
  });
});
