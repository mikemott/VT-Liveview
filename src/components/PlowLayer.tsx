/**
 * VTrans plow trucks (Plow Finder): a marker at each truck's latest position
 * and a line showing where it has been in the last hour, fading toward the
 * older end. Only trucks with a GPS transmitter appear, and town and
 * contractor plows aren't included. Loaded only while the layer is on.
 */
import { memo, useCallback, useEffect, useMemo } from 'react';
import type { ExpressionSpecification, GeoJSONSource } from 'maplibre-gl';
import type { FeatureCollection, LineString } from 'geojson';
import { fetchPlowTrucks, type PlowTruck } from '../services/plowApi';
import { LAYER_STYLES } from '../config/layers';
import { useLayerData } from '../hooks/useLayerData';
import { useMapMarkers, type BuiltMarker } from '../hooks/useMapMarkers';
import { createMapMarker } from '../utils/mapMarker';
import { clusterMarkers, clusterZoomBucket, type MarkerCluster } from '../utils/markerCluster';
import {
  PLOW_GONE_MINUTES,
  PLOW_QUIET_MINUTES,
  headingName,
  minutesSinceReport,
} from '../utils/plows';
import type { MapLibreMap } from '../types';

interface PlowLayerProps {
  map: MapLibreMap | null;
  visible: boolean;
  /** Poll more slowly when hidden, to support contextual layer suggestions. */
  load?: boolean;
  isDark: boolean;
  /** Current map zoom; below 9.5 nearby plows cluster to prevent highway overlap */
  currentZoom?: number | undefined;
  mapStyleVersion?: number;
  onSelect: (truck: PlowTruck) => void;
  /** Called after each successful fetch, so an open card follows its truck */
  onLoaded?: (trucks: PlowTruck[]) => void;
}

/** The Plow Finder file changes about once a minute */
const REFRESH_MS = 60 * 1000;
const TRAILS = 'plow-trails';
const TRAIL_LINE = 'plow-trails-line';

// Lucide Truck icon (hard-coded; white via currentColor)
const TRUCK_ICON = `
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"
       viewBox="0 0 24 24" fill="none" stroke="currentColor"
       stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/>
    <path d="M15 18H9"/>
    <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/>
    <circle cx="17" cy="18" r="2"/>
    <circle cx="7" cy="18" r="2"/>
  </svg>
`;

/** "#666600" → "rgba(102, 102, 0, a)" */
function withAlpha(hex: string, alpha: number): string {
  const n = (i: number): number => parseInt(hex.slice(i, i + 2), 16);
  return `rgba(${n(1)}, ${n(3)}, ${n(5)}, ${alpha})`;
}

function buildPlowClusterMarker(cluster: MarkerCluster<PlowTruck>): BuiltMarker {
  if (cluster.items.length > 1) {
    const active = cluster.items.some((t) => minutesSinceReport(t) <= PLOW_QUIET_MINUTES);
    const element = createMapMarker({
      layer: 'plowTrucks',
      shape: 'pill',
      iconSvg: TRUCK_ICON,
      text: String(cluster.items.length),
      label: `${cluster.items.length} plow trucks — zoom in`,
      title: `${cluster.items.length} plow trucks (click to zoom in)`,
      dimmed: !active,
      className: 'plow-marker map-marker--cluster',
    });
    return { lngLat: [cluster.lng, cluster.lat], element };
  }

  const truck = cluster.items[0]!;
  const minutes = minutesSinceReport(truck);
  const heading = headingName(truck.heading);
  const reported = minutes < 1 ? 'reported just now' : `reported ${minutes} min ago`;
  const element = createMapMarker({
    layer: 'plowTrucks',
    iconSvg: TRUCK_ICON,
    // textContent/attributes only: nothing from the feed reaches the DOM as HTML
    label: `Plow ${truck.name}${heading ? `, heading ${heading}` : ''}, ${reported}`,
    title: `Plow ${truck.name}`,
    dimmed: minutes > PLOW_QUIET_MINUTES,
    className: 'plow-marker',
  });
  return { lngLat: [truck.lng, truck.lat], element };
}

