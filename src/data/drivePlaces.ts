/**
 * Vermont places for "Check a drive": all 256 Vermont towns/cities, ski areas,
 * car ferries, seasonal notches/gaps, and key travel hubs (BTV Airport, White
 * River Junction, Bellows Falls, Jeffersonville).
 *
 * Built entirely from static in-bundle data — zero geocoding API calls.
 */
import { VT_COUNTIES, VT_TOWNS } from './vtTowns';
import { NH_TOWNS } from './nhTowns';
import { LIVEVIEW_STATE } from '../utils/constants';
import { SKI_AREAS } from './skiAreas';
import { FERRIES } from './ferries';
import { SEASONAL_ROADS } from './seasonalRoads';
import { roadCenter } from '../utils/seasonalRoads';
import type { MapSeason } from '../config/seasons';

export type DrivePlaceKind = 'town' | 'hub' | 'ski' | 'ferry' | 'notch';

export interface DrivePlace {
  /** Stable URL-safe id, e.g. "town:burlington", "ski:stowe", "hub:btv-airport" */
  id: string;
  /** Display name used in inputs and route headings */
  name: string;
  /** Compact label for popular quick-pick chips */
  shortName: string;
  /** Secondary context shown in autocomplete (e.g. "Chittenden County", "Ski area") */
  detail: string;
  kind: DrivePlaceKind;
  lat: number;
  lng: number;
  /** Extra search terms (e.g. "wrj", "st johnsbury", "btv") */
  aliases?: readonly string[];
  /** True for high-traffic places that get a gentle tie-breaker boost in autocomplete */
  popular?: boolean;
}

export interface DriveEndpoint {
  /** Place id (e.g. "town:burlington") or "my-location" / "pt:lat,lng" */
  id: string;
  name: string;
  lat: number;
  lng: number;
  /** Never persisted or shared in URLs when true */
  isUserLocation?: boolean;
}

/** Convert a display name like "Saint Johnsbury" → "saint-johnsbury". */
function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

const POPULAR_IDS = new Set([
  'town:burlington',
  'hub:btv-airport',
  'town:montpelier',
  'town:stowe',
  'ski:stowe',
  'ski:killington',
  'ski:jay-peak',
  'ski:sugarbush',
  'ski:okemo',
  'ski:mount-snow',
  'ski:stratton',
  'town:rutland-city',
  'town:brattleboro',
  'hub:white-river-junction',
  'town:middlebury',
  'town:saint-johnsbury',
  'town:bennington',
  'town:waterbury',
  'town:woodstock',
  'town:manchester',
  'town:barre-city',
  'town:newport-city',
  'town:saint-albans-city',
]);

const TOWN_NAMES_LOWER = new Set(VT_TOWNS.map((row) => row[0].toLowerCase()));

/** Well-known Vermont villages & travel hubs not listed as standalone towns in VT_TOWNS. */
const VT_HUBS: DrivePlace[] = [
  {
    id: 'hub:btv-airport',
    name: 'Burlington Airport (BTV)',
    shortName: 'BTV Airport',
    detail: 'South Burlington',
    kind: 'hub',
    lat: 44.4719,
    lng: -73.1533,
    aliases: ['btv', 'airport', 'patrick leahy', 'burlington international'],
    popular: true,
  },
  {
    id: 'hub:white-river-junction',
    name: 'White River Junction',
    shortName: 'White River Jct.',
    detail: 'Hartford · I-89 / I-91',
    kind: 'hub',
    lat: 43.6489,
    lng: -72.3193,
    aliases: ['wrj', 'white river jct', 'white river'],
    popular: true,
  },
  {
    id: 'hub:bellows-falls',
    name: 'Bellows Falls',
    shortName: 'Bellows Falls',
    detail: 'Rockingham · I-91',
    kind: 'hub',
    lat: 43.1334,
    lng: -72.4439,
    aliases: ['bf'],
  },
  {
    id: 'hub:jeffersonville',
    name: 'Jeffersonville',
    shortName: 'Jeffersonville',
    detail: 'Cambridge · VT-15 / VT-108',
    kind: 'hub',
    lat: 44.6448,
    lng: -72.8268,
    aliases: ['jeff', 'smuggs'],
  },
];

