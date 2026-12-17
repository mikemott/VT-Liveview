import { describe, expect, it } from 'vitest';
import { nearbyCameras } from '../nearbyCameras';
import type { TrafficCamera } from '../../services/cameraApi';

const cam = (id: string, lat: number, lng: number, online = true, name = id): TrafficCamera => ({
  id,
  name,
  lat,
  lng,
  roadway: 'I-89',
  direction: 'North',
  online,
});

// Montpelier area
const HERE = { lat: 44.26, lng: -72.58 };
const CAMERAS = [
  cam('far', 44.9, -72.5), // ~44 mi
  cam('berlin-n', 44.212, -72.583, true, 'BERLIN I-89 North'),
  cam('berlin-s', 44.2122, -72.5831, true, 'BERLIN I-89 South'), // same pole as berlin-n
  cam('middlesex', 44.29, -72.67), // ~5 mi
  cam('offline', 44.261, -72.581, false), // closest, but no picture
  cam('barre', 44.2, -72.5), // ~5.6 mi
];

describe('nearbyCameras', () => {
  it('picks the two closest online sites, one entry per site, with its views', () => {
    const near = nearbyCameras(HERE.lat, HERE.lng, CAMERAS);
    expect(near.map((c) => c.camera.id)).toEqual(['berlin-n', 'middlesex']);
    expect(near[0]!.views.map((v) => v.label)).toEqual(['North', 'South']);
    expect(near[1]!.views).toEqual([]); // a single view: nothing to switch between
    expect(near[0]!.distanceMi).toBeCloseTo(3.3, 0);
  });

  it('leaves out cameras beyond the radius', () => {
    expect(nearbyCameras(45.0, -72.0, CAMERAS)).toEqual([]);
    expect(nearbyCameras(HERE.lat, HERE.lng, CAMERAS, { max: 5 }).map((c) => c.camera.id)).toEqual([
      'berlin-n',
      'middlesex',
      'barre',
    ]);
  });
});
