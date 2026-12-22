/**
 * Vermont power outages layer: town choropleth fills from vtoutages.org (all 17
 * utilities) combined with Green Mountain Power's exact incident boundaries and
 * shared DOM markers.
 */
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import type { GeoJSONSource, MapLayerMouseEvent } from 'maplibre-gl';
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import {
  fetchPowerOutages,
  type GmpIncident,
  type OutageIncidentView,
  type OutageTownView,
  type PowerOutagesSnapshot,
  type TownOutage,
} from '../services/powerOutageApi';
import { useLayerData } from '../hooks/useLayerData';
import { useMapMarkers, type BuiltMarker } from '../hooks/useMapMarkers';
import { createMapMarker } from '../utils/mapMarker';
import {
  findTownCenter,
  findTownPolygon,
  normalizeTownName,
  outageCustomerSeverity,
  outageLevel,
} from '../utils/powerOutages';
import type { MapLibreMap } from '../types';

interface PowerOutageLayerProps {
  map: MapLibreMap | null;
  visible: boolean;
  mapStyleVersion?: number;
  onSelectTown: (view: OutageTownView) => void;
  onSelectIncident: (view: OutageIncidentView) => void;
  /** Called after each successful fetch (auto-show, Right now, What's here?) */
  onLoaded?: (snapshot: PowerOutagesSnapshot) => void;
}

const REFRESH_MS = 3 * 60 * 1000;
const TOWN_SOURCE = 'power-outage-towns';
const TOWN_FILL = 'power-outage-towns-fill';
const TOWN_OUTLINE = 'power-outage-towns-outline';
const GMP_SOURCE = 'power-outage-gmp-areas';
const GMP_FILL = 'power-outage-gmp-areas-fill';
const GMP_OUTLINE = 'power-outage-gmp-areas-outline';

// Lucide ZapOff icon (white via currentColor)
const ZAP_OFF_ICON = `
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"
       viewBox="0 0 24 24" fill="none" stroke="currentColor"
       stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M10.513 4.856 13.12 2.17a.5.5 0 0 1 .86.46l-1.377 4.317"/>
    <path d="M15.656 10H20a1 1 0 0 1 .78 1.63l-1.72 1.773"/>
    <path d="M16.273 16.273 10.88 21.83a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14H4a1 1 0 0 1-.78-1.63l4.507-4.643"/>
    <path d="m2 2 20 20"/>
  </svg>
`;

const fetchAsList = async (): Promise<PowerOutagesSnapshot[]> => [await fetchPowerOutages()];

type MarkerEntry =
  | {
      id: string;
      kind: 'incident';
      incident: GmpIncident;
      lat: number;
      lng: number;
      customers: number;
    }
  | {
      id: string;
      kind: 'town';
      town: TownOutage;
      county: string | null;
      lat: number;
      lng: number;
      customers: number;
    };

function makeTownView(town: TownOutage, snapshot: PowerOutagesSnapshot): OutageTownView {
  const center = findTownCenter(town.name);
  return {
    id: town.code,
    name: center?.name ?? town.name,
    county: center?.county ?? null,
    lat: center?.lat ?? 44.26,
    lng: center?.lng ?? -72.58,
    town,
    snapshot,
  };
}

function makeIncidentView(
  incident: GmpIncident,
  snapshot: PowerOutagesSnapshot,
): OutageIncidentView {
  return {
    id: incident.id,
    name: `${incident.town} power outage`,
    lat: incident.lat,
    lng: incident.lng,
    incident,
    snapshot,
  };
}

