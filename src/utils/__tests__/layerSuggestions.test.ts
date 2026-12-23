import { describe, expect, it } from 'vitest';
import { makeRoadWeatherStation } from '../../__fixtures__/components/data';
import type { PlowTruck } from '../../services/plowApi';
import type { AirQualityMonitor } from '../../services/airQualityApi';
import type { FireDanger } from '../../services/fireDangerApi';
import { shouldLoadPlowSuggestions, suggestLayers } from '../layerSuggestions';

const winter = new Date('2026-12-23T15:00:00Z');
const summer = new Date('2026-07-23T15:00:00Z');
const empty = { roadWeather: [], plowTrucks: [], airMonitors: [], fireDanger: null };
const truck: PlowTruck = {
  id: '1',
  name: '1',
  heading: null,
  lat: 44,
  lng: -72,
  reportedAt: winter.toISOString(),
  trail: [
    [-72, 44],
    [-72, 44.01],
  ],
};
const monitor: AirQualityMonitor = {
  id: '1',
  name: 'Monitor',
  agency: null,
  lat: 44,
  lng: -72,
  aqi: 160,
  category: 4,
  pollutant: 'PM2.5',
  readings: [],
  observedAt: summer.toISOString(),
};
const fire: FireDanger = {
  notes: null,
  preparedness: null,
  updatedAt: summer.toISOString(),
  areas: [
    {
      id: '1',
      name: 'Area',
      description: '',
      rating: 4,
      labelLat: 44,
      labelLng: -72,
      geometry: { type: 'Polygon', coordinates: [] },
    },
  ],
};

describe('layer suggestions', () => {
  it('promotes cold or slippery pavement only when observations are fresh', () => {
    const cold = makeRoadWeatherStation({ observedAt: winter.toISOString() });
    expect(suggestLayers({ ...empty, roadWeather: [cold] }, winter).roadWeather).toMatch(
      /Freezing/,
    );
    expect(
      suggestLayers({ ...empty, roadWeather: [{ ...cold, surface: 'Ice' }] }, winter).roadWeather,
    ).toMatch(/Slippery/);
    for (const observedAt of [null, 'invalid', '2026-12-23T12:00:00Z', '2026-12-24T00:00:00Z']) {
      expect(suggestLayers({ ...empty, roadWeather: [{ ...cold, observedAt }] }, winter)).toEqual(
        {},
      );
    }
    expect(
      suggestLayers({ ...empty, roadWeather: [{ ...cold, pavementTempC: 1 }] }, winter),
    ).toEqual({});
  });

  it('promotes plows for fresh road weather reports of snow, even without truck telemetry', () => {
    const snow = makeRoadWeatherStation({ observedAt: winter.toISOString(), precip: 'Snow' });
    expect(suggestLayers({ ...empty, roadWeather: [snow] }, winter).plowTrucks).toMatch(/Snow/);
    expect(
      suggestLayers({ ...empty, roadWeather: [{ ...snow, observedAt: null }] }, winter).plowTrucks,
    ).toBeUndefined();
  });

  it('requires recent plow telemetry and meaningful travel, not just a truck in the feed', () => {
    expect(suggestLayers({ ...empty, plowTrucks: [truck] }, winter).plowTrucks).toBeDefined();
    expect(
      suggestLayers(
        {
          ...empty,
          plowTrucks: [
            {
              ...truck,
              trail: [
                [-72, 44],
                [-72, 44.00001],
              ],
            },
          ],
        },
        winter,
      ),
    ).toEqual({});
    expect(
      suggestLayers(
        { ...empty, plowTrucks: [{ ...truck, reportedAt: '2026-12-23T14:00:00Z' }] },
        winter,
      ),
    ).toEqual({});
    expect(shouldLoadPlowSuggestions(winter)).toBe(true);
    expect(shouldLoadPlowSuggestions(summer)).toBe(false);
    expect(shouldLoadPlowSuggestions(summer, 'Slippery road conditions reported')).toBe(true);
  });

  it('suggests only unhealthy air and seasonal very high or extreme fire danger', () => {
    expect(suggestLayers({ ...empty, airMonitors: [monitor], fireDanger: fire }, summer)).toEqual({
      airQuality: 'Unhealthy air quality reported',
      fireDanger: 'Very high or extreme fire danger reported',
    });
    expect(
      suggestLayers(
        {
          ...empty,
          airMonitors: [{ ...monitor, category: 3 }],
          fireDanger: { ...fire, areas: fire.areas.map((a) => ({ ...a, rating: 3 })) },
        },
        summer,
      ),
    ).toEqual({});
    expect(suggestLayers({ ...empty, airMonitors: [monitor], fireDanger: fire }, winter)).toEqual(
      {},
    );
    expect(
      suggestLayers({ ...empty, fireDanger: { ...fire, updatedAt: winter.toISOString() } }, winter),
    ).toEqual({});
  });
});
