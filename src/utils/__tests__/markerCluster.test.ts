import { describe, expect, it } from 'vitest';
import { CLUSTER_BELOW_ZOOM, clusterMarkers, clusterZoomBucket } from '../markerCluster';

describe('markerCluster', () => {
  const pts = [
    { id: 'a', lat: 44.47, lng: -73.21 },
    { id: 'b', lat: 44.48, lng: -73.2 },
    { id: 'c', lat: 42.86, lng: -72.58 },
  ];

  it('keeps items unclustered at or above the threshold zoom (or when zoom is omitted)', () => {
    expect(clusterMarkers(pts, (p) => [p.lat, p.lng], undefined)).toHaveLength(3);
    expect(clusterMarkers(pts, (p) => [p.lat, p.lng], CLUSTER_BELOW_ZOOM)).toHaveLength(3);
    expect(clusterMarkers(pts, (p) => [p.lat, p.lng], 11)).toHaveLength(3);
  });

  it('clusters nearby points at statewide zoom while keeping distant points separate', () => {
    const clusters = clusterMarkers(pts, (p) => [p.lat, p.lng], 8);
    expect(clusters).toHaveLength(2);
    const sizes = clusters.map((c) => c.items.length).sort();
    expect(sizes).toEqual([1, 2]);
    const grouped = clusters.find((c) => c.items.length === 2)!;
    expect(grouped.lat).toBeCloseTo(44.475, 4);
    expect(grouped.lng).toBeCloseTo(-73.205, 4);
  });

  it('buckets zoom levels to half-steps below threshold so animations stay smooth', () => {
    expect(clusterZoomBucket(undefined)).toBeUndefined();
    expect(clusterZoomBucket(7.2)).toBe(7);
    expect(clusterZoomBucket(7.8)).toBe(7.5);
    expect(clusterZoomBucket(10.4)).toBe(CLUSTER_BELOW_ZOOM);
  });
});
