import { describe, expect, it } from 'vitest';
import type { TownOutage } from '../../services/powerOutageApi';
import { preferredOutageTown } from '../powerOutages';

function town(name: string, customersOut: number): TownOutage {
  return {
    code: name,
    name,
    customersOut,
    totalCustomers: null,
    affectedPercent: null,
    utilities: [],
  };
}

describe('outage notification relevance', () => {
  const towns = [town('Rutland', 500), town('Burlington', 50), town('South Burlington', 110)];

  it('prioritizes the largest affected town in the current viewport', () => {
    expect(
      preferredOutageTown(towns, { west: -73.4, east: -73.05, south: 44.35, north: 44.6 })?.name,
    ).toBe('South Burlington');
  });

  it('falls back to the statewide leader without a local match or location', () => {
    expect(preferredOutageTown(towns)?.name).toBe('Rutland');
    expect(preferredOutageTown(towns, { west: -72, east: -71, south: 44, north: 45 })?.name).toBe(
      'Rutland',
    );
    expect(preferredOutageTown([town('Burlington', 0)])).toBeUndefined();
  });
});