function buildTownPlaces(): DrivePlace[] {
  return VT_TOWNS.map(([name, countyIdx, lat, lng]) => {
    const id = `town:${slugify(name)}`;
    const county = VT_COUNTIES[countyIdx] ?? '';
    const aliases: string[] = [];
    // "Saint Johnsbury" → also match "St. Johnsbury" / "St Johnsbury"
    if (name.startsWith('Saint ')) {
      const rest = name.slice('Saint '.length);
      aliases.push(`St. ${rest}`, `St ${rest}`);
    }
    // "Rutland City" → also match "Rutland", "Barre City" → "Barre"
    if (name.endsWith(' City')) {
      aliases.push(name.slice(0, -' City'.length));
    }
    const shortName = name.startsWith('Saint ')
      ? `St. ${name.slice('Saint '.length).replace(/ City$/, '')}`
      : name.replace(/ City$/, '');
    return {
      id,
      name,
      shortName,
      detail: `${county} County`,
      kind: 'town' as const,
      lat,
      lng,
      ...(aliases.length > 0 ? { aliases } : {}),
      ...(POPULAR_IDS.has(id) ? { popular: true } : {}),
    };
  });
}

function buildSkiPlaces(): DrivePlace[] {
  return SKI_AREAS.map((area) => {
    const id = `ski:${area.id}`;
    // Disambiguate resorts that share a town's exact name (Stowe, Killington, Stratton)
    const collidesWithTown = TOWN_NAMES_LOWER.has(area.name.toLowerCase());
    const displayName = collidesWithTown ? `${area.name} (Ski area)` : area.name;
    const aliases = [area.name];
    if (area.id === 'smugglers-notch') aliases.push('smuggs');
    if (area.id === 'mad-river-glen') aliases.push('mrg');
    if (area.id === 'mount-snow') aliases.push('mt snow');
    return {
      id,
      name: displayName,
      shortName: area.name,
      detail: 'Ski area',
      kind: 'ski' as const,
      lat: area.lat,
      lng: area.lng,
      aliases,
      ...(POPULAR_IDS.has(id) ? { popular: true } : {}),
    };
  });
}

function buildFerryPlaces(): DrivePlace[] {
  // Car ferries are drivable endpoints; route[0] is the Vermont landing [lng, lat]
  return FERRIES.filter((f) => f.kind === 'car' && f.route.length > 0).map((ferry) => {
    const [lng, lat] = ferry.route[0]!;
    return {
      id: `ferry:${ferry.id}`,
      name: ferry.name,
      shortName: ferry.name,
      detail: ferry.between,
      kind: 'ferry' as const,
      lat,
      lng,
      aliases: [ferry.between],
    };
  });
}

function buildNotchPlaces(): DrivePlace[] {
  return SEASONAL_ROADS.map((road) => {
    const [lng, lat] = roadCenter(road);
    return {
      id: `notch:${road.id}`,
      name: road.name,
      shortName: road.name,
      detail: road.between,
      kind: 'notch' as const,
      lat,
      lng,
      aliases: [road.between],
    };
  });
}

const VERMONT_DRIVE_PLACES: readonly DrivePlace[] = [
  ...VT_HUBS,
  ...buildTownPlaces(),
  ...buildSkiPlaces(),
  ...buildFerryPlaces(),
  ...buildNotchPlaces(),
];

const NH_DRIVE_PLACES: readonly DrivePlace[] = NH_TOWNS.map(([name, county, lat, lng]) => ({
  id: `town:${slugify(name)}`,
  name,
  shortName: name,
  detail: `${county} County`,
  kind: 'town',
  lat,
  lng,
}));

export const DRIVE_PLACES = LIVEVIEW_STATE === 'NH' ? NH_DRIVE_PLACES : VERMONT_DRIVE_PLACES;