function PowerOutageLayer({
  map,
  visible,
  mapStyleVersion,
  onSelectTown,
  onSelectIncident,
  onLoaded,
}: PowerOutageLayerProps) {
  const handleLoaded = useCallback(
    (list: PowerOutagesSnapshot[]) => {
      const first = list[0];
      if (first) onLoaded?.(first);
    },
    [onLoaded],
  );
  const [snapshot] = useLayerData(!!map, fetchAsList, REFRESH_MS, handleLoaded, 'power outages');

  // Lazy-load the 256 VCGI town polygons only when the layer is actually turned on
  const [townPolygons, setTownPolygons] = useState<ReadonlyMap<
    string,
    Polygon | MultiPolygon
  > | null>(null);
  useEffect(() => {
    if (!visible || townPolygons) return;
    let active = true;
    void import('../data/vtTownPolygons').then((mod) => {
      if (active) setTownPolygons(mod.VT_TOWN_POLYGONS);
    });
    return () => {
      active = false;
    };
  }, [visible, townPolygons]);

  // Build deduplicated marker list:
  // - One marker per active GMP incident (exact coordinates + ETR)
  // - One marker per affected town that has non-GMP outages (or when GMP enrichment is down)
  const markers = useMemo<MarkerEntry[]>(() => {
    if (!snapshot) return [];
    const list: MarkerEntry[] = [];
    const gmpIncidentTowns = new Set<string>();

    for (const inc of snapshot.gmpIncidents) {
      gmpIncidentTowns.add(normalizeTownName(inc.town));
      list.push({
        id: `inc:${inc.id}`,
        kind: 'incident',
        incident: inc,
        lat: inc.lat,
        lng: inc.lng,
        customers: inc.customersAffected,
      });
    }

    for (const town of snapshot.towns) {
      const hasNonGmp = town.utilities.length === 0 || town.utilities.some((u) => u.code !== 'gmp');
      const coveredByGmpMarkers =
        snapshot.summary.gmpEnriched &&
        !hasNonGmp &&
        gmpIncidentTowns.has(normalizeTownName(town.name));
      if (coveredByGmpMarkers) continue;

      const center = findTownCenter(town.name);
      if (!center) continue;
      list.push({
        id: `town:${town.code}`,
        kind: 'town',
        town,
        county: center.county,
        lat: center.lat,
        lng: center.lng,
        customers: town.customersOut,
      });
    }

    return list;
  }, [snapshot]);

  const buildMarker = useCallback((entry: MarkerEntry): BuiltMarker => {
    const level = outageLevel(entry.customers);
    const labelPlace = entry.kind === 'incident' ? entry.incident.town : entry.town.name;
    const countText = `${entry.customers.toLocaleString('en-US')} out`;
    const element = createMapMarker({
      layer: 'powerOutages',
      shape: 'pill',
      iconSvg: ZAP_OFF_ICON,
      text: countText,
      label: `Power outage in ${labelPlace}: ${entry.customers.toLocaleString('en-US')} customer${entry.customers === 1 ? '' : 's'} without power`,
      title: `${labelPlace}: ${countText}`,
      statusFill: level.color,
      notable: outageCustomerSeverity(entry.customers) > 0,
      className: `power-outage-marker outage-tier-${level.tier}`,
    });
    return { lngLat: [entry.lng, entry.lat], element };
  }, []);

  const handleActivate = useCallback(
    (entry: MarkerEntry) => {
      if (!snapshot) return;
      if (entry.kind === 'incident') {
        onSelectIncident(makeIncidentView(entry.incident, snapshot));
      } else {
        onSelectTown(makeTownView(entry.town, snapshot));
      }
    },
    [snapshot, onSelectIncident, onSelectTown],
  );

  useMapMarkers(map, visible, markers, buildMarker, handleActivate);

  // Shaded town choropleth + GMP affected-area polygons under the markers
  useEffect(() => {
    if (!map || !visible || !snapshot) return;

    const townFeatures: Feature<Polygon | MultiPolygon>[] = [];
    if (townPolygons) {
      for (const town of snapshot.towns) {
        const geometry = findTownPolygon(town.name, townPolygons);
        if (!geometry) continue;
        const level = outageLevel(town.customersOut);
        townFeatures.push({
          type: 'Feature',
          properties: {
            code: town.code,
            color: level.color,
            fillOpacity: level.fillOpacity,
          },
          geometry,
        });
      }
    }

    const gmpFeatures: Feature<Polygon | MultiPolygon>[] = [];
    for (const inc of snapshot.gmpIncidents) {
      if (!inc.boundary) continue;
      const level = outageLevel(inc.customersAffected);
      gmpFeatures.push({
        type: 'Feature',
        properties: {
          incidentId: inc.id,
          color: level.color,
        },
        geometry: inc.boundary,
      });
    }

    const townData: FeatureCollection<Polygon | MultiPolygon> = {
      type: 'FeatureCollection',
      features: townFeatures,
    };
    const gmpData: FeatureCollection<Polygon | MultiPolygon> = {
      type: 'FeatureCollection',
      features: gmpFeatures,
    };

    const onTownClick = (e: MapLayerMouseEvent): void => {
      const code = e.features?.[0]?.properties?.code as string | undefined;
      if (!code) return;
      const town = snapshot.towns.find((t) => t.code === code);
      if (town) onSelectTown(makeTownView(town, snapshot));
    };

    const onGmpClick = (e: MapLayerMouseEvent): void => {
      const incidentId = e.features?.[0]?.properties?.incidentId as string | undefined;
      if (!incidentId) return;
      const inc = snapshot.gmpIncidents.find((i) => i.id === incidentId);
      if (inc) onSelectIncident(makeIncidentView(inc, snapshot));
    };

    const setPointer = (): void => {
      map.getCanvas().style.cursor = 'pointer';
    };
    const clearPointer = (): void => {
      map.getCanvas().style.cursor = '';
    };

    const add = (): void => {
      const tSrc = map.getSource<GeoJSONSource>(TOWN_SOURCE);
      if (tSrc) tSrc.setData(townData);
      else map.addSource(TOWN_SOURCE, { type: 'geojson', data: townData });

      if (!map.getLayer(TOWN_FILL)) {
        map.addLayer({
          id: TOWN_FILL,
          type: 'fill',
          source: TOWN_SOURCE,
          paint: {
            'fill-color': ['get', 'color'],
            'fill-opacity': ['get', 'fillOpacity'],
          },
        });
      }
      if (!map.getLayer(TOWN_OUTLINE)) {
        map.addLayer({
          id: TOWN_OUTLINE,
          type: 'line',
          source: TOWN_SOURCE,
          paint: {
            'line-color': ['get', 'color'],
            'line-width': 1.5,
            'line-opacity': 0.7,
          },
        });
      }

      const gSrc = map.getSource<GeoJSONSource>(GMP_SOURCE);
      if (gSrc) gSrc.setData(gmpData);
      else map.addSource(GMP_SOURCE, { type: 'geojson', data: gmpData });

      if (!map.getLayer(GMP_FILL)) {
        map.addLayer({
          id: GMP_FILL,
          type: 'fill',
          source: GMP_SOURCE,
          paint: {
            'fill-color': ['get', 'color'],
            'fill-opacity': 0.35,
          },
        });
      }
      if (!map.getLayer(GMP_OUTLINE)) {
        map.addLayer({
          id: GMP_OUTLINE,
          type: 'line',
          source: GMP_SOURCE,
          paint: {
            'line-color': ['get', 'color'],
            'line-width': 2.5,
            'line-opacity': 0.9,
          },
        });
      }

      map.on('click', TOWN_FILL, onTownClick);
      map.on('mouseenter', TOWN_FILL, setPointer);
      map.on('mouseleave', TOWN_FILL, clearPointer);
      map.on('click', GMP_FILL, onGmpClick);
      map.on('mouseenter', GMP_FILL, setPointer);
      map.on('mouseleave', GMP_FILL, clearPointer);
    };

    const styleReady = map.isStyleLoaded();
    if (styleReady) add();
    else void map.once('idle', add);

    return () => {
      if (!styleReady) map.off('idle', add);
      try {
        map.off('click', TOWN_FILL, onTownClick);
        map.off('mouseenter', TOWN_FILL, setPointer);
        map.off('mouseleave', TOWN_FILL, clearPointer);
        map.off('click', GMP_FILL, onGmpClick);
        map.off('mouseenter', GMP_FILL, setPointer);
        map.off('mouseleave', GMP_FILL, clearPointer);
        if (map.getLayer(GMP_OUTLINE)) map.removeLayer(GMP_OUTLINE);
        if (map.getLayer(GMP_FILL)) map.removeLayer(GMP_FILL);
        if (map.getSource(GMP_SOURCE)) map.removeSource(GMP_SOURCE);
        if (map.getLayer(TOWN_OUTLINE)) map.removeLayer(TOWN_OUTLINE);
        if (map.getLayer(TOWN_FILL)) map.removeLayer(TOWN_FILL);
        if (map.getSource(TOWN_SOURCE)) map.removeSource(TOWN_SOURCE);
      } catch {
        // Style already gone (e.g. WebGL context loss)
      }
    };
  }, [map, visible, snapshot, townPolygons, mapStyleVersion, onSelectTown, onSelectIncident]);

  return null;
}

export default memo(PowerOutageLayer);
