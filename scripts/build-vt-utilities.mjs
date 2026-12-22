#!/usr/bin/env node
/**
 * Regenerate src/data/vtUtilities.ts from VCGI's Electric Utility Franchise Areas
 * service (Vermont Department of Public Service).
 *
 *   node scripts/build-vt-utilities.mjs
 *
 * Needs network access to maps.vcgi.vermont.gov. Service territories rarely
 * change, so this is run by hand and committed.
 */
import { writeFileSync } from 'node:fs';

const SERVICE =
  'https://maps.vcgi.vermont.gov/arcgis/rest/services/PSD_services/OPENDATA_PSD_LAYERS_SP_NOCACHE_v1/MapServer/40';

/**
 * Maps VCGI's COMPANYNAM to vtoutages.org utility code + verified public outage
 * reporting links and 24/7 outage phone numbers.
 */
const UTILITY_META = {
  'Green Mountain Power': {
    code: 'gmp',
    shortName: 'GMP',
    outageUrl: 'https://greenmountainpower.com/outages',
    phone: '888-835-4672',
  },
  'Vermont Electric Co-op': {
    code: 'vec',
    shortName: 'VEC',
    outageUrl: 'https://vermontelectric.coop/outages',
    phone: '800-832-2667',
  },
  'Burlington Electric Department': {
    code: 'bed',
    shortName: 'BED',
    outageUrl: 'https://www.burlingtonelectric.com/',
    phone: '802-865-7300',
  },
  'Washington Electric Co-op': {
    code: 'wec',
    shortName: 'WEC',
    outageUrl: 'https://www.washingtonelectric.coop/outage-center/',
    phone: '800-932-5245',
  },
  'Stowe Electric Department': {
    code: 'stowe',
    shortName: 'Stowe Electric',
    outageUrl: 'https://www.stoweelectric.com/outages',
    phone: '802-253-7215',
  },
  'Hardwick Electric Department': {
    code: 'hardwick',
    shortName: 'Hardwick Electric',
    outageUrl: 'https://hardwickelectric.com/',
    phone: '888-472-5201',
  },
  'Morrisville Water & Light Department': {
    code: 'morrisville',
    shortName: 'Morrisville W&L',
    outageUrl: 'https://www.mwlvt.com/',
    phone: '802-888-2162',
  },
  'Village of Lyndonville Electric Department': {
    code: 'lyndonville',
    shortName: 'Lyndonville Electric',
    outageUrl: 'https://www.lyndonelectric.com/services',
    phone: '802-626-3366',
  },
  'Village of Swanton Electric Department': {
    code: 'swanton',
    shortName: 'Swanton Electric',
    outageUrl: 'https://vtoutages.org/',
    phone: '802-868-3397',
  },
  'Village of Barton Electric Department': {
    code: 'barton',
    shortName: 'Barton Electric',
    outageUrl: 'https://vtoutages.org/',
    phone: '802-525-4747',
  },
  'Village of Enosburg Falls Water & Light Dept. Inc.': {
    code: 'enosburg',
    shortName: 'Enosburg Falls',
    outageUrl: 'https://vtoutages.org/',
    phone: '802-933-4443',
  },
  'Village of Hyde Park Electric Department': {
    code: 'hydepark',
    shortName: 'Hyde Park Electric',
    outageUrl: 'https://vtoutages.org/',
    phone: '802-888-2310',
  },
  'Village of Jacksonville Electric Company, Inc.': {
    code: 'jacksonville',
    shortName: 'Jacksonville Electric',
    outageUrl: 'https://vtoutages.org/',
    phone: '802-368-7010',
  },
  'Village of Johnson Water & LIght Department': {
    code: 'johnson',
    shortName: 'Johnson W&L',
    outageUrl: 'https://vtoutages.org/',
    phone: '802-635-2611',
  },
  'Village of Ludlow Electric Light Department': {
    code: 'ludlow',
    shortName: 'Ludlow Electric',
    outageUrl: 'https://vtoutages.org/',
    phone: '802-228-7766',
  },
  'Town of Northfield Electric Department': {
    code: 'northfield',
    shortName: 'Northfield Electric',
    outageUrl: 'https://vtoutages.org/',
    phone: '802-485-6004',
  },
  'Village of Orleans Electric Department': {
    code: 'orleans',
    shortName: 'Orleans Electric',
    outageUrl: 'https://vtoutages.org/',
    phone: '802-754-8584',
  },
};