const PLACE_BY_ID = new Map(DRIVE_PLACES.map((p) => [p.id, p]));

/** Compact quick-pick lists shown before typing. */
const WINTER_QUICK_PICK_IDS = [
  'town:burlington',
  'town:montpelier',
  'ski:stowe',
  'ski:killington',
  'ski:sugarbush',
  'ski:jay-peak',
  'town:rutland-city',
  'town:brattleboro',
  'hub:white-river-junction',
  'hub:btv-airport',
] as const;

const GENERAL_QUICK_PICK_IDS = [
  'town:burlington',
  'town:montpelier',
  'town:stowe',
  'town:rutland-city',
  'town:brattleboro',
  'hub:white-river-junction',
  'town:middlebury',
  'town:saint-johnsbury',
  'town:bennington',
  'hub:btv-airport',
] as const;

export function popularDrivePlaces(season: MapSeason): DrivePlace[] {
  const ids =
    LIVEVIEW_STATE === 'NH'
      ? [
          'town:concord',
          'town:manchester',
          'town:nashua',
          'town:portsmouth',
          'town:dover',
          'town:keene',
          'town:lebanon',
          'town:conway',
          'town:berlin',
          'town:littleton',
        ]
      : season === 'winter'
        ? WINTER_QUICK_PICK_IDS
        : GENERAL_QUICK_PICK_IDS;
  return ids.map((id) => PLACE_BY_ID.get(id)).filter((p): p is DrivePlace => p !== undefined);
}

/** Look up a static Vermont place by its stable id (e.g. "town:burlington", "ski:stowe"). */
export function findDrivePlace(id: string): DrivePlace | undefined {
  return PLACE_BY_ID.get(id);
}

export function endpointFromPlace(place: DrivePlace): DriveEndpoint {
  return {
    id: place.id,
    name: place.name,
    lat: place.lat,
    lng: place.lng,
  };
}

/** Normalize punctuation and case for tolerant matching ("St. Johnsbury" ↔ "st johnsbury"). */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/['’.]/g, '')
    .replace(/[-–—/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const KIND_PRIORITY: Record<DrivePlaceKind, number> = {
  town: 0,
  hub: 1,
  ski: 2,
  notch: 3,
  ferry: 4,
};

/**
 * Rank Vermont places against a typed query.
 * Returns up to `limit` matches ordered by relevance (exact/prefix > word-start >
 * substring > alias/detail, with popular hubs breaking ties).
 */
export function searchDrivePlaces(query: string, limit = 8): DrivePlace[] {
  const q = normalize(query);
  if (!q) return [];

  const scored: { place: DrivePlace; rank: number }[] = [];
  for (const place of DRIVE_PLACES) {
    const name = normalize(place.name);
    const shortName = normalize(place.shortName);
    const aliases = (place.aliases ?? []).map(normalize);
    const detail = normalize(place.detail);

    let rank = Infinity;
    if (name === q || shortName === q || aliases.some((a) => a === q)) {
      rank = 0;
    } else if (name.startsWith(q) || shortName.startsWith(q)) {
      rank = 1;
    } else if (aliases.some((a) => a.startsWith(q))) {
      rank = 2;
    } else if (name.includes(` ${q}`) || aliases.some((a) => a.includes(` ${q}`))) {
      rank = 3;
    } else if (name.includes(q) || aliases.some((a) => a.includes(q))) {
      rank = 4;
    } else if (detail.startsWith(q) || detail.includes(` ${q}`)) {
      rank = 5;
    }

    if (rank < Infinity) {
      // Gently lift popular Vermont hubs ahead of tiny towns/gores at the same match tier
      const popularBoost = place.popular ? -0.4 : 0;
      const kindTie = KIND_PRIORITY[place.kind] * 0.01;
      scored.push({ place, rank: rank + popularBoost + kindTie });
    }
  }

  return scored
    .sort((a, b) => a.rank - b.rank || a.place.name.localeCompare(b.place.name))
    .slice(0, limit)
    .map((s) => s.place);
}
