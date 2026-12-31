/**
 * Seasonal basemap calendar for Vermont.
 *
 * Matches Vermont's real weather seasons rather than astronomical equinoxes:
 * Dec-Mar is snow/winter, Apr-May is mud season & green-up, Jun-Aug is summer,
 * and Sep-Nov is foliage & late autumn.
 */
import { LIVEVIEW_STATE } from '../utils/constants';

export type MapSeason = 'winter' | 'spring' | 'summer' | 'fall';

export const MAP_SEASONS: readonly MapSeason[] = ['winter', 'spring', 'summer', 'fall'];

/** Determine the current Vermont map season from a date (defaults to now). */
export function getMapSeason(date: Date = new Date()): MapSeason {
  const month = date.getMonth() + 1;
  if (month === 12 || month <= 3) return 'winter';
  if (month <= 5) return 'spring';
  if (month <= 8) return 'summer';
  return 'fall';
}

/**
 * Optional `?season=winter|spring|summer|fall` override for previewing seasonal
 * basemaps without changing the system clock.
 */
export function parseSeasonOverride(search: string): MapSeason | null {
  const raw = new URLSearchParams(search).get('season')?.trim().toLowerCase();
  return MAP_SEASONS.includes(raw as MapSeason) ? (raw as MapSeason) : null;
}

/** Active map & UI season from optional URL override or current Vermont date */
export function resolveActiveSeason(date: Date = new Date()): MapSeason {
  if (typeof window !== 'undefined') {
    const override = parseSeasonOverride(window.location.search);
    if (override) return override;
  }
  return getMapSeason(date);
}

/** Path to the matching seasonal vintage topographic logo SVG */
export function seasonalLogoSrc(season: MapSeason, isDark: boolean): string {
  if (LIVEVIEW_STATE === 'NH') {
    const winter = season === 'winter' ? '-winter' : '';
    return `/assets/nh-liveview${winter}-${isDark ? 'dark' : 'light'}.svg`;
  }
  return `/assets/vt-liveview-${season}-${isDark ? 'dark' : 'light'}.svg`;
}
