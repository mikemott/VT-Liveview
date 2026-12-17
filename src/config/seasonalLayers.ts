import { ComponentType } from 'react';
import { Mountain, IceCream } from 'lucide-react';
import type { MapLibreMap } from '../types';
import type { LayerStyleKey } from './layers';
// LakeConditionsLayer will be added in future phases (will need Waves icon)

/**
 * Seasonal Layer System Configuration
 *
 * This file defines all seasonal map layers and their visibility rules.
 * Layers with a `season` property auto-show during their defined months.
 *
 * Adding a new seasonal layer:
 * 1. Define the layer config below
 * 2. Add it to SEASONAL_LAYERS (and its colour/icon to src/config/layers.ts)
 */

// =============================================================================
// Types
// =============================================================================

export interface SeasonConfig {
  months: number[]; // 1-12 (January = 1, December = 12)
  label: string; // Human-readable season name
}

export interface LayerProps {
  map: MapLibreMap | null;
  visible: boolean;
}

export interface LayerConfig {
  id: string;
  label: string;
  icon: ComponentType<{ size?: number; strokeWidth?: number }>;
  season?: SeasonConfig; // undefined = always available
}

// =============================================================================
// Layer Definitions
// =============================================================================

export const SEASONAL_LAYERS: LayerConfig[] = [
  {
    id: 'skiResorts',
    label: 'Ski Resorts',
    icon: Mountain,
    season: {
      months: [11, 12, 1, 2, 3], // November - March
      label: 'Ski Season',
    },
  },
  {
    id: 'creemeeStands',
    label: 'Creemee Stands',
    icon: IceCream,
    season: {
      months: [4, 5, 6, 7, 8, 9], // April - September
      label: 'Creemee Season',
    },
  },
  // Uncomment when LakeConditionsLayer is implemented (future)
  // {
  //   id: 'lakeConditions',
  //   label: 'Lake Conditions',
  //   icon: Waves,
  //   season: {
  //     months: [6, 7, 8],  // June - August
  //     label: 'Lake Season'
  //   },
  // },
];

/**
 * Core (non-seasonal) layers - always available
 * These don't auto-show/hide based on dates
 */
export interface CoreLayerConfig {
  id: string;
  label: string;
  icon: ComponentType<{ size?: number; strokeWidth?: number }>;
}

// Core layers will be defined here as we refactor TravelLayer
// For now, weather stations remain in TravelLayer

// =============================================================================
// Chip seasons
// =============================================================================

const seasonMonths = (id: string): number[] =>
  SEASONAL_LAYERS.find((l) => l.id === id)?.season?.months ?? [];

/**
 * Months when a layer's chip belongs in the main chip list. Out of season, a
 * chip that's off moves into the collapsed "Out of season" group, so the list
 * leads with what matters this time of year. This only moves the chip: it
 * never turns a layer on or off. Layers not listed are in season all year.
 */
export const CHIP_SEASONS: Partial<Record<LayerStyleKey, number[]>> = {
  skiResorts: seasonMonths('skiResorts'),
  creemeeStands: seasonMonths('creemeeStands'),
  // FPR rates fire danger March 20 to November 30
  fireDanger: [3, 4, 5, 6, 7, 8, 9, 10, 11],
  // State park campgrounds open mid-May to mid-October
  campingSites: [5, 6, 7, 8, 9, 10],
  // Swimming and beach monitoring run late May to Labor Day
  beachSites: [5, 6, 7, 8, 9],
  // Notch and gap roads close for winter and reopen after mud season
  seasonalRoads: [10, 11, 12, 1, 2, 3, 4, 5],
  // VTrans plows from the first snow to the last
  plowTrucks: [11, 12, 1, 2, 3, 4],
};

/** Whether a layer's chip is in season in `month` (1-12) */
export function isChipInSeason(layer: LayerStyleKey, month: number): boolean {
  const months = CHIP_SEASONS[layer];
  return !months || months.includes(month);
}
