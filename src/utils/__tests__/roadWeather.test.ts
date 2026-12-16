import { describe, expect, it } from 'vitest';
import {
  cToF,
  describeFriction,
  describeRoadRisk,
  getRoadRisk,
  headlineTempF,
} from '../roadWeather';

describe('road weather presentation', () => {
  it('converts °C to whole °F', () => {
    expect(cToF(0)).toBe(32);
    expect(cToF(16.8)).toBe(62);
    expect(cToF(-1.5)).toBe(29);
  });

  it('prefers pavement temperature, falls back to air', () => {
    expect(headlineTempF({ pavementTempC: 0, airTempC: 5 })).toEqual({
      value: 32,
      kind: 'pavement',
    });
    expect(headlineTempF({ pavementTempC: null, airTempC: 5 })).toEqual({ value: 41, kind: 'air' });
    expect(headlineTempF({ pavementTempC: null, airTempC: null })).toBeNull();
  });

  it('ranks risk: reported ice/snow, then pavement temperature', () => {
    expect(getRoadRisk({ surface: 'Ice Warning', pavementTempC: 3 })).toBe('hazard');
    expect(getRoadRisk({ surface: 'Snow/Ice', pavementTempC: null })).toBe('hazard');
    expect(getRoadRisk({ surface: 'Wet', pavementTempC: -0.5 })).toBe('freezing');
    expect(getRoadRisk({ surface: 'Dry', pavementTempC: 1.5 })).toBe('nearFreezing'); // 35 °F
    expect(getRoadRisk({ surface: 'Dry', pavementTempC: 10 })).toBe('ok');
    expect(getRoadRisk({ surface: null, pavementTempC: null })).toBe('unknown');
  });

  it('flags very poor measured grip as a hazard when the surface is unknown', () => {
    // US-4 Mendon Mountain, Dec 16 2026: surface "Unknown", 0.14 grip
    const mendon = { surface: null, pavementTempC: -2.2, friction: 0.14, precip: null };
    expect(getRoadRisk(mendon)).toBe('hazard');
    expect(describeRoadRisk(mendon)).toBe('Very poor grip measured');
    // The common snow reading (0.37–0.38) stays "freezing", not hazard
    expect(getRoadRisk({ surface: null, pavementTempC: -2, friction: 0.38, precip: 'Snow' })).toBe(
      'freezing',
    );
    // 0 is a sensorless record, not a reading
    expect(getRoadRisk({ surface: null, pavementTempC: 5, friction: 0, precip: null })).toBe('ok');
  });

  it('flags rain on frozen pavement as a hazard', () => {
    // US-2 Cabot, Dec 16 2026
    const cabot = { surface: null, pavementTempC: -1.6, friction: 0.38, precip: 'Rain' };
    expect(getRoadRisk(cabot)).toBe('hazard');
    expect(describeRoadRisk(cabot)).toBe('Rain on frozen pavement');
    expect(getRoadRisk({ surface: null, pavementTempC: 2, friction: 0.7, precip: 'Rain' })).toBe(
      'nearFreezing',
    );
  });

  it('names the reported surface first', () => {
    expect(describeRoadRisk({ surface: 'Ice Warning', pavementTempC: -3, friction: 0.1 })).toBe(
      'Slippery surface reported',
    );
    expect(describeRoadRisk({ surface: 'Dry', pavementTempC: 10 })).toBe('Above freezing');
  });

  it('describes friction', () => {
    expect(describeFriction(0.82)).toBe('good grip');
    expect(describeFriction(0.55)).toBe('fair grip');
    expect(describeFriction(0.31)).toBe('poor grip');
    expect(describeFriction(0.1)).toBe('very poor grip');
  });
});
