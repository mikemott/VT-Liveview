/**
 * Lightweight radius-based spatial clustering for dense map layers (Cameras,
 * Plows) at statewide zoom levels so overlapping highway markers stay scannable.
 *
 * Above `clusterBelowZoom`, every item stays an individual singleton cluster.
 * Below it, items within a zoom-scaled mile radius merge into one centroid
 * cluster without grid-boundary splitting artifacts; clicking a cluster zooms
 * in smoothly to reveal the individual markers.
 */

export interface MarkerCluster<T> {
  /** Deterministic key for React/MapLibre updates */
  key: string;
  lat: number;
  lng: number;
  items: T[];
}

export const CLUSTER_BELOW_ZOOM = 9.5;

const MI_PER_DEG_LAT = 69.05;
const COS_VT = Math.cos((44 * Math.PI) / 180);

function approxMiles(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const dy = (aLat - bLat) * MI_PER_DEG_LAT;
  const dx = (aLng - bLng) * MI_PER_DEG_LAT * COS_VT;
  return Math.hypot(dx, dy);
}

/**
 * Bucket `zoom` to half-zoom steps so smooth pinch/scroll animations don't
 * rebuild markers on every intermediate animation frame.
 */
export function clusterZoomBucket(zoom: number | undefined): number | undefined {
  if (zoom === undefined || !Number.isFinite(zoom)) return undefined;
  if (zoom >= CLUSTER_BELOW_ZOOM) return CLUSTER_BELOW_ZOOM;
  return Math.floor(zoom * 2) / 2;
}

export function clusterMarkers<T>(
  items: readonly T[],
  at: (item: T) => [lat: number, lng: number],
  zoom: number | undefined,
  clusterBelowZoom: number = CLUSTER_BELOW_ZOOM,
): MarkerCluster<T>[] {
  if (items.length === 0) return [];
  if (zoom === undefined || !Number.isFinite(zoom) || zoom >= clusterBelowZoom) {
    return items.map((item, i) => {
      const [lat, lng] = at(item);
      return { key: `s-${i}`, lat, lng, items: [item] };
    });
  }

  // Merge radius in miles (~10 mi at zoom 7.5, ~7 mi at zoom 8, ~5 mi at zoom 8.5, ~3.5 mi at zoom 9)
  const radiusMi = 5 * Math.pow(2, 8.5 - zoom);

  const groups: { sumLat: number; sumLng: number; lat: number; lng: number; items: T[] }[] = [];
  for (const item of items) {
    const [lat, lng] = at(item);
    let best: (typeof groups)[number] | null = null;
    let bestDist = radiusMi;
    for (const g of groups) {
      const d = approxMiles(lat, lng, g.lat, g.lng);
      if (d <= bestDist) {
        best = g;
        bestDist = d;
      }
    }
    if (best) {
      best.items.push(item);
      best.sumLat += lat;
      best.sumLng += lng;
      best.lat = best.sumLat / best.items.length;
      best.lng = best.sumLng / best.items.length;
    } else {
      groups.push({ sumLat: lat, sumLng: lng, lat, lng, items: [item] });
    }
  }

  return groups.map((g, i) => ({
    key: `c-${i}-${g.items.length}`,
    lat: g.lat,
    lng: g.lng,
    items: g.items,
  }));
}
