/**
 * Where on the map the detail panel's item is, so a phone can keep it in view
 * above the card. Areas and routes (alerts, roads, corridors, ferries) return
 * null: opening those already fits the map to them.
 */
import type { DetailPanelContent } from '../types';

type LngLat = [number, number];

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** The common shapes the layers use for a point */
function pointOf(data: unknown): LngLat | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  if (isNum(d.lng) && isNum(d.lat)) return [d.lng, d.lat];
  if (isNum(d.longitude) && isNum(d.latitude)) return [d.longitude, d.latitude];
  if (isNum(d.labelLng) && isNum(d.labelLat)) return [d.labelLng, d.labelLat];
  const c = d.coordinates;
  if (Array.isArray(c) && isNum(c[0]) && isNum(c[1])) return [c[0], c[1]];
  const loc = d.location;
  if (loc && typeof loc === 'object') return pointOf(loc);
  return null;
}

export function panelPoint(content: DetailPanelContent): LngLat | null {
  if (!content) return null;
  switch (content.type) {
    case 'alert':
    case 'corridorList':
    case 'corridor':
    case 'seasonalRoad':
    case 'ferry':
      return null;
    case 'nearMe':
    case 'location':
      return [content.coordinates.lng, content.coordinates.lat];
    default:
      return pointOf(content.data);
  }
}
