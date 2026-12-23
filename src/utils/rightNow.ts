/**
 * "Right now": serious, notable things (utils/notable.ts) in layers that are
 * turned off, most serious first. A layer that's on already shows them on the
 * map, so they aren't repeated here. Each item opens its own card.
 */
import type { LayerStyleKey } from '../config/layers';
import type { RiverGauge } from '../services/riverApi';
import type { AirQualityMonitor } from '../services/airQualityApi';
import type { FireDanger } from '../services/fireDangerApi';
import type { RoadWeatherStation } from '../services/roadWeatherApi';
import type { HighwaySign } from '../services/highwaySignApi';
import type { PowerOutagesSnapshot } from '../services/powerOutageApi';
import {
  RIGHT_NOW_SEVERITY,
  airSeverity,
  fireSeverity,
  outageSeverity,
  riverSeverity,
  roadWeatherSeverity,
  signSeverity,
} from './notable';
import { FLOOD_LEVELS, worstCategory } from './rivers';
import { aqiCategory } from './aqi';
import { fireLevel } from './fireDanger';
import { formatOutageCount, preferredOutageTown, type OutageViewport } from './powerOutages';
import { describeRoadRisk } from './roadWeather';
import { signMessage, signRoad } from './highwaySigns';

export type RightNowKind = 'river' | 'air' | 'fire' | 'roadWeather' | 'sign' | 'outage';

export interface RightNowItem {
  /** Unique: kind and id */
  key: string;
  kind: RightNowKind;
  /** The feature's own id, to open its card */
  id: string;
  layer: LayerStyleKey;
  /** Where: "Winooski River at Essex Junction" */
  title: string;
  /** What: "Minor flooding forecast" */
  detail: string;
  severity: number;
}

export interface RightNowSources {
  rivers: readonly RiverGauge[];
  air: readonly AirQualityMonitor[];
  fire: FireDanger | null;
  roadWeather: readonly RoadWeatherStation[];
  signs: readonly HighwaySign[];
  outages?: PowerOutagesSnapshot | null | undefined;
  outageViewport?: OutageViewport | null;
}

export function rightNowItems(
  src: RightNowSources,
  isLayerOn: (layer: LayerStyleKey) => boolean,
  now: Date = new Date(),
): RightNowItem[] {
  const items: RightNowItem[] = [];
  const add = (item: Omit<RightNowItem, 'key'>): void => {
    if (item.severity >= RIGHT_NOW_SEVERITY && !isLayerOn(item.layer)) {
      items.push({ ...item, key: `${item.kind}:${item.id}` });
    }
  };

  for (const g of src.rivers) {
    const worst = worstCategory(g);
    add({
      kind: 'river',
      id: g.id,
      layer: 'riverGauges',
      title: g.name,
      detail: `${FLOOD_LEVELS[worst].name}${worst !== g.category ? ' forecast' : ''}`,
      severity: riverSeverity(g),
    });
  }
  for (const m of src.air) {
    add({
      kind: 'air',
      id: m.id,
      layer: 'airQuality',
      title: m.name,
      detail: `Air quality: ${aqiCategory(m.category).name.toLowerCase()}`,
      severity: airSeverity(m, now),
    });
  }
  const fire = src.fire;
  for (const a of fire?.areas ?? []) {
    if (!fire) break;
    add({
      kind: 'fire',
      id: a.id,
      layer: 'fireDanger',
      title: a.name,
      detail: `${fireLevel(a.rating).name} fire danger`,
      severity: fireSeverity(a, fire, now),
    });
  }
  for (const s of src.roadWeather) {
    add({
      kind: 'roadWeather',
      id: s.id,
      layer: 'roadWeather',
      title: s.name,
      detail: describeRoadRisk(s),
      severity: roadWeatherSeverity(s),
    });
  }
  // Group identical highway messages (e.g. a pass closure posted on six signs) into one row
  if (!isLayerOn('highwaySigns')) {
    const signGroups = new Map<
      string,
      { first: HighwaySign; severity: number; roads: Set<string>; count: number }
    >();
    for (const s of src.signs) {
      const severity = signSeverity(s);
      if (severity < RIGHT_NOW_SEVERITY) continue;
      const msg = signMessage(s);
      const key = msg.trim().toLowerCase();
      const road = s.roadway?.trim() || signRoad(s) || s.name;
      const existing = signGroups.get(key);
      if (existing) {
        existing.count += 1;
        existing.roads.add(road);
        if (severity > existing.severity) {
          existing.severity = severity;
          existing.first = s;
        }
      } else {
        signGroups.set(key, {
          first: s,
          severity,
          roads: new Set([road]),
          count: 1,
        });
      }
    }
    for (const group of signGroups.values()) {
      const s = group.first;
      const title =
        group.count === 1
          ? signRoad(s) || s.name
          : `${[...group.roads].join(', ')} · ${group.count} signs`;
      add({
        kind: 'sign',
        id: s.id,
        layer: 'highwaySigns',
        title,
        detail: `Highway message: ${signMessage(s)}`,
        severity: group.severity,
      });
    }
  }

  const outageSev = outageSeverity(src.outages);
  if (src.outages && outageSev >= RIGHT_NOW_SEVERITY) {
    const topTown = preferredOutageTown(src.outages.towns, src.outageViewport);
    if (topTown) {
      const townCount = src.outages.summary.affectedTowns;
      add({
        kind: 'outage',
        id: topTown.code,
        layer: 'powerOutages',
        title:
          townCount === 1
            ? topTown.name
            : `${topTown.name} + ${townCount - 1} more town${townCount - 1 === 1 ? '' : 's'}`,
        detail: `Power outages: ${formatOutageCount(src.outages.summary.totalCustomersOut)} out`,
        severity: outageSev,
      });
    }
  }

  return items.sort((a, b) => b.severity - a.severity || a.title.localeCompare(b.title));
}
