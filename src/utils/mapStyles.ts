/**
 * Map Styles Configuration
 * Generates MapLibre styles with Protomaps hosted tiles
 * Includes sunrise/sunset calculation for auto dark mode
 */

import { layers, LIGHT, DARK, type Flavor } from '@protomaps/basemaps';
import type {
  ExpressionSpecification,
  LayerSpecification,
  SourceSpecification,
  StyleSpecification,
} from 'maplibre-gl';
import { LIVEVIEW_STATE, VERMONT } from './constants';
import { VERMONT_OUTLINE } from '../data/vermontOutline';
import { NEW_HAMPSHIRE_OUTLINE } from '../data/newHampshireOutline';
import { getMapSeason, type MapSeason } from '../config/seasons';
import { calculateSunTimes } from './time';

const THEME_STORAGE_KEY = 'vtl:theme';

/** Read a user-chosen theme shared with the server-rendered subpages, or null */
export function readSavedTheme(): boolean | null {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
  } catch {
    // Private browsing or unavailable storage
  }
  return null;
}

/** Persist a manual light/dark choice so subpages match the live map */
export function saveTheme(isDark: boolean): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
  } catch {
    // Private browsing or unavailable storage
  }
}

// =============================================================================
// Types
// =============================================================================

/** Theme change callback */
type ThemeChangeCallback = (isDark: boolean) => void;

// =============================================================================
// Vermont border (VTL-69)
// =============================================================================

export const VERMONT_BORDER_SOURCE = 'vermont-border';

/**
 * The state outline and a mask covering everything outside it. Part of the
 * base style, so it survives theme swaps and always sits under the app's own
 * layers (alerts, radar, roads and markers are added on top).
 */
export function vermontBorderSource(
  outline: [number, number][][] = VERMONT_OUTLINE,
): SourceSpecification {
  const world: [number, number][] = [
    [-180, -85],
    [180, -85],
    [180, 85],
    [-180, 85],
    [-180, -85],
  ];
  return {
    type: 'geojson',
    data: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { kind: 'outside' },
          // Vermont punched out of a world-sized polygon
          geometry: { type: 'Polygon', coordinates: [world, ...outline] },
        },
        {
          type: 'Feature',
          properties: { kind: 'vermont' },
          geometry: {
            type: 'MultiPolygon',
            coordinates: outline.map((ring) => [ring]),
          },
        },
      ],
    },
  };
}

export function vermontBorderLayers(isDark: boolean): LayerSpecification[] {
  /** Line width that grows as you zoom in */
  const width = (base: number): ExpressionSpecification => [
    'interpolate',
    ['linear'],
    ['zoom'],
    5,
    base,
    9,
    base * 1.5,
    13,
    base * 2.2,
  ];
  return [
    {
      // Neighboring states and Québec get a light wash, so Vermont stands out
      id: 'vermont-outside-dim',
      type: 'fill',
      source: VERMONT_BORDER_SOURCE,
      filter: ['==', ['get', 'kind'], 'outside'],
      paint: {
        'fill-color': isDark ? '#000000' : '#475569',
        'fill-opacity': isDark ? 0.32 : 0.14,
      },
    },
    {
      // Soft halo so the line reads over terrain, water and roads alike
      id: 'vermont-border-halo',
      type: 'line',
      source: VERMONT_BORDER_SOURCE,
      filter: ['==', ['get', 'kind'], 'vermont'],
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': isDark ? '#0b0f14' : '#ffffff',
        'line-opacity': 0.7,
        'line-width': width(4),
      },
    },
    {
      id: 'vermont-border',
      type: 'line',
      source: VERMONT_BORDER_SOURCE,
      filter: ['==', ['get', 'kind'], 'vermont'],
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': isDark ? '#cbd5e1' : '#334155',
        'line-opacity': 0.9,
        'line-width': width(1.5),
      },
    },
  ];
}

// =============================================================================
// Seasonal Basemap Palettes
// =============================================================================

type SeasonalFlavorOverride = Partial<Omit<Flavor, 'landcover'>> & {
  landcover?: Partial<Flavor['landcover']>;
};

/**
 * Seasonal light-mode landcover, vegetation and water palettes.
 * Kept desaturated so radar, traffic lines and NWS alerts always stay legible.
 */
