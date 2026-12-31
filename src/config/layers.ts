/**
 * Map layer registry (VTL-64): one label, icon and color per layer.
 *
 * Filter chips, map markers, line layers and search results all take their
 * color from here, so a chip always matches what it shows on the map.
 *
 * The palette was picked for distinctness (VTL-66): every pair is >= 17
 * CIEDE2000 apart as the full color (markers, lines, badges); selected chips
 * show a pale tint of it. White marker icons keep ~3:1 contrast or better. Change a color only after re-checking every
 * pair; layerPalette.test.ts enforces both.
 */
import type { CSSProperties } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  AlertOctagon,
  AlertTriangle,
  Ban,
  Car,
  Construction,
  Droplet,
  Flame,
  IceCream,
  MessageSquareWarning,
  Truck,
  Mountain,
  Ship,
  Snowflake,
  Star,
  Tent,
  Thermometer,
  ThermometerSnowflake,
  Video,
  Zap,
  ZapOff,
  Waves,
  Wind,
} from 'lucide-react';
import type { IncidentType } from '../types';
import { LIVEVIEW_STATE } from '../utils/constants';

export type LayerStyleKey =
  | 'weatherStations'
  | 'trafficFlow'
  | 'trafficCameras'
  | 'roadWeather'
  | 'highwaySigns'
  | 'plowTrucks'
  | 'airQuality'
  | 'riverGauges'
  | 'evChargers'
  | 'fireDanger'
  | 'powerOutages'
  | 'ferries'
  | 'seasonalRoads'
  | IncidentType
  | 'skiResorts'
  | 'stargazing'
  | 'creemeeStands'
  | 'campingSites'
  | 'beachSites';

export interface LayerStyle {
  /** Chip label */
  label: string;
  icon: LucideIcon;
  /** Marker fill / line / chip accent color */
  color: string;
  /**
   * Chip/text accent on dark backgrounds, for colors too deep to lift
   * automatically (they would wash out to the same grey). Markers keep `color`.
   */
  colorDark?: string;
  /**
   * Text/icon color on the pale tint (selected chip, marker), for colors too
   * light to darken automatically (bright yellow turns olive and too faint).
   * Must keep >= 4.5:1 on the tint; layerPalette.test.ts checks.
   */
  ink?: string;
  /** Chip tooltip */
  description?: string;
}

export const LAYER_STYLES: Record<LayerStyleKey, LayerStyle> = {
  // Weather & travel
  weatherStations: { label: 'Stations', icon: Thermometer, color: '#2563eb' },
  trafficFlow: { label: 'Traffic', icon: Car, color: '#65a30d' },
  trafficCameras: {
    label: 'Cameras',
    icon: Video,
    color: '#ffd000',
    colorDark: '#facc15',
    ink: '#806800',
  },
  roadWeather: {
    label: 'Road temps',
    icon: ThermometerSnowflake,
    color: '#334155',
    colorDark: '#94a3b8',
    description: `Pavement temperature and surface from ${LIVEVIEW_STATE === 'NH' ? 'New Hampshire' : 'VTrans'} road weather stations`,
  },
  highwaySigns: {
    label: 'Highway messages',
    icon: MessageSquareWarning,
    // Sign-board amber; the markers are drawn as small message boards
    color: '#995500',
    colorDark: '#f0b44c',
    description: `What ${LIVEVIEW_STATE === 'NH' ? 'New Hampshire' : 'VTrans'} highway message signs say: chain-up rules, low-grip warnings, closures`,
  },
  plowTrucks: {
    label: 'Plows',
    icon: Truck,
    // Olive in light mode (distinct from other layers); hi-vis lime in dark mode so plows never blend with yellow cameras
    color: '#666600',
    colorDark: '#a3e635',
    description:
      'VTrans plow trucks with a GPS transmitter, and where each has been in the last hour',
  },
  airQuality: {
    label: 'Air quality',
    icon: Wind,
    // Stone grey: markers are tinted by EPA category, this is only the ring (VTL-76)
    color: '#78716c',
    description: 'EPA AirNow air quality monitors (AQI)',
  },
  riverGauges: {
    label: 'River levels',
    icon: Droplet,
    // Periwinkle: the blues are taken (stations, ski, floods); flood stages tint the fill (VTL-81)
    color: '#8890b8',
    description: 'River and lake levels from NWS / USGS gauges, with flood stages',
  },
  evChargers: {
    label: 'EV chargers',
    icon: Zap,
    // Pink: the greens and blues are taken (VTL-81)
    color: '#e86890',
    ink: '#8a2347',
    description: 'Public EV charging: DC fast statewide, Level 2 when zoomed in (DOE AFDC)',
  },
  fireDanger: {
    label: 'Fire danger',
    icon: Flame,
    // Charred brown; the areas and markers take the NFDRS rating colors (VTL-81)
    color: '#482800',
    colorDark: '#d6a46b',
    description: 'Daily fire danger for Vermont’s five rating areas (Forests, Parks & Recreation)',
  },
  powerOutages: {
    label: 'Power outages',
    icon: ZapOff,
    // Blackout charcoal; town fills and markers take severity-stepped amber/red colors
    color: '#110000',
    colorDark: '#fbbf24',
    description:
      'Live electric outages across all 17 Vermont utilities (vtoutages.org) with GMP incident detail',
  },
  ferries: {
    label: 'Ferries',
    icon: Ship,
    // Deep navy; light periwinkle on dark backgrounds (VTL-81)
    color: '#100038',
    colorDark: '#a5b4fc',
    description: 'Lake Champlain ferry crossings and their seasons',
  },
  seasonalRoads: {
    label: 'Seasonal closures',
    icon: Snowflake,
    // Same red as Closures on purpose: both mean "road closed" (VTL-73)
    color: '#b91c1c',
    description: 'Notch, gap and toll roads that close for winter',
  },
  ACCIDENT: { label: 'Collisions', icon: AlertTriangle, color: '#5b21b6' },
  CONSTRUCTION: { label: 'Construction', icon: Construction, color: '#ea580c' },
  CLOSURE: { label: 'Closures', icon: Ban, color: '#b91c1c' },
  FLOODING: { label: 'Floods', icon: Waves, color: '#0d9488' },
  HAZARD: { label: 'Hazards', icon: AlertOctagon, color: '#ca8a04' },
  // Points of interest
  skiResorts: { label: 'Ski areas', icon: Mountain, color: '#0891b2' },
  stargazing: { label: 'Stargazing', icon: Star, color: '#a855f7' },
  creemeeStands: { label: 'Creemee stands', icon: IceCream, color: '#9d174d' },
  campingSites: { label: 'Camping', icon: Tent, color: '#15803d' },
  beachSites: { label: 'Beaches', icon: Waves, color: '#115e59' },
};

export const layerColor = (key: LayerStyleKey): string => LAYER_STYLES[key].color;

/** WCAG relative luminance of a #rrggbb color */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Text color for a label filled with `hex`: white or black, whichever has
 * more contrast. One of them always clears 4.5:1 (their ratios multiply to 21).
 */
export function textOn(hex: string): '#ffffff' | '#000000' {
  const l = relativeLuminance(hex);
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.05 ? '#ffffff' : '#000000';
}

/** `style` for an element whose CSS uses var(--layer-color). */
export function layerColorVars(key: LayerStyleKey): CSSProperties {
  const { color, colorDark, ink } = LAYER_STYLES[key];
  return {
    '--layer-color': color,
    ...(colorDark ? { '--layer-color-dark': colorDark } : {}),
    ...(ink ? { '--layer-ink': ink } : {}),
  } as CSSProperties;
}