function PlowLayer({
  map,
  visible,
  load = false,
  isDark,
  currentZoom,
  mapStyleVersion,
  onSelect,
  onLoaded,
}: PlowLayerProps) {
  const all = useLayerData(
    !!map && (visible || load),
    fetchPlowTrucks,
    visible ? REFRESH_MS : 5 * REFRESH_MS,
    onLoaded,
    'plow trucks',
  );
  // A truck silent for hours has finished its shift
  const trucks = useMemo(
    () => all.filter((t) => minutesSinceReport(t) <= PLOW_GONE_MINUTES),
    [all],
  );
  const zoomBucket = clusterZoomBucket(currentZoom);
  const clusters = useMemo(
    () => clusterMarkers(trucks, (t) => [t.lat, t.lng], zoomBucket),
    [trucks, zoomBucket],
  );
  const onClusterClick = useCallback(
    (cluster: MarkerCluster<PlowTruck>): void => {
      if (cluster.items.length > 1) {
        map?.easeTo({
          center: [cluster.lng, cluster.lat],
          zoom: Math.min(Math.max((currentZoom ?? 8) + 2, 10), 12),
          duration: 500,
        });
        return;
      }
      onSelect(cluster.items[0]!);
    },
    [map, currentZoom, onSelect],
  );
  useMapMarkers(map, visible, clusters, buildPlowClusterMarker, onClusterClick);

  // Where each truck has been in the last hour
  useEffect(() => {
    if (!map || !visible) return;
    const { color, colorDark } = LAYER_STYLES.plowTrucks;
    const lineColor = isDark ? (colorDark ?? color) : color;
    const data: FeatureCollection<LineString> = {
      type: 'FeatureCollection',
      features: trucks
        .filter((t) => t.trail.length > 1)
        .map((t) => ({
          type: 'Feature',
          properties: { id: t.id },
          geometry: { type: 'LineString', coordinates: t.trail },
        })),
    };
    // Oldest end faint, newest end (at the truck) solid
    const gradient: ExpressionSpecification = [
      'interpolate',
      ['linear'],
      ['line-progress'],
      0,
      withAlpha(lineColor, 0.1),
      1,
      withAlpha(lineColor, 0.85),
    ];
    const add = (): void => {
      const source = map.getSource<GeoJSONSource>(TRAILS);
      if (source) source.setData(data);
      // lineMetrics: the fade along each trail uses line-progress
      else map.addSource(TRAILS, { type: 'geojson', data, lineMetrics: true });
      if (map.getLayer(TRAIL_LINE)) {
        map.setPaintProperty(TRAIL_LINE, 'line-gradient', gradient);
        return;
      }
      map.addLayer({
        id: TRAIL_LINE,
        type: 'line',
        source: TRAILS,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-width': ['interpolate', ['linear'], ['zoom'], 7, 2, 13, 5],
          'line-gradient': gradient,
        },
      });
    };
    // A style swap or WebGL context loss can leave the style loading (VTL-84)
    const styleReady = map.isStyleLoaded();
    if (styleReady) add();
    else void map.once('idle', add);
    return () => {
      if (!styleReady) map.off('idle', add);
    };
  }, [map, visible, isDark, trucks, mapStyleVersion]);

  // Remove the trails when hidden or unmounted
  useEffect(() => {
    if (!map || !visible) return;
    return () => {
      try {
        if (map.getLayer(TRAIL_LINE)) map.removeLayer(TRAIL_LINE);
        if (map.getSource(TRAILS)) map.removeSource(TRAILS);
      } catch {
        // No style after a context loss: nothing left to remove
      }
    };
  }, [map, visible, mapStyleVersion]);

  return null;
}

export default memo(PlowLayer);