const SEASONAL_LIGHT: Record<MapSeason, SeasonalFlavorOverride> = {
  winter: {
    background: '#dde3e8',
    earth: '#eceff2',
    park_a: '#d9e4e2',
    park_b: '#bfd3cf',
    wood_a: '#d4e0dc',
    wood_b: '#b8ccc6',
    scrub_a: '#d6e0e0',
    scrub_b: '#c0d0d0',
    sand: '#e6e8ea',
    beach: '#e8eaec',
    water: '#9ac4dc',
    buildings: '#cfd6dd',
    major_casing_early: '#ccd4dc',
    highway_casing_early: '#c4cdd6',
    roads_label_minor: '#6e7680',
    roads_label_major: '#5c646e',
    landcover: {
      grassland: 'rgba(232, 237, 240, 1)',
      barren: 'rgba(235, 235, 238, 1)',
      farmland: 'rgba(236, 239, 242, 1)',
      scrub: 'rgba(226, 232, 234, 1)',
      forest: 'rgba(216, 228, 224, 1)',
    },
  },
  spring: {
    earth: '#e8e6de',
    park_a: '#d2e0cf',
    park_b: '#aed0ad',
    wood_a: '#ceddc8',
    wood_b: '#b0cda8',
    scrub_a: '#d3dfd0',
    scrub_b: '#b4cfb2',
    water: '#8ec5d9',
    landcover: {
      grassland: 'rgba(220, 235, 210, 1)',
      farmland: 'rgba(229, 232, 214, 1)',
      scrub: 'rgba(226, 231, 212, 1)',
      forest: 'rgba(205, 226, 206, 1)',
    },
  },
  summer: {
    // Familiar warm vintage topographic summer feel, with softer lake blue
    water: '#8cc8dc',
  },
  fall: {
    earth: '#e7e1d5',
    park_a: '#e1d3b8',
    park_b: '#d3b68d',
    wood_a: '#dfd0b4',
    wood_b: '#cfa982',
    scrub_a: '#ded2bb',
    scrub_b: '#cfb998',
    water: '#8bb8cc',
    landcover: {
      grassland: 'rgba(232, 224, 198, 1)',
      farmland: 'rgba(234, 226, 204, 1)',
      scrub: 'rgba(229, 215, 192, 1)',
      forest: 'rgba(226, 213, 186, 1)',
    },
  },
};

/** Subtle seasonal undertones for dark mode while preserving high-contrast labels */
const SEASONAL_DARK: Record<MapSeason, SeasonalFlavorOverride> = {
  winter: {
    earth: '#1d2126',
    park_a: '#1d252b',
    park_b: '#1f2b32',
    wood_a: '#1f262b',
    wood_b: '#222b31',
    water: '#283645',
    landcover: {
      grassland: 'rgba(31, 37, 43, 1)',
      farmland: 'rgba(32, 37, 42, 1)',
      scrub: 'rgba(31, 37, 41, 1)',
      forest: 'rgba(29, 39, 44, 1)',
    },
  },
  spring: {
    earth: '#1e211f',
    park_a: '#1c2722',
    park_b: '#1a2d24',
    wood_a: '#1e2722',
    wood_b: '#1e2a23',
    water: '#2b3642',
    landcover: {
      grassland: 'rgba(31, 42, 33, 1)',
      farmland: 'rgba(33, 39, 32, 1)',
      forest: 'rgba(27, 43, 36, 1)',
    },
  },
  summer: {},
  fall: {
    earth: '#211f1d',
    park_a: '#28231d',
    park_b: '#2e261d',
    wood_a: '#27221c',
    wood_b: '#2c251d',
    water: '#2b3440',
    landcover: {
      grassland: 'rgba(40, 36, 29, 1)',
      farmland: 'rgba(41, 37, 30, 1)',
      scrub: 'rgba(42, 35, 28, 1)',
      forest: 'rgba(43, 35, 27, 1)',
    },
  },
};

function mergeFlavor(base: Flavor, override: SeasonalFlavorOverride): Flavor {
  const { landcover, ...rest } = override;
  return {
    ...base,
    ...rest,
    ...(base.landcover && landcover ? { landcover: { ...base.landcover, ...landcover } } : {}),
  };
}

// =============================================================================
// Map Style Generation
// =============================================================================

/**
 * Generate MapLibre style with Protomaps hosted tiles
 * @param isDark - Whether to use dark theme
 * @param season - Seasonal basemap palette (defaults to current Vermont season)
 * @returns Complete MapLibre style specification
 */