const params = new URLSearchParams({
  where: '1=1',
  outFields: 'COMPANY,COMPANYNAM',
  returnGeometry: 'true',
  outSR: '4326',
  maxAllowableOffset: '0.0025',
  geometryPrecision: '4',
  f: 'geojson',
});

const res = await fetch(`${SERVICE}/query?${params}`, {
  headers: { 'User-Agent': 'VT-LiveView/1.0 (https://vtliveview.com)' },
});
if (!res.ok) throw new Error(`VCGI query failed: HTTP ${res.status}`);
const data = await res.json();
if (!Array.isArray(data.features) || data.features.length === 0) {
  throw new Error('VCGI utility franchise query returned no features');
}

const round = (n) => Math.round(n * 1e4) / 1e4;
const roundRing = (ring) => ring.map(([x, y]) => [round(x), round(y)]);

const items = data.features
  .map((f) => {
    const rawName = String(f.properties?.COMPANYNAM ?? '').trim();
    const meta = UTILITY_META[rawName];
    if (!meta) throw new Error(`Unmapped VCGI utility: ${rawName}`);
    // Fix VCGI typo ("LIght" -> "Light")
    const name = rawName.replace('LIght', 'Light');
    const g = f.geometry;
    let geometry;
    if (g?.type === 'Polygon') {
      geometry = { type: 'Polygon', coordinates: g.coordinates.map(roundRing) };
    } else if (g?.type === 'MultiPolygon') {
      geometry = {
        type: 'MultiPolygon',
        coordinates: g.coordinates.map((poly) => poly.map(roundRing)),
      };
    } else {
      throw new Error(`Unsupported geometry for ${rawName}: ${g?.type}`);
    }
    return {
      code: meta.code,
      name,
      shortName: meta.shortName,
      outageUrl: meta.outageUrl,
      phone: meta.phone,
      geometry,
    };
  })
  .sort((a, b) => a.name.localeCompare(b.name));

const out = `/**
 * Vermont's 17 regulated electric distribution utilities and their franchise
 * service territories, for "What's here?" and "Conditions near me".
 *
 * GENERATED by scripts/build-vt-utilities.mjs from VCGI / Vermont Dept. of
 * Public Service Electric Utility Franchise Areas
 * (${SERVICE}).
 * Do not edit by hand; re-run the script instead.
 */
import type { MultiPolygon, Polygon } from 'geojson';

export interface ElectricUtilityTerritory {
  /** Matches api.vtoutages.com utility code */
  code: string;
  name: string;
  shortName: string;
  /** Public outage page (or vtoutages.org when a municipal has no dedicated page) */
  outageUrl: string;
  /** Published outage reporting phone number */
  phone: string;
  geometry: Polygon | MultiPolygon;
}

export const VT_UTILITY_TERRITORIES: readonly ElectricUtilityTerritory[] = ${JSON.stringify(items)};

export const VT_UTILITY_BY_CODE: ReadonlyMap<string, ElectricUtilityTerritory> = new Map(
  VT_UTILITY_TERRITORIES.map((u) => [u.code, u]),
);
`;

writeFileSync(new URL('../src/data/vtUtilities.ts', import.meta.url), out);
console.log(
  `Wrote ${items.length} utility territories (${(out.length / 1024).toFixed(1)} KB) to src/data/vtUtilities.ts`,
);
