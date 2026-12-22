import { describe, expect, it } from 'vitest';
import {
  DRIVE_PLACES,
  findDrivePlace,
  popularDrivePlaces,
  searchDrivePlaces,
} from '../drivePlaces';

describe('drivePlaces', () => {
  it('includes all Vermont towns, ski areas, car ferries, notches, and key hubs with unique ids', () => {
    const ids = DRIVE_PLACES.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(findDrivePlace('town:burlington')?.name).toBe('Burlington');
    expect(findDrivePlace('ski:stowe')?.name).toBe('Stowe (Ski area)');
    expect(findDrivePlace('ski:jay-peak')?.name).toBe('Jay Peak');
    expect(findDrivePlace('hub:btv-airport')?.shortName).toBe('BTV Airport');
    expect(findDrivePlace('hub:white-river-junction')?.name).toBe('White River Junction');
    expect(findDrivePlace('ferry:grand-isle')?.kind).toBe('ferry');
    expect(findDrivePlace('notch:smugglers-notch')?.kind).toBe('notch');
  });

  it('ranks popular Vermont hubs ahead of tiny towns on prefix matches and supports aliases', () => {
    const bu = searchDrivePlaces('bu');
    expect(bu[0]?.id).toBe('town:burlington');

    const stj = searchDrivePlaces('st. johnsbury');
    expect(stj[0]?.id).toBe('town:saint-johnsbury');

    const wrj = searchDrivePlaces('wrj');
    expect(wrj[0]?.id).toBe('hub:white-river-junction');

    const btv = searchDrivePlaces('btv');
    expect(btv[0]?.id).toBe('hub:btv-airport');

    const mrg = searchDrivePlaces('mrg');
    expect(mrg[0]?.id).toBe('ski:mad-river-glen');
  });

  it('surfaces ski areas in winter popular picks and towns year-round', () => {
    const winter = popularDrivePlaces('winter');
    const summer = popularDrivePlaces('summer');
    expect(winter.some((p) => p.id === 'ski:stowe')).toBe(true);
    expect(winter.some((p) => p.id === 'ski:killington')).toBe(true);
    expect(summer.some((p) => p.id === 'town:burlington')).toBe(true);
    expect(summer.some((p) => p.id === 'town:middlebury')).toBe(true);
  });
});
