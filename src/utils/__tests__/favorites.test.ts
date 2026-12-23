import { describe, expect, it } from 'vitest';
import { endpointFromPlace, findDrivePlace } from '../../data/drivePlaces';
import { favoriteForContent, parseFavorites, updateFavorites, type Favorite } from '../favorites';

const from = endpointFromPlace(findDrivePlace('town:burlington')!);
const to = endpointFromPlace(findDrivePlace('town:montpelier')!);

describe('favorites', () => {
  it('saves and removes named drives without conflating reverse directions', () => {
    const drive = favoriteForContent({ type: 'drive', from, to }, [])!;
    const reverse = favoriteForContent({ type: 'drive', from: to, to: from }, [])!;
    const list = updateFavorites(updateFavorites([], drive), reverse);
    expect(list).toEqual([drive, reverse]);
    expect(updateFavorites(list, drive)).toEqual([reverse]);
  });

  it('does not save incomplete, arbitrary or current-location drives', () => {
    expect(favoriteForContent({ type: 'drive', from }, [])).toBeNull();
    expect(
      favoriteForContent({ type: 'drive', from: { ...from, isUserLocation: true }, to }, []),
    ).toBeNull();
    expect(
      favoriteForContent({ type: 'drive', from: { ...from, id: 'pt:44,-73' }, to }, []),
    ).toBeNull();
  });

  it('restores valid entries and ignores malformed or duplicate data', () => {
    const camera: Favorite = { kind: 'camera', id: 'camera:123', name: 'I-89' };
    const town: Favorite = { kind: 'town', id: 'town:Burlington', name: 'Burlington' };
    expect(parseFavorites(JSON.stringify([null, camera, camera, town, { kind: 'drive' }]))).toEqual(
      [camera, town],
    );
    expect(parseFavorites('invalid')).toEqual([]);
    expect(parseFavorites(null)).toEqual([]);
  });

  it('only saves a location when it exactly matches a known town center', () => {
    const town = {
      id: 'town:Burlington',
      kind: 'town' as const,
      name: 'Burlington',
      lat: 44,
      lng: -73,
    };
    expect(
      favoriteForContent({ type: 'location', coordinates: { lat: 44, lng: -73 } }, [town]),
    ).toEqual({
      kind: 'town',
      id: town.id,
      name: town.name,
    });
    expect(
      favoriteForContent({ type: 'location', coordinates: { lat: 44.01, lng: -73 } }, [town]),
    ).toBeNull();
  });
});
