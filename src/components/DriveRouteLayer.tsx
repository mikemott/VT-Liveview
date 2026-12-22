/**
 * Map overlay for an active "Check a drive" route.
 *
 * Draws a cased high-contrast route polyline plus distinct start (green ring)
 * and destination (filled accent) markers. Re-adds cleanly across basemap
 * style/theme swaps.
 */
import { memo, useEffect, useMemo, useRef } from 'react';
import type { GeoJSONSource } from 'maplibre-gl';
import type { DriveRoute } from '../services/routeApi';
import type { MapLibreMap } from '../types';

export const DRIVE_ROUTE_SOURCE_ID = 'drive-route-line';
export const DRIVE_ENDPOINTS_SOURCE_ID = 'drive-route-endpoints';

const CASING_LAYER_ID = 'drive-route-casing';
const LINE_LAYER_ID = 'drive-route-stroke';
const ENDPOINT_START_ID = 'drive-route-start';
const ENDPOINT_END_ID = 'drive-route-end';
const LAYER_IDS = [CASING_LAYER_ID, LINE_LAYER_ID, ENDPOINT_START_ID, ENDPOINT_END_ID] as const;

interface DriveRouteLayerProps {
  map: MapLibreMap | null;
  route: DriveRoute | null;
  isDark: boolean;
  mapStyleVersion: number;
}

function buildLineGeoJSON(route: DriveRoute) {
  return {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        properties: {},
        geometry: {
          type: 'LineString' as const,
          // MapLibre uses [lng, lat]
          coordinates: route.points.map(([lat, lng]) => [lng, lat]),
        },
      },
    ],
  };
}

function buildEndpointsGeoJSON(route: DriveRoute) {
  const start = route.points[0];
  const end = route.points[route.points.length - 1];
  const features = [];
  if (start) {
    features.push({
      type: 'Feature' as const,
      properties: { role: 'start' },
      geometry: { type: 'Point' as const, coordinates: [start[1], start[0]] },
    });
  }
  if (end) {
    features.push({
      type: 'Feature' as const,
      properties: { role: 'end' },
      geometry: { type: 'Point' as const, coordinates: [end[1], end[0]] },
    });
  }
  return { type: 'FeatureCollection' as const, features };
}

function DriveRouteLayer({ map, route, isDark, mapStyleVersion }: DriveRouteLayerProps) {
  const lineData = useMemo(() => (route ? buildLineGeoJSON(route) : null), [route]);
  const endpointData = useMemo(() => (route ? buildEndpointsGeoJSON(route) : null), [route]);

  const dataRef = useRef({ lineData, endpointData });
  useEffect(() => {
    dataRef.current = { lineData, endpointData };
  }, [lineData, endpointData]);

  const hasRoute = route !== null;

  useEffect(() => {
    if (!map || !hasRoute) return;

    const add = (): void => {
      if (!dataRef.current.lineData || !dataRef.current.endpointData) return;
      if (map.getSource(DRIVE_ROUTE_SOURCE_ID)) return;

      const lineColor = isDark ? '#60a5fa' : '#1d4ed8';
      const casingColor = isDark ? '#0f172a' : '#ffffff';
      const startStroke = isDark ? '#4ade80' : '#15803d';

      map.addSource(DRIVE_ROUTE_SOURCE_ID, { type: 'geojson', data: dataRef.current.lineData });
      map.addSource(DRIVE_ENDPOINTS_SOURCE_ID, {
        type: 'geojson',
        data: dataRef.current.endpointData,
      });

      map.addLayer({
        id: CASING_LAYER_ID,
        type: 'line',
        source: DRIVE_ROUTE_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': casingColor,
          'line-width': ['interpolate', ['linear'], ['zoom'], 7, 6.5, 12, 10.5],
          'line-opacity': 0.9,
        },
      });

      map.addLayer({
        id: LINE_LAYER_ID,
        type: 'line',
        source: DRIVE_ROUTE_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': lineColor,
          'line-width': ['interpolate', ['linear'], ['zoom'], 7, 3.5, 12, 6],
          'line-opacity': 0.95,
        },
      });

      map.addLayer({
        id: ENDPOINT_START_ID,
        type: 'circle',
        source: DRIVE_ENDPOINTS_SOURCE_ID,
        filter: ['==', ['get', 'role'], 'start'],
        paint: {
          'circle-radius': 6,
          'circle-color': isDark ? '#0f172a' : '#ffffff',
          'circle-stroke-color': startStroke,
          'circle-stroke-width': 3,
        },
      });

      map.addLayer({
        id: ENDPOINT_END_ID,
        type: 'circle',
        source: DRIVE_ENDPOINTS_SOURCE_ID,
        filter: ['==', ['get', 'role'], 'end'],
        paint: {
          'circle-radius': 6.5,
          'circle-color': lineColor,
          'circle-stroke-color': casingColor,
          'circle-stroke-width': 2.5,
        },
      });
    };

    const styleReady = map.isStyleLoaded();
    if (styleReady) add();
    else void map.once('idle', add);

    return () => {
      if (!styleReady) map.off('idle', add);
      try {
        for (const id of [...LAYER_IDS].reverse()) {
          if (map.getLayer(id)) map.removeLayer(id);
        }
        if (map.getSource(DRIVE_ENDPOINTS_SOURCE_ID)) map.removeSource(DRIVE_ENDPOINTS_SOURCE_ID);
        if (map.getSource(DRIVE_ROUTE_SOURCE_ID)) map.removeSource(DRIVE_ROUTE_SOURCE_ID);
      } catch {
        // Style already torn down during swap or unmount
      }
    };
  }, [map, hasRoute, isDark, mapStyleVersion]);

  // Update geometry in place when switching between two drives without remounting layers
  useEffect(() => {
    if (!map || !lineData || !endpointData) return;
    map.getSource<GeoJSONSource>(DRIVE_ROUTE_SOURCE_ID)?.setData(lineData);
    map.getSource<GeoJSONSource>(DRIVE_ENDPOINTS_SOURCE_ID)?.setData(endpointData);
  }, [map, lineData, endpointData]);

  return null;
}

export default memo(DriveRouteLayer);
