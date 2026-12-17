/**
 * Next-24-hour winter outlook from NWS gridpoint data
 * (api.weather.gov/gridpoints/{office}/{x},{y}): expected snow and ice,
 * when the snow is heaviest, the lowest wind chill and the strongest gust.
 *
 * Gridpoint layers are lists of { validTime: "<start ISO>/<ISO 8601 duration>",
 * value } in metric units. Snow and ice come in ~6-hour blocks, so a block
 * that only partly overlaps the window counts in proportion.
 */

export interface GridValue {
  validTime: string;
  value: number | null;
}

export interface GridLayer {
  uom?: string;
  values: GridValue[];
}

/** The gridpoint properties this module reads */
export interface GridpointProperties {
  updateTime?: string;
  snowfallAmount?: GridLayer;
  iceAccumulation?: GridLayer;
  windChill?: GridLayer;
  windGust?: GridLayer;
}

export interface WinterOutlook {
  /** Hours covered, from now */
  hours: number;
  /** Expected snowfall, inches */
  snowIn: number;
  /** Expected ice accretion, inches */
  iceIn: number;
  /** First and last moment snow is forecast in the window (ISO), or null */
  snowStart: string | null;
  snowEnd: string | null;
  /** The forecast block with the most snow per hour (ISO), or null */
  heaviestStart: string | null;
  heaviestEnd: string | null;
  /** Lowest wind chill in the window, °F */
  minWindChillF: number | null;
  /** Strongest gust in the window, mph */
  maxGustMph: number | null;
  /** When NWS last updated the grid (ISO), or null */
  updatedAt: string | null;
}

const HOUR_MS = 3600_000;
const MM_PER_IN = 25.4;
const KMH_PER_MPH = 1.609344;

/** "PT6H", "P1D", "P1DT6H", "PT30M" → milliseconds, or null */
export function parseDuration(value: string): number | null {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(value);
  if (!m || value === 'P' || value === 'PT') return null;
  const [, d = '0', h = '0', min = '0'] = m;
  return ((+d * 24 + +h) * 60 + +min) * 60_000;
}

/** "2026-12-16T18:00:00+00:00/PT6H" → [start, end] in ms, or null */
export function parseValidTime(validTime: string): [number, number] | null {
  const [startText, durationText] = validTime.split('/');
  if (!startText || !durationText) return null;
  const start = Date.parse(startText);
  const duration = parseDuration(durationText);
  if (Number.isNaN(start) || duration === null || duration <= 0) return null;
  return [start, start + duration];
}

interface Block {
  start: number;
  end: number;
  value: number;
}

/** Blocks with a number that overlap [from, to) */
function blocksIn(layer: GridLayer | undefined, from: number, to: number): Block[] {
  const blocks: Block[] = [];
  for (const { validTime, value } of layer?.values ?? []) {
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    const span = parseValidTime(validTime);
    if (!span) continue;
    const [start, end] = span;
    if (end <= from || start >= to) continue;
    blocks.push({ start, end, value });
  }
  return blocks;
}

/** Total of an accumulating layer over [from, to), prorating partly covered blocks */
function accumulated(blocks: Block[], from: number, to: number): number {
  return blocks.reduce((sum, b) => {
    const overlap = Math.min(b.end, to) - Math.max(b.start, from);
    return sum + b.value * (overlap / (b.end - b.start));
  }, 0);
}

/** Rounded to a step, without float noise (1.4, not 1.4000000000000001) */
const round = (n: number, step: number): number => Number((Math.round(n / step) * step).toFixed(2));
const iso = (ms: number): string => new Date(ms).toISOString();

export function summarizeWinterOutlook(
  grid: GridpointProperties,
  now: number = Date.now(),
  hours = 24,
): WinterOutlook {
  const from = now;
  const to = now + hours * HOUR_MS;

  // NWS sends mm for snow and ice; refuse a layer in other units rather than guess
  const mm = (layer: GridLayer | undefined): GridLayer | undefined =>
    !layer?.uom || layer.uom === 'wmoUnit:mm' ? layer : undefined;

  const snow = blocksIn(mm(grid.snowfallAmount), from, to);
  const ice = blocksIn(mm(grid.iceAccumulation), from, to);
  const snowing = snow.filter((b) => b.value > 0);
  const heaviest = snowing.reduce<Block | null>(
    (best, b) =>
      !best || b.value / (b.end - b.start) > best.value / (best.end - best.start) ? b : best,
    null,
  );

  const chills =
    !grid.windChill?.uom || grid.windChill.uom === 'wmoUnit:degC'
      ? blocksIn(grid.windChill, from, to)
      : [];
  const gusts =
    !grid.windGust?.uom || grid.windGust.uom === 'wmoUnit:km_h-1'
      ? blocksIn(grid.windGust, from, to)
      : [];
  const minChillC = chills.length ? Math.min(...chills.map((b) => b.value)) : null;
  const maxGustKmh = gusts.length ? Math.max(...gusts.map((b) => b.value)) : null;

  const updated = grid.updateTime ? Date.parse(grid.updateTime) : NaN;

  return {
    hours,
    snowIn: round(accumulated(snow, from, to) / MM_PER_IN, 0.1),
    iceIn: round(accumulated(ice, from, to) / MM_PER_IN, 0.01),
    snowStart: snowing.length
      ? iso(Math.max(from, Math.min(...snowing.map((b) => b.start))))
      : null,
    snowEnd: snowing.length ? iso(Math.min(to, Math.max(...snowing.map((b) => b.end)))) : null,
    heaviestStart: heaviest ? iso(Math.max(from, heaviest.start)) : null,
    heaviestEnd: heaviest ? iso(Math.min(to, heaviest.end)) : null,
    minWindChillF: minChillC === null ? null : Math.round((minChillC * 9) / 5 + 32),
    maxGustMph: maxGustKmh === null ? null : Math.round(maxGustKmh / KMH_PER_MPH),
    updatedAt: Number.isNaN(updated) ? null : iso(updated),
  };
}
