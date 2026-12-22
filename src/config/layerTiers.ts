/**
 * Layer hierarchy: how much room each layer gets, most important first.
 *
 *   1  Now         Is it safe to go out or drive?
 *   2  Travel      How do I get there?
 *   3  Conditions  What's the environment doing?
 *   4  Places      Where should I go?
 *
 * A place in season moves up one tier (ski in winter, beaches in summer). The
 * tier orders the chips; the map side (stacking, compact markers, notable
 * features) builds on it next.
 */
import type { LayerStyleKey } from './layers';
import { CHIP_SEASONS, isChipInSeason } from './seasonalLayers';

export type LayerTier = 1 | 2 | 3 | 4;

export const LAYER_TIERS: Partial<Record<LayerStyleKey, LayerTier>> = {
  weatherStations: 1,
  powerOutages: 1,
  trafficFlow: 1,
  roadWeather: 1,
  ACCIDENT: 1,
  CLOSURE: 1,
  FLOODING: 1,
  HAZARD: 1,
  trafficCameras: 2,
  highwaySigns: 2,
  seasonalRoads: 2,
  plowTrucks: 2,
  CONSTRUCTION: 2,
  ferries: 2,
  evChargers: 2,
  riverGauges: 3,
  airQuality: 3,
  fireDanger: 3,
  skiResorts: 4,
  stargazing: 4,
  creemeeStands: 4,
  campingSites: 4,
  beachSites: 4,
};

/** A layer's tier in `month` (1-12); layers not ranked count as tier 4 */
export function layerTier(layer: LayerStyleKey, month: number): LayerTier {
  const base = LAYER_TIERS[layer] ?? 4;
  if (base === 4 && CHIP_SEASONS[layer] && isChipInSeason(layer, month)) return 3;
  return base;
}

/** Sorts by tier, keeping the given order within a tier */
export function byTier<T>(items: T[], tierOf: (item: T) => number): T[] {
  return items
    .map((item, i) => ({ item, i, tier: tierOf(item) }))
    .sort((a, b) => a.tier - b.tier || a.i - b.i)
    .map(({ item }) => item);
}
