/**
 * Words for the next-24-hour winter outlook: only what's worth a driver's
 * attention, in Vermont time. NWS gives single numbers, so snow is rounded
 * to the half inch and small amounts are described rather than counted.
 */
import type { WinterOutlookData } from '../services/graphqlClient';
import { hourLabel } from './hourlyForecast';

/** Below these the line stays hidden */
const MIN_SNOW_IN = 0.1;
const MIN_ICE_IN = 0.01;
const COLD_WIND_CHILL_F = 10;
const STRONG_GUST_MPH = 35;
/** Snow starting this far ahead gets a start time */
const LATER_MS = 60 * 60 * 1000;

export interface WinterOutlookText {
  /** "About 1.5″ of snow" or "A light glaze of ice": the main hazard, if any */
  headline: string | null;
  /** "heaviest 2 PM–7 PM", "wind chill as low as 5°F", ... */
  details: string[];
}

/** 0.3 → "Under ½″"; 1.37 → "About 1.5″"; 6 → "About 6″" */
export function describeSnow(inches: number): string {
  if (inches < 0.5) return 'Under ½″ of snow';
  const half = Math.round(inches * 2) / 2;
  return `About ${Number.isInteger(half) ? half : half.toFixed(1)}″ of snow`;
}

export function describeIce(inches: number): string {
  return inches < 0.05 ? 'A light glaze of ice' : `About ${inches.toFixed(2)}″ of ice`;
}

const span = (start: string, end: string): string => `${hourLabel(start)}–${hourLabel(end)}`;

/** Null when the next 24 hours hold nothing wintry worth showing */
export function describeWinterOutlook(
  o: WinterOutlookData,
  now: number = Date.now(),
): WinterOutlookText | null {
  const snow = o.snowIn >= MIN_SNOW_IN;
  const ice = o.iceIn >= MIN_ICE_IN;
  const cold = o.minWindChillF !== null && o.minWindChillF <= COLD_WIND_CHILL_F;
  const windy = o.maxGustMph !== null && o.maxGustMph >= STRONG_GUST_MPH;
  if (!snow && !ice && !cold && !windy) return null;

  const hazards = [snow && describeSnow(o.snowIn), ice && describeIce(o.iceIn)].filter(
    (h): h is string => Boolean(h),
  );
  // "About 1.5″ of snow and a light glaze of ice"
  const headline = hazards.length
    ? hazards.map((h, i) => (i ? h.charAt(0).toLowerCase() + h.slice(1) : h)).join(' and ')
    : null;

  const details: string[] = [];
  if (snow && o.snowStart && Date.parse(o.snowStart) - now > LATER_MS) {
    details.push(`starting ${hourLabel(o.snowStart)}`);
  }
  if (snow && o.heaviestStart && o.heaviestEnd) {
    details.push(`heaviest ${span(o.heaviestStart, o.heaviestEnd)}`);
  }
  // Wind chill and gusts ride along with snow or ice; alone they need to be notable
  if (o.minWindChillF !== null && (cold || hazards.length)) {
    if (o.minWindChillF <= 20) details.push(`wind chill as low as ${o.minWindChillF}°F`);
  }
  if (o.maxGustMph !== null && (windy || (hazards.length && o.maxGustMph >= 25))) {
    details.push(`gusts to ${o.maxGustMph} mph`);
  }
  return { headline, details };
}
