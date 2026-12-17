import { describe, expect, it } from 'vitest';
import type { DetailPanelContent } from '../../types';
import { panelPoint } from '../panelPoint';

const content = (c: unknown) => c as DetailPanelContent;

describe('panelPoint', () => {
  it('reads each shape the layers use', () => {
    expect(panelPoint(content({ type: 'river', data: { lat: 44.5, lng: -73.1 } }))).toEqual([
      -73.1, 44.5,
    ]);
    expect(
      panelPoint(content({ type: 'ski', data: { latitude: 44.5, longitude: -72.8 } })),
    ).toEqual([-72.8, 44.5]);
    expect(
      panelPoint(content({ type: 'station', data: { location: { lat: 44, lng: -72 } } })),
    ).toEqual([-72, 44]);
    expect(
      panelPoint(content({ type: 'fireDanger', data: { labelLat: 43, labelLng: -73 } })),
    ).toEqual([-73, 43]);
    expect(panelPoint(content({ type: 'darkSky', data: { coordinates: [-71.9, 44.9] } }))).toEqual([
      -71.9, 44.9,
    ]);
    expect(
      panelPoint(content({ type: 'location', coordinates: { lat: 44.2, lng: -72.6 } })),
    ).toEqual([-72.6, 44.2]);
  });

  it('has no point for areas and routes, or for nothing', () => {
    expect(panelPoint(content({ type: 'alert', data: {} }))).toBeNull();
    expect(panelPoint(content({ type: 'corridorList' }))).toBeNull();
    expect(panelPoint(null)).toBeNull();
  });
});
