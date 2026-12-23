/**
 * Snow at a point: which measured reports to show, and how to say the depth.
 */
import type { SnowReport } from '../services/snowApi';
import { distanceMiles, nearestTown } from './geo';

/** Reports farther than this don't describe this spot */
export const SNOW_REPORT_MI = 10;
const MAX_REPORTS = 3;

export interface NearReport {
  report: SnowReport;
  distanceMi: number;
  /** "1 NW Westford", or the nearest town for reports with only coordinates */
  place: string;
}

/**
 * The nearest few reports, one per spot (its newest), within 10 miles.
 * Storm totals and 24-hour totals both count: they measure the same snow.
 */
export function nearestSnowReports(
  reports: readonly SnowReport[],
  lat: number,
  lng: number,
): NearReport[] {
  const newestPerSpot = new Map<string, SnowReport>();
  for (const r of reports) {
    const key = `${r.lat.toFixed(3)},${r.lng.toFixed(3)}`;
    const seen = newestPerSpot.get(key);
    if (!seen || Date.parse(r.observedAt) > Date.parse(seen.observedAt)) newestPerSpot.set(key, r);
  }
  return [...newestPerSpot.values()]
    .map((report) => ({ report, distanceMi: distanceMiles(lat, lng, report.lat, report.lng) }))
    .filter(({ distanceMi }) => distanceMi <= SNOW_REPORT_MI)
    .sort((a, b) => a.distanceMi - b.distanceMi)
    .slice(0, MAX_REPORTS)
    .map(({ report, distanceMi }) => ({
      report,
      distanceMi,
      place:
        report.place || (nearestTown(report.lat, report.lng)?.name ?? `${report.county} County`),
    }));
}

/** 6.7 → 'About 7″'; 0.3 → 'A trace'; 0 → 'None' */
export function describeDepth(inches: number): string {
  if (inches < 0.2) return 'None';
  if (inches < 1) return 'A trace';
  return `About ${Math.round(inches)}″`;
}