export function getMapStyle(
  isDark = false,
  season: MapSeason = getMapSeason(),
): StyleSpecification {
  const sourceName = 'protomaps';

  // Customize the theme - brighten labels in dark mode for better readability
  let theme: Flavor;
  if (isDark) {
    const darkBase: Flavor = {
      ...DARK,
      // Road labels - much brighter for readability
      roads_label_minor: '#c0c0c0', // Brighter gray for minor roads (was #525252)
      roads_label_major: '#e0e0e0', // Even brighter for major roads (was #666666)
      roads_label_minor_halo: '#1a1a1a', // Slightly lighter halo for contrast (was #1f1f1f)
      roads_label_major_halo: '#1a1a1a', // Slightly lighter halo for contrast (was #1f1f1f)
      // Place labels - also brighten for consistency
      city_label: '#d0d0d0', // Brighter for cities (was #7a7a7a)
      city_label_halo: '#1a1a1a', // Match other halos
      subplace_label: '#b0b0b0', // Brighter for towns (was #525252)
      subplace_label_halo: '#1a1a1a', // Match other halos
      state_label: '#909090', // Brighter for states (was #3d3d3d)
      state_label_halo: '#1a1a1a', // Match other halos
    };
    theme = mergeFlavor(darkBase, SEASONAL_DARK[season]);
  } else {
    theme = mergeFlavor(LIGHT, SEASONAL_LIGHT[season]);
  }

  // Get layers with the theme and language option
  // Note: lang parameter is REQUIRED for label layers to be generated
  const mapLayers = layers(sourceName, theme, { lang: 'en' });

  // Adjust zoom levels for road labels - show minor road names earlier
  const adjustedLayers = mapLayers.map((layer) => {
    if (layer.id === 'roads_labels_minor') {
      // Show minor road labels 2 zoom levels earlier (typically starts at ~15, now ~13)
      return {
        ...layer,
        minzoom: (layer.minzoom ?? 15) - 2,
      };
    }
    return layer;
  });

  // Get API key from environment variable
  const apiKey = import.meta.env.VITE_PROTOMAPS_API_KEY as string | undefined;

  if (!apiKey && import.meta.env.DEV) {
    console.error(
      'VITE_PROTOMAPS_API_KEY is not set. Get your free API key at https://protomaps.com/api',
    );
  }

  return {
    version: 8,
    glyphs: 'https://protomaps.github.io/basemaps-assets/fonts/{fontstack}/{range}.pbf',
    sprite: `https://protomaps.github.io/basemaps-assets/sprites/v4/${isDark ? 'dark' : 'light'}`,
    sources: {
      [sourceName]: {
        type: 'vector',
        url: `https://api.protomaps.com/tiles/v4.json?key=${apiKey ?? ''}`,
        attribution:
          '<a href="https://protomaps.com">Protomaps</a> | <a href="https://openstreetmap.org">© OpenStreetMap</a>',
      },
      [VERMONT_BORDER_SOURCE]: vermontBorderSource(
        LIVEVIEW_STATE === 'NH' ? NEW_HAMPSHIRE_OUTLINE : VERMONT_OUTLINE,
      ),
    },
    layers: [...adjustedLayers, ...vermontBorderLayers(isDark)],
  };
}

// =============================================================================
// Theme Detection
// =============================================================================

/**
 * Determine if it's night time based on actual sunrise/sunset for Vermont
 * @returns True if current time is before sunrise or after sunset
 */
export function isDarkMode(): boolean {
  // Vermont center coordinates
  const VT_LAT = VERMONT.lat;
  const VT_LNG = VERMONT.lng;

  const now = new Date();
  const { sunrise, sunset } = calculateSunTimes(VT_LAT, VT_LNG, now);

  // Dark mode if current time is before sunrise or after sunset
  return now < sunrise || now > sunset;
}

/**
 * Listen for system theme changes
 * @param callback - Function to call with isDark boolean when theme changes
 * @returns Cleanup function to remove listener
 */
export function onThemeChange(callback: ThemeChangeCallback): () => void {
  if (typeof window !== 'undefined' && window.matchMedia) {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent): void => {
      callback(e.matches);
    };
    mediaQuery.addEventListener('change', handler);
    return () => mediaQuery.removeEventListener('change', handler);
  }
  return () => {
    // No-op cleanup when matchMedia not available
  };
}
