import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('New Hampshire drive places', () => {
  it('offers NH towns and cities without Vermont-only destinations', async () => {
    vi.stubEnv('VITE_LIVEVIEW_STATE', 'NH');
    vi.resetModules();
    const { DRIVE_PLACES, findDrivePlace, popularDrivePlaces, searchDrivePlaces } =
      await import('../drivePlaces');
    expect(DRIVE_PLACES).toHaveLength(235);
    expect(new Set(DRIVE_PLACES.map((place) => place.id)).size).toBe(DRIVE_PLACES.length);
    expect(findDrivePlace('town:concord')?.detail).toBe('Merrimack County');
    expect(findDrivePlace('town:burlington')).toBeUndefined();
    expect(searchDrivePlaces('manchester')[0]?.id).toBe('town:manchester');
    expect(popularDrivePlaces('winter').some((place) => place.id === 'town:concord')).toBe(true);
  });
});
