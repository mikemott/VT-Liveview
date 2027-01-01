import { useEffect, useMemo, useRef, useState, useCallback, type CSSProperties } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import './WeatherMap.css';
import TravelLayer from './components/TravelLayer';
import WeatherStationsLayer from './components/WeatherStationsLayer';
import SkiLayer from './components/SkiLayer';
import TrafficFlowLayer from './components/TrafficFlowLayer';
import CameraLayer from './components/CameraLayer';
import CameraGallery from './components/CameraGallery';
import type { TrafficCamera } from './services/cameraApi';
import { siteViewsFor } from './utils/cameraSites';
import RoadWeatherLayer from './components/RoadWeatherLayer';
import CheckRoadButton from './components/CheckRoadButton';
import HighwaySignLayer from './components/HighwaySignLayer';
import PlowLayer from './components/PlowLayer';
import type { PlowTruck } from './services/plowApi';
import type { HighwaySign } from './services/highwaySignApi';
import type { RoadWeatherStation } from './services/roadWeatherApi';
import AirQualityLayer from './components/AirQualityLayer';
import type { AirQualityMonitor } from './services/airQualityApi';
import RiverLayer from './components/RiverLayer';
import EvChargerLayer from './components/EvChargerLayer';
import FireDangerLayer from './components/FireDangerLayer';
import PowerOutageLayer from './components/PowerOutageLayer';
import FerryLayer from './components/FerryLayer';
import { FERRIES, type Ferry } from './data/ferries';
import { getFerryStatus, type FerryStatus } from './utils/ferries';
import { areaView, type FireDanger, type FireDangerArea } from './services/fireDangerApi';
import type {
  OutageIncidentView,
  OutageTownView,
  PowerOutagesSnapshot,
} from './services/powerOutageApi';
import {
  findTownCenter,
  formatOutageCount,
  shouldAutoShowOutages,
  type OutageViewport,
} from './utils/powerOutages';
import type { EvCharger } from './services/evChargerApi';
import type { RiverGauge } from './services/riverApi';
import { isFloodWarning } from './utils/rivers';
import SeasonalRoadsLayer from './components/SeasonalRoadsLayer';
import DriveRouteLayer from './components/DriveRouteLayer';
import WhatsHerePin from './components/WhatsHerePin';
import { buildLocationContext } from './utils/locationContext';
import { buildCorridorReport, corridorBounds } from './utils/corridors';
import { CORRIDORS } from './data/corridors';
import { endpointFromPlace, findDrivePlace } from './data/drivePlaces';
import FavoritesMenu from './components/FavoritesMenu';
import { InstallAppButton, InstallAppGuide, InstallAppSuggestion } from './components/InstallApp';
import { useInstallApp } from './hooks/useInstallApp';
import { useFavorites } from './hooks/useFavorites';
import { favoriteForContent, favoriteKey, type Favorite } from './utils/favorites';
import { useDriveRoute } from './hooks/useDriveRoute';
import { buildDriveReport, routeBounds } from './utils/driveReport';
import { SEASONAL_ROADS, type SeasonalRoad } from './data/seasonalRoads';
import {
  closurePoints,
  getSeasonalStatuses,
  type ClosurePoint,
  type RoadStatus,
} from './utils/seasonalRoads';
import type { TravelIncident } from './services/travelApi';
import CreemeeLayer from './components/CreemeeLayer';
import CampingLayer from './components/CampingLayer';
import CampingAreasLayer from './components/CampingAreasLayer';
import BeachLayer from './components/BeachLayer';
import type { SkiResort } from './services/skiApi';
import type { Beach } from './services/beachApi';
import type { CreemeeStand } from './services/creemeeApi';
import type { RecreationSite } from './services/recreationApi';
import type { CampingArea } from './services/campingApi';
import type { DarkSkySite } from './types/stargazing';
import { DARK_SKY_SITES } from './data/darkSkySites';
import CurrentWeather from './components/CurrentWeather';
import RadarOverlay from './components/RadarOverlay';
import ThemeToggle from './components/ThemeToggle';
import SearchBox from './components/SearchBox';
import { useSearchItems } from './hooks/useSearchItems';
import type { SearchItem } from './utils/search';
import DetailPanel from './components/DetailPanel';
import { getMapStyle, isDarkMode, readSavedTheme, saveTheme } from './utils/mapStyles';
import { resolveActiveSeason, seasonalLogoSrc } from './config/seasons';
import {
  BLOCKED_LOCATION_TITLE,
  createGeolocateControl,
  explainBlockedGeolocation,
} from './utils/mapControls';
import {
  buildUrlHash,
  parseUrlState,
  riverVisibilityFromUrl,
  type LayerId,
  type Selection,
  type PoiKind,
  type UrlState,
} from './utils/urlState';
import { describeSelection, panelShareName, shareUrl } from './utils/sharePreview';
import ShareMenu from './components/ShareMenu';
import { conditionsSummary, type ShareContent } from './utils/conditionsShare';
import { trackFeature, trackLayer } from './utils/featureUsage';
import type { MapLibreMap, DetailPanelContent, AlertFeature, ObservationStation } from './types';
import { VERMONT, INTERVALS, LIVEVIEW_STATE, layerAvailable } from './utils/constants';
import { useIsMobile } from './hooks/useIsMobile';
import { useSeasonalLayers } from './hooks/useSeasonalLayers';
import { useVisibleInterval } from './hooks/useVisibleInterval';
import { SEASONAL_LAYERS } from './config/seasonalLayers';
import { X, Mail, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import RightNow from './components/RightNow';
import NearMeButton from './components/NearMeButton';
import { buildNearMe } from './utils/nearMe';
import { rightNowItems, type RightNowItem } from './utils/rightNow';
import { suggestLayers, shouldLoadPlowSuggestions } from './utils/layerSuggestions';
import { panelPoint } from './utils/panelPoint';
import { sheetHeights } from './utils/bottomSheet';
import { panelItemKey } from './utils/panelItemKey';
import BottomSheet, { type SheetDetent } from './components/BottomSheet';
import AlertPopup from './components/AlertPopup';
import { alertBounds, alertKey, severityColor, sortAlerts } from './utils/alerts';
import { fetchMergedAlerts, type MergedAlertData } from './services/graphqlClient';

// =============================================================================
// Types
// =============================================================================

interface MapCenterState {
  lat: number;
  lng: number;
}

// =============================================================================
// Constants
// =============================================================================

/**
 * Below this zoom (statewide and regional views) conditions and places draw as
 * compact icons, keeping higher-priority layers prominent (utils/mapMarker.css)
 */
const COMPACT_BELOW_ZOOM = 9;

const VERMONT_CENTER = {
  lng: VERMONT.centerLng,
  lat: VERMONT.centerLat,
  zoom: VERMONT.centerZoom,
};

// =============================================================================
// Helper Functions
// =============================================================================

// Get Lucide icon based on severity - defined outside component for performance
// Stable identity for an alert across refetches (merged alert ids are stable, FINDINGS H1)
/** The layer that loads each kind of point of interest (shared links) */
const POI_LAYER: Partial<Record<PoiKind, string>> = {
  ski: 'skiResorts',
  beach: 'beachSites',
  creemee: 'creemeeStands',
  camp: 'campingSites',
  park: 'campingSites',
};

// The open alert's area (VTL-85)
const HIGHLIGHT_SOURCE = 'alert-highlight';
const HIGHLIGHT_FILL = 'alert-highlight-fill';
const HIGHLIGHT_BORDER = 'alert-highlight-border';

// =============================================================================
// Component
// =============================================================================

interface WeatherMapProps {
  /** Called when the map can't be created (e.g. WebGL context failure). */
  onMapUnavailable?: (reason: string) => void;
}

/** Hold this long on a touch screen to drop a "What's here?" pin (VTL-65) */
const LONG_PRESS_MS = 550;
/** True for an event that started on a map marker (or the "What's here?" pin) */
function fromMarker(event: Event): boolean {
  // The dispatch path, not target.closest(): React may already have removed the
  // target (the pin's button re-renders on click) before the map sees the event
  return event
    .composedPath()
    .some((node) => node instanceof Element && node.classList.contains('maplibregl-marker'));
}
/** Shown once per browser on the first plain map click */
const WHATS_HERE_HINT_KEY = 'vtl:whats-here-hint';

function WeatherMap({ onMapUnavailable }: WeatherMapProps = {}) {
  const mapContainer = useRef<HTMLDivElement>(null);
  // Ref so the init effect doesn't re-run when the callback identity changes
  const onMapUnavailableRef = useRef(onMapUnavailable);
  useEffect(() => {
    onMapUnavailableRef.current = onMapUnavailable;
  }, [onMapUnavailable]);
  const map = useRef<MapLibreMap | null>(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  // Map view, layers and selection from a shared link (read once, VTL-52)
  const [initialUrlState] = useState<UrlState>(() => parseUrlState(window.location.hash));
  // Stable (from state): the map is created from this; later URL changes go through hashchange
  const initialView = initialUrlState.view ?? VERMONT_CENTER;
  // A selection from the link waits here until its data has loaded
  const pendingSelection = useRef<Selection | undefined>(initialUrlState.selection);
  // EV chargers fetch only when shown or searched, or to open a linked station
  const [evLinked, setEvLinked] = useState(initialUrlState.selection?.type === 'ev');
  const [currentZoom, setCurrentZoom] = useState(initialView.zoom);
  const [savedTheme] = useState<boolean | null>(() => readSavedTheme());
  const [isDark, setIsDark] = useState(() => savedTheme ?? isDarkMode());
  const [manualThemeOverride, setManualThemeOverride] = useState(() => savedTheme !== null);
  const [mapSeason] = useState(() => resolveActiveSeason());
  useEffect(() => {
    document.documentElement.dataset.season = mapSeason;
    return () => {
      delete document.documentElement.dataset.season;
    };
  }, [mapSeason]);
  const [weatherBottom, setWeatherBottom] = useState<number | null>(null);
  const [mapStyleVersion, setMapStyleVersion] = useState(0); // Track map style changes
  const [alerts, setAlerts] = useState<AlertFeature[]>([]);
  // True after the first alerts fetch settles (a shared alert link waits for it)
  const [alertsLoaded, setAlertsLoaded] = useState(false);
  const [alertsUnavailable, setAlertsUnavailable] = useState(false);
  // Alerts the user dismissed; kept across refetches so they don't reappear
  const [dismissedAlertKeys, setDismissedAlertKeys] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const visibleAlerts = useMemo(
    () => alerts.filter((a) => !dismissedAlertKeys.has(alertKey(a))),
    [alerts, dismissedAlertKeys],
  );
  const sortedAlerts = useMemo(() => sortAlerts(visibleAlerts), [visibleAlerts]);
  // The alert whose area is shaded (VTL-85): picked in the popup, on the map or by link
  const [selectedAlertKey, setSelectedAlertKey] = useState<string | null>(null);

  // Refs to avoid stale closures in WebGL context event listeners
  const isDarkRef = useRef(isDark);

  // Keep refs in sync
  useEffect(() => {
    isDarkRef.current = isDark;
  }, [isDark]);

  const [mapCenter, setMapCenter] = useState<MapCenterState>({
    lat: initialView.lat,
    lng: initialView.lng,
  });
  const [outageViewport, setOutageViewport] = useState<OutageViewport | null>(null);
  // Unified layer visibility state
  // null = auto (follow season), true = forced on, false = forced off
  // Layers that show themselves while something is happening, until the user
  // toggles them (VTL-81): rivers while flooding
  const [autoShown, setAutoShown] = useState<Record<string, boolean>>({});
  const setAutoShow = useCallback((layerId: string, on: boolean): void => {
    setAutoShown((prev) => (prev[layerId] === on ? prev : { ...prev, [layerId]: on }));
  }, []);
  const [layerVisibility, setLayerVisibility] = useState<Record<string, boolean | null>>(() => {
    const defaults: Record<string, boolean | null> = {
      weatherStations: true, // Core layer - always on by default
      skiResorts: false, // Off by default - user can enable manually
      creemeeStands: false, // Off by default - user can enable manually (was null for auto-show)
      campingSites: false, // Off by default - user can enable manually
      beachSites: false, // Off by default - user can enable manually
      trafficCameras: false, // Off by default (VTL-56)
      roadWeather: false, // Off by default: stations, traffic and collisions only
      highwaySigns: false, // Off by default, like the other road layers
      plowTrucks: false,
      airQuality: false, // Off by default (VTL-76)
      riverGauges: null, // Auto: only observed or forecast flooding gauges
      evChargers: false, // Off by default (VTL-81)
      fireDanger: false, // Off by default: fall ratings sit at High for weeks, so auto-show kept it on
      powerOutages: false, // Optional; major events surface in Right now instead
      ferries: false, // Off by default (VTL-81)
      seasonalRoads: false, // Off by default: stations, traffic and collisions only
    };
    const fromUrl = initialUrlState.layers;
    // River auto mode must not be inferred from a snapshot of visible layers.
    // Legacy hashes cannot distinguish automatic flooding from manual display.
    const riverGauges = riverVisibilityFromUrl(initialUrlState);
    if (!fromUrl) return { ...defaults, riverGauges };
    return {
      ...Object.fromEntries(Object.keys(defaults).map((id) => [id, fromUrl.has(id as LayerId)])),
      riverGauges,
    };
  });
  const [showStargazing, setShowStargazing] = useState(
    () => layerAvailable('stargazing') && (initialUrlState.layers?.has('stargazing') ?? false),
  );
  const [showTrafficFlow, setShowTrafficFlow] = useState(
    () => initialUrlState.layers?.has('trafficFlow') ?? true,
  );

  // Camping sub-filter state
  const [showCampgrounds, setShowCampgrounds] = useState(true);
  const [showBackcountrySites, setShowBackcountrySites] = useState(false);

  // Camping counts
  const [campgroundCount, setCampgroundCount] = useState(0);
  const [backcountryCount, setBackcountryCount] = useState(0);

  // Seasonal layers hook
  const { isInSeason } = useSeasonalLayers();

  // Calculate actual layer visibility (user override or auto based on season)
  const isLayerVisible = useCallback(
    (layerId: string): boolean => {
      if (!layerAvailable(layerId)) return false;
      const manualToggle = layerVisibility[layerId] ?? null;

      // If user has manually toggled, respect that
      if (manualToggle !== null) return manualToggle;

      if (layerId in autoShown) return autoShown[layerId]!;

      // Otherwise, check if it's a seasonal layer and if it's in season
      const seasonalConfig = SEASONAL_LAYERS.find((l) => l.id === layerId);
      if (seasonalConfig) {
        return isInSeason(seasonalConfig);
      }

      // Non-seasonal layers default to false if not in visibility state
      return false;
    },
    [layerVisibility, isInSeason, autoShown],
  );

  // Mobile responsiveness
  const isMobile = useIsMobile();
  const installApp = useInstallApp();
  const [controlsCollapsed, setControlsCollapsed] = useState(false);
  // Phone: the bottom sheet's height; it rests at "peek" (search and layers that are on)
  const [sheetDetent, setSheetDetent] = useState<SheetDetent>('peek');
  const [sheetPeek, setSheetPeek] = useState(140);
  // Phone: the detail card's own sheet; each new item opens at half height
  const [cardDetent, setCardDetent] = useState<SheetDetent>('half');
  const [cardPeek, setCardPeek] = useState(80);
  // Phone: the row of layers that are on, in the sheet's header; TravelLayer portals into it
  const [chipStripEl, setChipStripEl] = useState<HTMLDivElement | null>(null);

  // DetailPanel state
  const [detailPanelContent, setDetailPanelContent] = useState<DetailPanelContent>(null);
  const { favorites, toggleFavorite } = useFavorites();
  // "What's here?" pin dropped by long-press / right-click (VTL-65)
  const [droppedPin, setDroppedPin] = useState<{ lat: number; lng: number } | null>(null);
  // Map event handlers are bound once at map creation; they reach these through refs
  const mapClickActionsRef = useRef<{
    onEmptyClick: () => void;
    onDropPin: (p: { lat: number; lng: number }) => void;
  }>({
    onEmptyClick: () => {},
    onDropPin: () => {},
  });
  // Short-lived message over the map (e.g. why "Locate me" didn't work)
  // `id` makes a repeated identical message a new notice (restarts the timer)
  const [mapNotice, setMapNotice] = useState<{ text: string; id: number } | null>(null);
  const showMapNotice = useCallback((text: string): void => {
    setMapNotice({ text, id: Date.now() + Math.random() });
  }, []);
  const showMapNoticeRef = useRef(showMapNotice);
  // "Conditions near me" asks the map's locate control for a position
  const geolocateRef = useRef<maplibregl.GeolocateControl | null>(null);
  const [locating, setLocating] = useState(false);
  useEffect(() => {
    if (!mapNotice) return;
    const timer = setTimeout(() => setMapNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [mapNotice]);

  // Shade an alert's area (highlight effect below) and zoom out to it
  const selectAlert = useCallback((alert: AlertFeature): void => {
    setSelectedAlertKey(alertKey(alert));
    const bounds = alertBounds(alert.geometry);
    // Backed out for context
    if (bounds) map.current?.fitBounds(bounds, { padding: 120, duration: 1500, maxZoom: 11 });
  }, []);

  // From the popup: shade the area and leave the map in view; again to clear
  const handleAlertSelect = useCallback(
    (alert: AlertFeature): void => {
      if (selectedAlertKey === alertKey(alert)) setSelectedAlertKey(null);
      else selectAlert(alert);
    },
    [selectedAlertKey, selectAlert],
  );

  // Shade, zoom and open in the side panel (shared links, "What's here?", Details)
  const handleAlertClick = useCallback(
    (alert: AlertFeature): void => {
      // Lower the phone sheet so the alert area is in view
      if (isMobile) setSheetDetent('peek');
      selectAlert(alert);
      setDetailPanelContent({ type: 'alert', data: alert });
    },
    [isMobile, selectAlert],
  );

  // Convert MergedAlertData to AlertFeature format for map display
  const mergedAlertToFeature = useCallback(
    (alert: MergedAlertData): AlertFeature => ({
      type: 'Feature',
      properties: {
        id: alert.id,
        event: alert.event,
        headline: alert.headline,
        severity: alert.severity,
        certainty: alert.certainty,
        urgency: alert.urgency,
        areaDesc: alert.areaDesc,
        description: alert.description,
        instruction: alert.instruction,
        effective: alert.effective,
        expires: alert.expires,
        mergedFrom: alert.mergedFrom,
        affectedZoneIds: alert.affectedZoneIds,
      },
      geometry: alert.geometry,
    }),
    [],
  );

  // Fetch merged weather alerts from backend
  const fetchAlertsFromBackend = useCallback(async (): Promise<void> => {
    try {
      const mergedAlerts = await fetchMergedAlerts(LIVEVIEW_STATE);
      setAlerts(mergedAlerts.map(mergedAlertToFeature));
      setAlertsUnavailable(false);
      // Only after success: a failed fetch must not discard a pending shared alert
      setAlertsLoaded(true);
    } catch (error) {
      setAlertsUnavailable(true);
      if (import.meta.env.DEV) {
        console.error('Error fetching merged alerts:', error);
      }
    }
  }, [mergedAlertToFeature]);

  const handleDismissAlert = useCallback((alert: AlertFeature): void => {
    const key = alertKey(alert);
    setDismissedAlertKeys((prev) => new Set(prev).add(key));
    setSelectedAlertKey((selected) => (selected === key ? null : selected));
    setDetailPanelContent((content) =>
      content?.type === 'alert' && alertKey(content.data) === key ? null : content,
    );
  }, []);

  // Alerts change through the day: refresh while the page is visible
  useVisibleInterval(() => {
    if (mapLoaded) void fetchAlertsFromBackend();
  }, INTERVALS.ALERTS_REFRESH);

  // The selected alert shades its area (VTL-85), until it's cleared, dismissed or expires
  const highlightedAlert = useMemo(
    () => visibleAlerts.find((a) => alertKey(a) === selectedAlertKey) ?? null,
    [selectedAlertKey, visibleAlerts],
  );
  useEffect(() => {
    const m = map.current;
    const geometry = highlightedAlert?.geometry;
    if (!m || !mapLoaded || !geometry) return;
    const color = severityColor(highlightedAlert.properties.severity);
    const add = (): void => {
      if (!m.getSource(HIGHLIGHT_SOURCE)) {
        m.addSource(HIGHLIGHT_SOURCE, {
          type: 'geojson',
          data: { type: 'Feature', properties: {}, geometry },
        });
      }
      if (!m.getLayer(HIGHLIGHT_FILL)) {
        m.addLayer({
          id: HIGHLIGHT_FILL,
          type: 'fill',
          source: HIGHLIGHT_SOURCE,
          paint: { 'fill-color': color, 'fill-opacity': 0.25 },
        });
      }
      if (!m.getLayer(HIGHLIGHT_BORDER)) {
        m.addLayer({
          id: HIGHLIGHT_BORDER,
          type: 'line',
          source: HIGHLIGHT_SOURCE,
          paint: { 'line-color': color, 'line-width': 4, 'line-opacity': 0.9 },
        });
      }
    };
    // A style swap or WebGL context loss can leave the style loading (VTL-84)
    const styleReady = m.isStyleLoaded();
    if (styleReady) add();
    else void m.once('idle', add);
    return () => {
      if (!styleReady) m.off('idle', add);
      try {
        if (m.getLayer(HIGHLIGHT_BORDER)) m.removeLayer(HIGHLIGHT_BORDER);
        if (m.getLayer(HIGHLIGHT_FILL)) m.removeLayer(HIGHLIGHT_FILL);
        if (m.getSource(HIGHLIGHT_SOURCE)) m.removeSource(HIGHLIGHT_SOURCE);
      } catch {
        // No style after a context loss: nothing left to remove
      }
    };
  }, [mapLoaded, mapStyleVersion, highlightedAlert]);

  // Initialize map with Protomaps basemap
  useEffect(() => {
    if (map.current || !mapContainer.current) return;

    // Create map with Protomaps style. The constructor throws when a WebGL
    // context can't be created (the up-front check in App can pass while the
    // real context still fails, e.g. blocklisted drivers).
    try {
      map.current = new maplibregl.Map({
        container: mapContainer.current,
        style: getMapStyle(isDark, mapSeason),
        center: [initialView.lng, initialView.lat],
        zoom: initialView.zoom,
        minZoom: 5.5, // Allow zooming out to see regional weather patterns
        maxZoom: 18, // Allow detailed street-level zoom
        maxBounds: [
          [-77.5, 40.5], // Southwest corner - extends into NY for weather context
          [-68.5, 47.5], // Northeast corner - includes northern Maine/Quebec border
        ],
      });
    } catch (error) {
      map.current = null;
      onMapUnavailableRef.current?.(
        error instanceof Error ? error.message : 'The map could not be created',
      );
      return;
    }

    geolocateRef.current = createGeolocateControl((message) => showMapNoticeRef.current(message));
    map.current.addControl(geolocateRef.current, 'bottom-right');
    explainBlockedGeolocation(map.current.getContainer());

    // Expose map for debugging
    (window as { map?: MapLibreMap }).map = map.current;

    // Handle WebGL context loss/restore
    // This is critical for preventing layer disappearance on GPU throttling
    const canvas = map.current.getCanvas();

    canvas.addEventListener('webglcontextlost', (e) => {
      console.warn('WebGL context lost - preventing default to allow recovery');
      e.preventDefault(); // Prevent context from being permanently lost
    });

    canvas.addEventListener('webglcontextrestored', () => {
      console.log('WebGL context restored - triggering style reload to recreate layers');
      if (map.current) {
        // Force style reload to recreate all layers
        // This will trigger 'style.load' events that custom layers listen to
        const currentCenter = map.current.getCenter();
        const currentZoom = map.current.getZoom();

        // Use refs to get latest values (avoid stale closure)
        map.current.setStyle(getMapStyle(isDarkRef.current, mapSeason));

        // once() with a listener returns the map, not a promise; its typing is a union
        void map.current.once('style.load', () => {
          if (!map.current) return;
          map.current.setCenter(currentCenter);
          map.current.setZoom(currentZoom);

          // Same as a theme swap: layers keyed on mapStyleVersion re-add themselves
          setMapStyleVersion((v) => v + 1);
        });
      }
    });

    // Debug tile loading
    map.current.on('error', (e) => {
      if (import.meta.env.DEV) {
        console.error('Map error:', e);
      }
    });

    map.current.on('data', (e) => {
      if (import.meta.env.DEV && e.dataType === 'source' && e.sourceDataType === 'metadata') {
        // Cast to access sourceId which exists on source data events
        const sourceEvent = e as { sourceId?: string };
        if (import.meta.env.DEV) {
          console.log('Source loaded:', sourceEvent.sourceId);
        }
      }
    });

    const updateOutageViewport = (): void => {
      const bounds = map.current?.getBounds();
      if (!bounds) return;
      setOutageViewport({
        west: bounds.getWest(),
        south: bounds.getSouth(),
        east: bounds.getEast(),
        north: bounds.getNorth(),
      });
    };
    map.current.on('resize', updateOutageViewport);
    map.current.on('load', () => {
      updateOutageViewport();
      if (import.meta.env.DEV) {
        console.log('WeatherMap: Map load event fired');
      }

      // MapLibre opens the compact credit on load and only folds it to the (i)
      // button on the first drag; on phones it sat behind the bottom search bar
      // (VTL-93). Fold it now, the same way a drag does.
      mapContainer.current
        ?.querySelector('.maplibregl-ctrl-attrib.maplibregl-compact')
        ?.classList.remove('maplibregl-compact-show');

      if (import.meta.env.DEV && map.current) {
        console.log('Map loaded!', {
          sources: Object.keys(map.current.getStyle().sources || {}),
          layers: (map.current.getStyle().layers || []).length,
          firstLayer: (map.current.getStyle().layers || [])[0],
        });
      }

      try {
        setLoading(false);
        setMapLoaded(true);
        if (import.meta.env.DEV) {
          console.log('WeatherMap: mapLoaded state set to true');
        }
        void fetchAlertsFromBackend();
      } catch (error) {
        if (import.meta.env.DEV) {
          console.error('WeatherMap: Error in load callback:', error);
        }
      }
    });

    // Track zoom changes
    map.current.on('zoom', () => {
      if (map.current) {
        setCurrentZoom(map.current.getZoom());
      }
    });

    // Track map center changes (debounced)
    let moveEndTimeout: ReturnType<typeof setTimeout>;
    map.current.on('moveend', () => {
      clearTimeout(moveEndTimeout);
      moveEndTimeout = setTimeout(() => {
        if (map.current) {
          const center = map.current.getCenter();
          setMapCenter({ lat: center.lat, lng: center.lng });
          updateOutageViewport();
        }
      }, INTERVALS.MAP_MOVE_DEBOUNCE);
    });

    // Set when a long-press drops the pin: the tap that ends the press still
    // fires a click, which must not close the pin it just dropped (VTL-65)
    let longPressed = false;

    // Map click handler - show historical data or clear alert highlight
    map.current.on('click', (e) => {
      if (!map.current) return;
      if (longPressed) {
        longPressed = false;
        return;
      }
      // Clicks on markers or the "What's here?" pin are theirs, not the map's
      if (fromMarker(e.originalEvent)) return;

      // Check if clicking on any interactive feature (alerts, highlights)
      // Filter to only layers that exist to avoid MapLibre errors
      const interactiveLayers = [
        'alert-highlight-fill',
        'alert-highlight-border',
        'incident-highlight',
        'incident-highlight-outline',
      ].filter((layerId) => map.current?.getLayer(layerId));

      const features =
        interactiveLayers.length > 0
          ? map.current.queryRenderedFeatures(e.point, { layers: interactiveLayers })
          : [];
      const clickedOnFeature = features.length > 0;

      // A plain click on empty map closes things (VTL-65); "What's here?" is
      // a deliberate long-press / right-click instead
      if (!clickedOnFeature) {
        mapClickActionsRef.current.onEmptyClick();

        // Clear alert highlight
        if (map.current.getLayer('alert-highlight-border')) {
          map.current.removeLayer('alert-highlight-border');
        }
        if (map.current.getLayer('alert-highlight-fill')) {
          map.current.removeLayer('alert-highlight-fill');
        }
        if (map.current.getSource('alert-highlight')) {
          map.current.removeSource('alert-highlight');
        }
      }
    });

    // "What's here?": right-click on desktop, long-press on touch screens (VTL-65)
    map.current.on('contextmenu', (e) => {
      e.preventDefault();
      if (fromMarker(e.originalEvent)) return;
      mapClickActionsRef.current.onDropPin({ lat: e.lngLat.lat, lng: e.lngLat.lng });
    });
    let pressTimer: ReturnType<typeof setTimeout> | null = null;
    let pressStart: { x: number; y: number } | null = null;
    const cancelPress = (): void => {
      if (pressTimer) clearTimeout(pressTimer);
      pressTimer = null;
      pressStart = null;
    };
    map.current.on('touchstart', (e) => {
      cancelPress();
      longPressed = false;
      if (e.originalEvent.touches.length !== 1 || fromMarker(e.originalEvent)) return;
      const { lngLat, point } = e;
      pressStart = { x: point.x, y: point.y };
      pressTimer = setTimeout(() => {
        pressTimer = null;
        longPressed = true;
        mapClickActionsRef.current.onDropPin({ lat: lngLat.lat, lng: lngLat.lng });
      }, LONG_PRESS_MS);
    });
    map.current.on('touchmove', (e) => {
      // A drag, not a press
      if (pressStart && Math.hypot(e.point.x - pressStart.x, e.point.y - pressStart.y) > 10) {
        cancelPress();
      }
    });
    map.current.on('touchend', cancelPress);
    map.current.on('touchcancel', cancelPress);
    map.current.on('movestart', cancelPress);

    return () => {
      if (map.current) {
        map.current.remove();
        map.current = null;
      }
    };
  }, [fetchAlertsFromBackend, isDark, initialView, mapSeason]);

  // Check theme based on daylight hours and update automatically (only if user hasn't manually overridden)
  useEffect(() => {
    // Skip automatic updates if user has manually set theme
    if (manualThemeOverride) return;

    // Check theme every minute to catch sunrise/sunset transitions
    const checkTheme = (): void => {
      const shouldBeDark = isDarkMode();
      if (shouldBeDark !== isDark) {
        setIsDark(shouldBeDark);
      }
    };

    // Check immediately; the visible-only interval below handles the rest
    checkTheme();
  }, [isDark, manualThemeOverride]);
  useVisibleInterval(() => {
    if (manualThemeOverride) return;
    const shouldBeDark = isDarkMode();
    if (shouldBeDark !== isDark) setIsDark(shouldBeDark);
  }, INTERVALS.THEME_CHECK);

  // Update map style when theme changes (debounced to prevent race conditions)
  useEffect(() => {
    if (!map.current || !mapLoaded) return;

    // Debounce theme changes to prevent rapid toggling from destroying layers
    const debounceTimer = setTimeout(() => {
      if (!map.current) return;

      // Get current center and zoom
      const center = map.current.getCenter();
      const zoom = map.current.getZoom();

      // Set new style
      map.current.setStyle(getMapStyle(isDark, mapSeason));

      // Restore center and zoom after style load
      void map.current.once('style.load', () => {
        if (!map.current) return;

        map.current.setCenter(center);
        map.current.setZoom(zoom);

        // Increment mapStyleVersion to trigger radar layer recreation
        setMapStyleVersion((v) => v + 1);
      });
    }, 150); // 150ms debounce - prevents rapid toggles from stacking

    return () => clearTimeout(debounceTimer);
    // TODO(VTL-45 C1): theme handling is entangled with map init (see docs/review/FINDINGS.md)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDark]); // ONLY run when theme actually changes, not when map loads or alerts change

  // Toggle theme manually
  const toggleTheme = useCallback((): void => {
    setIsDark((prev) => {
      const next = !prev;
      saveTheme(next);
      return next;
    });
    setManualThemeOverride(true); // User has manually set the theme
  }, []);

  // Toggle layer visibility (unified function)
  const toggleLayer = useCallback(
    (layerId: string): void => {
      trackLayer(layerId);
      setLayerVisibility((prev) => {
        const current = prev[layerId];

        // Rivers: Auto (flooding only) → All → Off → Auto.
        if (layerId === 'riverGauges') {
          if (current === null) return { ...prev, [layerId]: true };
          if (current === true) return { ...prev, [layerId]: false };
          return { ...prev, [layerId]: null };
        }

        // Cycle: null (auto) → true (on) → false (off) → null (auto)
        // For core layers (always true/false), just toggle between true/false
        const seasonalConfig = SEASONAL_LAYERS.find((l) => l.id === layerId);

        if (seasonalConfig) {
          // Seasonal layer: cycle through null → true → false → null
          if (current === null) return { ...prev, [layerId]: true };
          if (current === true) return { ...prev, [layerId]: false };
          return { ...prev, [layerId]: null };
        } else if (current === null) {
          // Auto layer: the first tap flips what's shown
          return { ...prev, [layerId]: !(autoShown[layerId] ?? false) };
        } else {
          // Core layer: simple boolean toggle
          return { ...prev, [layerId]: !current };
        }
      });
    },
    [autoShown],
  );

  // Convenience functions for backward compatibility
  const toggleWeatherStations = useCallback((): void => {
    toggleLayer('weatherStations');
  }, [toggleLayer]);

  const toggleSkiResorts = useCallback((): void => {
    toggleLayer('skiResorts');
  }, [toggleLayer]);

  const toggleCreemeeStands = useCallback((): void => {
    toggleLayer('creemeeStands');
  }, [toggleLayer]);

  const toggleCampingSites = useCallback((): void => {
    toggleLayer('campingSites');
  }, [toggleLayer]);

  const toggleBeachSites = useCallback((): void => {
    toggleLayer('beachSites');
  }, [toggleLayer]);

  // Toggle stargazing visibility
  const toggleStargazing = useCallback((): void => {
    trackLayer('stargazing');
    setShowStargazing((prev) => !prev);
  }, []);

  // Toggle traffic flow visibility
  const toggleTrafficFlow = useCallback((): void => {
    trackLayer('trafficFlow');
    setShowTrafficFlow((prev) => !prev);
  }, []);

  // Handle weather station click - memoized to prevent marker recreation
  const handleStationClick = useCallback((station: ObservationStation): void => {
    setDetailPanelContent({ type: 'station', data: station });
  }, []);

  // ===========================================================================
  // Shareable URL (VTL-52)
  // ===========================================================================

  // What the detail panel shows, as a URL selection (incidents aren't shareable yet)
  const currentSelection = useMemo((): Selection | undefined => {
    switch (detailPanelContent?.type) {
      case 'station':
        return { type: 'station', id: detailPanelContent.data.id };
      case 'camera':
        return { type: 'camera', id: detailPanelContent.data.id };
      case 'roadWeather':
        return { type: 'roadwx', id: detailPanelContent.data.id };
      case 'highwaySign':
        return { type: 'sign', id: detailPanelContent.data.id };
      case 'corridor':
        return { type: 'corridor', id: detailPanelContent.id };
      case 'drive':
        if (
          detailPanelContent.from &&
          detailPanelContent.to &&
          !detailPanelContent.from.isUserLocation &&
          !detailPanelContent.to.isUserLocation &&
          findDrivePlace(detailPanelContent.from.id) &&
          findDrivePlace(detailPanelContent.to.id)
        ) {
          return {
            type: 'drive',
            from: detailPanelContent.from.id,
            to: detailPanelContent.to.id,
          };
        }
        return undefined;
      case 'airQuality':
        return { type: 'aq', id: detailPanelContent.data.id };
      case 'river':
        return { type: 'river', id: detailPanelContent.data.id };
      case 'evCharger':
        return { type: 'ev', id: detailPanelContent.data.id };
      case 'fireDanger':
        return { type: 'fire', id: detailPanelContent.data.id };
      case 'outageTown':
        return { type: 'outage', id: detailPanelContent.data.id };
      case 'outageIncident':
        return { type: 'outage-inc', id: detailPanelContent.data.id };
      case 'ski':
        return { type: 'poi', kind: 'ski', id: detailPanelContent.data.id };
      case 'beach':
        return { type: 'poi', kind: 'beach', id: detailPanelContent.data.id };
      case 'creemee':
        return { type: 'poi', kind: 'creemee', id: detailPanelContent.data.id };
      case 'campground':
        return { type: 'poi', kind: 'camp', id: detailPanelContent.data.id };
      case 'campingArea':
        return { type: 'poi', kind: 'park', id: detailPanelContent.data.id };
      case 'darkSky':
        return { type: 'poi', kind: 'darksky', id: detailPanelContent.data.id };
      case 'seasonalRoad':
        return { type: 'road', id: detailPanelContent.data.id };
      case 'ferry':
        return { type: 'ferry', id: detailPanelContent.data.id };
      case 'alert':
        return detailPanelContent.data.properties.id
          ? { type: 'alert', id: detailPanelContent.data.properties.id }
          : undefined;
      case 'location':
        return { type: 'location', ...detailPanelContent.coordinates };
      default:
        return undefined;
    }
  }, [detailPanelContent]);

  const activeLayers = useMemo((): Set<LayerId> => {
    const on = new Set<LayerId>();
    (
      [
        'weatherStations',
        'skiResorts',
        'creemeeStands',
        'campingSites',
        'beachSites',
        'trafficCameras',
        'roadWeather',
        'highwaySigns',
        'plowTrucks',
        'airQuality',
        'riverGauges',
        'evChargers',
        'fireDanger',
        'powerOutages',
        'ferries',
        'seasonalRoads',
      ] as const
    )
      .filter((id) => isLayerVisible(id))
      .forEach((id) => on.add(id));
    if (showTrafficFlow) on.add('trafficFlow');
    if (showStargazing) on.add('stargazing');
    return on;
  }, [isLayerVisible, showTrafficFlow, showStargazing]);

  const riverVisibility = layerVisibility.riverGauges;

  // Keep the address bar in sync (replaceState: no history entries, no hashchange)
  useEffect(() => {
    if (!mapLoaded) return;
    const timer = setTimeout(() => {
      const hash = buildUrlHash({
        view: { zoom: currentZoom, lat: mapCenter.lat, lng: mapCenter.lng },
        layers: activeLayers,
        riverMode: riverVisibility === null ? 'auto' : riverVisibility ? 'all' : 'off',
        // Keep a not-yet-resolved selection from the link in the URL
        selection: currentSelection ?? pendingSelection.current,
      });
      if (hash !== window.location.hash) {
        window.history.replaceState(
          null,
          '',
          `${window.location.pathname}${window.location.search}${hash}`,
        );
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [mapLoaded, currentZoom, mapCenter, activeLayers, currentSelection, riverVisibility]);

  // Seasonal road closures (VTL-55): 511 full closures override the calendar
  const [closures, setClosures] = useState<ClosurePoint[]>([]);
  const closuresRef = useRef(closures);
  useEffect(() => {
    closuresRef.current = closures;
  }, [closures]);
  const [incidents, setIncidents] = useState<TravelIncident[]>([]);
  const handleIncidentsLoaded = useCallback((loaded: TravelIncident[]): void => {
    setIncidents(loaded);
    const next = closurePoints(loaded);
    // Same closures: keep the array so the road layer doesn't redraw
    setClosures((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  }, []);
  const handleSeasonalRoadClick = useCallback((road: SeasonalRoad, status: RoadStatus): void => {
    setDetailPanelContent({ type: 'seasonalRoad', data: road, status });
  }, []);
  // An open road panel follows 511 closure changes
  const panelContent = useMemo((): DetailPanelContent => {
    if (detailPanelContent?.type !== 'seasonalRoad') return detailPanelContent;
    const status = getSeasonalStatuses(closures).get(detailPanelContent.data.id);
    return status ? { ...detailPanelContent, status } : detailPanelContent;
  }, [detailPanelContent, closures]);
  /** Open a road's panel with its current status (search, shared links). */
  // Ferries are static data (VTL-81): open from links and search right away
  const openFerry = useCallback((id: string): void => {
    const ferry = FERRIES.find((f) => f.id === id);
    if (ferry) setDetailPanelContent({ type: 'ferry', data: ferry, status: getFerryStatus(ferry) });
  }, []);
  const handleFerryClick = useCallback((ferry: Ferry, status: FerryStatus): void => {
    setDetailPanelContent({ type: 'ferry', data: ferry, status });
  }, []);

  const openSeasonalRoad = useCallback((id: string): void => {
    const road = SEASONAL_ROADS.find((r) => r.id === id);
    const status = road && getSeasonalStatuses(closuresRef.current).get(road.id);
    if (road && status) setDetailPanelContent({ type: 'seasonalRoad', data: road, status });
  }, []);

  // Points of interest in the side panel (VTL-64): latest items per layer,
  // for shared links (sel=<kind>:<id>) and search
  const poiItems = useRef<{
    ski: SkiResort[];
    beach: Beach[];
    creemee: CreemeeStand[];
    camp: RecreationSite[];
    park: CampingArea[];
  }>({ ski: [], beach: [], creemee: [], camp: [], park: [] });

  const poiContent = useCallback((kind: PoiKind, id: string): DetailPanelContent => {
    const items = poiItems.current;
    const find = <T extends { id: string }>(list: T[]): T | undefined =>
      list.find((x) => x.id === id);
    switch (kind) {
      case 'ski': {
        const data = find(items.ski);
        return data ? { type: 'ski', data } : null;
      }
      case 'beach': {
        const data = find(items.beach);
        return data ? { type: 'beach', data } : null;
      }
      case 'creemee': {
        const data = find(items.creemee);
        return data ? { type: 'creemee', data } : null;
      }
      case 'camp': {
        const data = find(items.camp);
        return data ? { type: 'campground', data } : null;
      }
      case 'park': {
        const data = find(items.park);
        return data ? { type: 'campingArea', data } : null;
      }
      case 'darksky': {
        const data = DARK_SKY_SITES.find((x) => x.id === id);
        return data ? { type: 'darkSky', data } : null;
      }
    }
  }, []);

  /** Open now if the item is loaded; otherwise wait for its layer's data */
  const openPoi = useCallback(
    (kind: PoiKind, id: string): void => {
      const content = poiContent(kind, id);
      if (content) {
        pendingSelection.current = undefined;
        setDetailPanelContent(content);
      } else {
        pendingSelection.current = { type: 'poi', kind, id };
        // Its layer only loads while visible: a shared link may have it off
        const layer = POI_LAYER[kind];
        if (layer) setLayerVisibility((prev) => ({ ...prev, [layer]: true }));
        // Backcountry areas also need their sub-toggle
        if (kind === 'park') setShowBackcountrySites(true);
      }
    },
    [poiContent],
  );

  /** A layer's items arrived: remember them and open a waiting selection */
  const poiLoaded = useCallback(
    (kind: Exclude<PoiKind, 'darksky'>, items: { id: string }[]): void => {
      (poiItems.current as Record<string, { id: string }[]>)[kind] = items;
      const pending = pendingSelection.current;
      if (pending?.type !== 'poi' || pending.kind !== kind) return;
      pendingSelection.current = undefined;
      const content = poiContent(kind, pending.id);
      if (content) setDetailPanelContent(content);
    },
    [poiContent],
  );

  const onSkiLoaded = useCallback((r: SkiResort[]) => poiLoaded('ski', r), [poiLoaded]);
  const onBeachLoaded = useCallback((b: Beach[]) => poiLoaded('beach', b), [poiLoaded]);
  const onCreemeeLoaded = useCallback((c: CreemeeStand[]) => poiLoaded('creemee', c), [poiLoaded]);
  const onCampgroundsLoaded = useCallback(
    (sites: RecreationSite[]) => {
      setCampgroundCount(sites.length);
      poiLoaded('camp', sites);
    },
    [poiLoaded],
  );
  const onCampingAreasLoaded = useCallback(
    (areas: CampingArea[]) => {
      setBackcountryCount(areas.reduce((sum, a) => sum + a.siteCount, 0));
      poiLoaded('park', areas);
    },
    [poiLoaded],
  );

  const selectSki = useCallback(
    (data: SkiResort) => setDetailPanelContent({ type: 'ski', data }),
    [],
  );
  const selectBeach = useCallback(
    (data: Beach) => setDetailPanelContent({ type: 'beach', data }),
    [],
  );
  const selectCreemee = useCallback(
    (data: CreemeeStand) => setDetailPanelContent({ type: 'creemee', data }),
    [],
  );
  const selectCampground = useCallback(
    (data: RecreationSite) => setDetailPanelContent({ type: 'campground', data }),
    [],
  );
  const selectCampingArea = useCallback(
    (data: CampingArea) => setDetailPanelContent({ type: 'campingArea', data }),
    [],
  );
  const selectDarkSky = useCallback(
    (data: DarkSkySite) => setDetailPanelContent({ type: 'darkSky', data }),
    [],
  );

  // Restore a point or alert selection from the link once the map / alerts are ready
  useEffect(() => {
    const pending = pendingSelection.current;
    if (!mapLoaded || !pending) return;
    if (pending.type === 'location') {
      pendingSelection.current = undefined;
      setDetailPanelContent({
        type: 'location',
        coordinates: { lat: pending.lat, lng: pending.lng },
      });
    } else if (pending.type === 'road') {
      pendingSelection.current = undefined;
      openSeasonalRoad(pending.id);
    } else if (pending.type === 'ferry') {
      pendingSelection.current = undefined;
      openFerry(pending.id);
    } else if (pending.type === 'corridor') {
      // The list is static; the report fills in as the feeds load
      pendingSelection.current = undefined;
      if (CORRIDORS.some((c) => c.id === pending.id)) {
        setDetailPanelContent({ type: 'corridor', id: pending.id });
      }
    } else if (pending.type === 'drive') {
      pendingSelection.current = undefined;
      const from = findDrivePlace(pending.from);
      const to = findDrivePlace(pending.to);
      if (from && to) {
        setDetailPanelContent({
          type: 'drive',
          from: endpointFromPlace(from),
          to: endpointFromPlace(to),
        });
      }
    } else if (pending.type === 'poi') {
      // Opens now if loaded (dark sky sites are static); otherwise stays pending
      openPoi(pending.kind, pending.id);
    } else if (pending.type === 'alert' && alertsLoaded) {
      pendingSelection.current = undefined;
      const alert = alerts.find((a) => a.properties.id === pending.id);
      // An expired alert is simply not opened
      if (alert) handleAlertClick(alert);
    }
  }, [mapLoaded, alertsLoaded, alerts, handleAlertClick, openSeasonalRoad, openFerry, openPoi]);

  // Restore a station selection once stations have loaded
  // Latest stations, for search (VTL-53)
  const [stations, setStations] = useState<ObservationStation[]>([]);
  const handleStationsLoaded = useCallback((loaded: ObservationStation[]): void => {
    setStations(loaded);
    const pending = pendingSelection.current;
    if (pending?.type !== 'station') return;
    pendingSelection.current = undefined;
    const station = loaded.find((s) => s.id === pending.id);
    if (station) setDetailPanelContent({ type: 'station', data: station });
  }, []);

  // Traffic cameras (VTL-56): latest list for search, gallery, and shared-link restore
  const [cameras, setCameras] = useState<TrafficCamera[]>([]);
  const [cameraGalleryOpen, setCameraGalleryOpen] = useState(false);
  const handleSelectGalleryCamera = useCallback((camera: TrafficCamera): void => {
    trackFeature('camera_open');
    setCameraGalleryOpen(false);
    setDroppedPin(null);
    setLayerVisibility((prev) => ({ ...prev, trafficCameras: true }));
    setDetailPanelContent({ type: 'camera', data: camera });
    map.current?.flyTo({
      center: [camera.lng, camera.lat],
      zoom: Math.max(map.current.getZoom(), 11),
      duration: 900,
    });
  }, []);
  const handleCamerasLoaded = useCallback((loaded: TrafficCamera[]): void => {
    setCameras(loaded);
    const pending = pendingSelection.current;
    if (pending?.type !== 'camera') return;
    pendingSelection.current = undefined;
    const camera = loaded.find((c) => c.id === pending.id);
    if (camera) setDetailPanelContent({ type: 'camera', data: camera });
  }, []);
  // Travel incidents open in the side panel (VTL-64)
  const handleIncidentClick = useCallback((incident: TravelIncident): void => {
    setDetailPanelContent({ type: 'incident', data: incident });
  }, []);
  const handleCameraClick = useCallback((camera: TrafficCamera): void => {
    trackFeature('camera_open');
    setDetailPanelContent({ type: 'camera', data: camera });
  }, []);

  // Road weather stations (VTL-61): latest list for search, and shared-link restore
  const [roadWeather, setRoadWeather] = useState<RoadWeatherStation[]>([]);
  const handleRoadWeatherLoaded = useCallback((loaded: RoadWeatherStation[]): void => {
    setRoadWeather(loaded);
    const pending = pendingSelection.current;
    if (pending?.type !== 'roadwx') return;
    pendingSelection.current = undefined;
    const station = loaded.find((s) => s.id === pending.id);
    if (station) setDetailPanelContent({ type: 'roadWeather', data: station });
  }, []);
  const handleRoadWeatherClick = useCallback((station: RoadWeatherStation): void => {
    setDetailPanelContent({ type: 'roadWeather', data: station });
  }, []);

  // Highway message signs: latest list for "Check a road", and shared-link restore
  const [highwaySigns, setHighwaySigns] = useState<HighwaySign[]>([]);
  const handleHighwaySignsLoaded = useCallback((loaded: HighwaySign[]): void => {
    setHighwaySigns(loaded);
    const pending = pendingSelection.current;
    if (pending?.type !== 'sign') return;
    pendingSelection.current = undefined;
    const sign = loaded.find((s) => s.id === pending.id);
    if (sign) setDetailPanelContent({ type: 'highwaySign', data: sign });
  }, []);
  const handleHighwaySignClick = useCallback((sign: HighwaySign): void => {
    setDetailPanelContent({ type: 'highwaySign', data: sign });
  }, []);

  // Plow trucks: the latest list keeps an open card moving with its truck
  const [plowTrucks, setPlowTrucks] = useState<PlowTruck[]>([]);
  const handlePlowClick = useCallback((truck: PlowTruck): void => {
    setDetailPanelContent({ type: 'plow', data: truck });
  }, []);

  // Air quality monitors (VTL-76): latest list for search, and shared-link restore
  const [airMonitors, setAirMonitors] = useState<AirQualityMonitor[]>([]);
  const airMonitorsRef = useRef<AirQualityMonitor[]>([]);
  const handleAirMonitorsLoaded = useCallback((loaded: AirQualityMonitor[]): void => {
    setAirMonitors(loaded);
    airMonitorsRef.current = loaded;
    const pending = pendingSelection.current;
    if (pending?.type !== 'aq') return;
    pendingSelection.current = undefined;
    const monitor = loaded.find((m) => m.id === pending.id);
    if (monitor) setDetailPanelContent({ type: 'airQuality', data: monitor });
  }, []);
  const handleAirMonitorClick = useCallback((monitor: AirQualityMonitor): void => {
    setDetailPanelContent({ type: 'airQuality', data: monitor });
  }, []);

  // River gauges (VTL-81): latest list for search, and shared-link restore
  const [riverGauges, setRiverGauges] = useState<RiverGauge[]>([]);
  const handleRiverGaugesLoaded = useCallback(
    (loaded: RiverGauge[]): void => {
      setRiverGauges(loaded);
      setAutoShow('riverGauges', loaded.some(isFloodWarning));
      const pending = pendingSelection.current;
      if (pending?.type !== 'river') return;
      pendingSelection.current = undefined;
      const gauge = loaded.find((g) => g.id === pending.id);
      if (gauge) setDetailPanelContent({ type: 'river', data: gauge });
    },
    [setAutoShow],
  );
  const handleRiverGaugeClick = useCallback((gauge: RiverGauge): void => {
    setDetailPanelContent({ type: 'river', data: gauge });
  }, []);

  // Fire danger (VTL-81): search and shared-link restore
  const [fireDanger, setFireDanger] = useState<FireDanger | null>(null);
  const handleFireDangerLoaded = useCallback((loaded: FireDanger): void => {
    setFireDanger(loaded);
    const pending = pendingSelection.current;
    if (pending?.type !== 'fire') return;
    pendingSelection.current = undefined;
    const area = loaded.areas.find((a) => a.id === pending.id);
    if (area) setDetailPanelContent({ type: 'fireDanger', data: areaView(area, loaded) });
  }, []);
  const handleFireDangerClick = useCallback((area: FireDangerArea, danger: FireDanger): void => {
    setDetailPanelContent({ type: 'fireDanger', data: areaView(area, danger) });
  }, []);

  // Power outages: notifications, What's here? context, and shared-link restore
  const [powerOutages, setPowerOutages] = useState<PowerOutagesSnapshot | null>(null);
  const handlePowerOutagesLoaded = useCallback((loaded: PowerOutagesSnapshot): void => {
    setPowerOutages(loaded);
    const pending = pendingSelection.current;
    if (pending?.type === 'outage') {
      pendingSelection.current = undefined;
      const town = loaded.towns.find((t) => t.code === pending.id);
      if (town) {
        const center = findTownCenter(town.name);
        setDetailPanelContent({
          type: 'outageTown',
          data: {
            id: town.code,
            name: center?.name ?? town.name,
            county: center?.county ?? null,
            lat: center?.lat ?? 44.26,
            lng: center?.lng ?? -72.58,
            town,
            snapshot: loaded,
          },
        });
      }
    } else if (pending?.type === 'outage-inc') {
      pendingSelection.current = undefined;
      const inc = loaded.gmpIncidents.find((i) => i.id === pending.id);
      if (inc) {
        setDetailPanelContent({
          type: 'outageIncident',
          data: {
            id: inc.id,
            name: `${inc.town} power outage`,
            lat: inc.lat,
            lng: inc.lng,
            incident: inc,
            snapshot: loaded,
          },
        });
      }
    }
  }, []);
  const handleOutageTownClick = useCallback((view: OutageTownView): void => {
    setDetailPanelContent({ type: 'outageTown', data: view });
  }, []);
  const handleOutageIncidentClick = useCallback((view: OutageIncidentView): void => {
    setDetailPanelContent({ type: 'outageIncident', data: view });
  }, []);

  // EV chargers (VTL-81): latest list for search, and shared-link restore
  const [evChargers, setEvChargers] = useState<EvCharger[]>([]);
  const handleEvChargersLoaded = useCallback((loaded: EvCharger[]): void => {
    setEvChargers(loaded);
    const pending = pendingSelection.current;
    if (pending?.type !== 'ev') return;
    pendingSelection.current = undefined;
    const station = loaded.find((s) => s.id === pending.id);
    if (station) setDetailPanelContent({ type: 'evCharger', data: station });
  }, []);
  const handleEvChargerClick = useCallback((station: EvCharger): void => {
    setDetailPanelContent({ type: 'evCharger', data: station });
  }, []);

  // Opening something else (or closing the panel) drops an unresolved selection
  const closeDetailPanel = useCallback((): void => {
    pendingSelection.current = undefined;
    setDetailPanelContent(null);
    setDroppedPin(null);
  }, []);

  // "What's here?" (VTL-65)
  const openWhatsHere = useCallback((point: { lat: number; lng: number }): void => {
    pendingSelection.current = undefined;
    setDroppedPin(null);
    setDetailPanelContent({ type: 'location', coordinates: point });
  }, []);
  const panelOpenRef = useRef(false);
  useEffect(() => {
    panelOpenRef.current = detailPanelContent !== null;
  }, [detailPanelContent]);
  useEffect(() => {
    mapClickActionsRef.current = {
      onEmptyClick: () => {
        const hadSomethingOpen = panelOpenRef.current;
        closeDetailPanel();
        // Teach the gesture once, the first time a plain click does nothing
        if (hadSomethingOpen) return;
        try {
          if (localStorage.getItem(WHATS_HERE_HINT_KEY)) return;
          localStorage.setItem(WHATS_HERE_HINT_KEY, '1');
        } catch {
          return;
        }
        showMapNotice(
          isMobile
            ? "Tip: press and hold a spot to see what's there"
            : "Tip: right-click a spot to see what's there",
        );
      },
      onDropPin: (point) => {
        setDroppedPin(point);
        navigator.vibrate?.(10);
      },
    };
  }, [closeDetailPanel, showMapNotice, isMobile]);

  // A pasted or edited link in the same tab: move the map and apply layers
  useEffect(() => {
    const onHashChange = (): void => {
      const next = parseUrlState(window.location.hash);
      if (next.view && map.current) {
        map.current.jumpTo({ center: [next.view.lng, next.view.lat], zoom: next.view.zoom });
      }
      if (next.layers) {
        const layers = next.layers;
        setLayerVisibility((prev) =>
          Object.fromEntries(Object.keys(prev).map((id) => [id, layers.has(id as LayerId)])),
        );
        setShowTrafficFlow(layers.has('trafficFlow'));
        setShowStargazing(layerAvailable('stargazing') && layers.has('stargazing'));
      }
      // Roads and ferries are static data, so open now; others wait for their data.
      // Drop any older pending selection so its data can't replace this one.
      if (next.selection) pendingSelection.current = undefined;
      if (next.selection?.type === 'road') openSeasonalRoad(next.selection.id);
      else if (next.selection?.type === 'ferry') openFerry(next.selection.id);
      else if (next.selection?.type === 'poi') openPoi(next.selection.kind, next.selection.id);
      else if (next.selection?.type === 'aq') {
        // Monitors refresh only every 20 minutes: open from the loaded list if we can
        const { id } = next.selection;
        const monitor = airMonitorsRef.current.find((m) => m.id === id);
        if (monitor) setDetailPanelContent({ type: 'airQuality', data: monitor });
        else pendingSelection.current = next.selection;
      } else if (next.selection) {
        pendingSelection.current = next.selection;
        if (next.selection.type === 'ev') setEvLinked(true);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [openSeasonalRoad, openFerry, openPoi]);

  // ===========================================================================
  // Search (VTL-53)
  // ===========================================================================

  const [searchActive, setSearchActive] = useState(false);
  const { items: searchItems, loading: searchLoading } = useSearchItems(
    searchActive,
    stations,
    cameras,
    roadWeather,
    airMonitors,
    riverGauges,
    evChargers,
    fireDanger?.areas,
  );

  const handleSearchSelect = useCallback(
    (item: SearchItem): void => {
      const m = map.current;
      if (!m) return;
      pendingSelection.current = undefined;
      setDroppedPin(null);
      if (item.kind === 'town') {
        setDetailPanelContent({
          type: 'location',
          coordinates: { lat: item.lat, lng: item.lng },
        });
      }
      if (item.bounds) {
        const [w, s, e, n] = item.bounds;
        m.fitBounds(
          [
            [w, s],
            [e, n],
          ],
          {
            // Phones: fit the area above the card that opens at half height
            padding: isMobile
              ? { top: 24, left: 24, right: 24, bottom: Math.round(window.innerHeight * 0.55) + 24 }
              : 60,
            maxZoom: 13,
            duration: 1200,
          },
        );
      } else {
        m.flyTo({
          center: [item.lng, item.lat],
          zoom: Math.max(m.getZoom(), 13),
          duration: 1200,
          // Phones: land above the card, not behind it
          ...(isMobile
            ? { offset: [0, -Math.round(window.innerHeight * 0.55) / 2] as [number, number] }
            : {}),
        });
      }

      // Make sure the found thing is actually visible / open
      const layerFor: Partial<Record<SearchItem['kind'], string>> = {
        ski: 'skiResorts',
        beach: 'beachSites',
        creemee: 'creemeeStands',
        campground: 'campingSites',
        station: 'weatherStations',
        camera: 'trafficCameras',
        roadWeather: 'roadWeather',
        airQuality: 'airQuality',
        river: 'riverGauges',
        evCharger: 'evChargers',
        fireDanger: 'fireDanger',
        ferry: 'ferries',
        road: 'seasonalRoads',
      };
      const layer = layerFor[item.kind];
      if (layer) setLayerVisibility((prev) => ({ ...prev, [layer]: true }));
      if (item.kind === 'station') {
        const station = stations.find((s) => `station:${s.id}` === item.id);
        if (station) setDetailPanelContent({ type: 'station', data: station });
      }
      if (item.kind === 'camera') {
        const camera = cameras.find((c) => `camera:${c.id}` === item.id);
        if (camera) {
          trackFeature('camera_open');
          setDetailPanelContent({ type: 'camera', data: camera });
        }
      }
      const poiKind: Partial<Record<SearchItem['kind'], PoiKind>> = {
        ski: 'ski',
        beach: 'beach',
        creemee: 'creemee',
        campground: 'camp',
      };
      const kind = poiKind[item.kind];
      if (kind) openPoi(kind, item.id.slice(item.id.indexOf(':') + 1));
      if (item.kind === 'roadWeather') {
        const station = roadWeather.find((s) => `roadwx:${s.id}` === item.id);
        if (station) setDetailPanelContent({ type: 'roadWeather', data: station });
      }
      if (item.kind === 'airQuality') {
        const monitor = airMonitors.find((m) => `aq:${m.id}` === item.id);
        if (monitor) setDetailPanelContent({ type: 'airQuality', data: monitor });
      }
      if (item.kind === 'river') {
        const gauge = riverGauges.find((g) => `river:${g.id}` === item.id);
        if (gauge) setDetailPanelContent({ type: 'river', data: gauge });
      }
      if (item.kind === 'fireDanger' && fireDanger) {
        const area = fireDanger.areas.find((a) => `fire:${a.id}` === item.id);
        if (area) setDetailPanelContent({ type: 'fireDanger', data: areaView(area, fireDanger) });
      }
      if (item.kind === 'evCharger') {
        const station = evChargers.find((s) => `ev:${s.id}` === item.id);
        if (station) setDetailPanelContent({ type: 'evCharger', data: station });
      }
      if (item.kind === 'road') openSeasonalRoad(item.id.slice('road:'.length));
      if (item.kind === 'ferry') openFerry(item.id.slice('ferry:'.length));
      if (isMobile) setSheetDetent('peek');
    },
    [
      evChargers,
      fireDanger,
      isMobile,
      stations,
      cameras,
      roadWeather,
      airMonitors,
      riverGauges,
      openSeasonalRoad,
      openFerry,
      openPoi,
    ],
  );

  const openFavorite = (favorite: Favorite): void => {
    trackFeature('favorite_open');
    if (favorite.kind === 'drive') {
      const from = findDrivePlace(favorite.fromId);
      const to = findDrivePlace(favorite.toId);
      if (!from || !to) {
        showMapNotice('This saved drive is no longer available.');
        return;
      }
      pendingSelection.current = undefined;
      setDroppedPin(null);
      setDetailPanelContent({
        type: 'drive',
        from: endpointFromPlace(from),
        to: endpointFromPlace(to),
      });
      if (isMobile) setSheetDetent('peek');
      return;
    }
    const item = searchItems.find((candidate) => candidate.id === favorite.id);
    if (!item) {
      showMapNotice('This favorite is not available right now. Please try again shortly.');
      return;
    }
    handleSearchSelect(item);
  };

  // "Check a drive": fetch the traffic-aware route whenever From & To are both chosen
  const driveFromCoords =
    panelContent?.type === 'drive' && panelContent.from
      ? ([panelContent.from.lat, panelContent.from.lng] as [number, number])
      : null;
  const driveToCoords =
    panelContent?.type === 'drive' && panelContent.to
      ? ([panelContent.to.lat, panelContent.to.lng] as [number, number])
      : null;
  const driveRouteQuery = useDriveRoute(driveFromCoords, driveToCoords);
  const activeDriveRoute =
    panelContent?.type === 'drive' ? (driveRouteQuery.data?.route ?? null) : null;

  // Frame the map to a newly loaded drive route once per endpoint pair
  const fittedDriveKey = useRef<string | null>(null);
  useEffect(() => {
    if (panelContent?.type !== 'drive' || !activeDriveRoute || !map.current) {
      if (panelContent?.type !== 'drive') fittedDriveKey.current = null;
      return;
    }
    const key = `${panelContent.from?.id ?? ''}~${panelContent.to?.id ?? ''}`;
    if (fittedDriveKey.current === key) return;
    fittedDriveKey.current = key;
    map.current.fitBounds(routeBounds(activeDriveRoute.points), {
      padding: isMobile
        ? { top: 80, bottom: Math.round(window.innerHeight * 0.55), left: 30, right: 30 }
        : { top: 60, bottom: 60, left: 420, right: 460 },
      maxZoom: 12,
      duration: 800,
    });
  }, [panelContent, activeDriveRoute, isMobile]);

  // The panel as shown: a "What's here?" point gets what's around it (VTL-65)
  // and a camera gets the other views at its site (VTL-99)
  const shownPanelContent = useMemo((): DetailPanelContent => {
    if (panelContent?.type === 'camera') {
      const views = siteViewsFor(panelContent.data, cameras);
      return views.length > 0 ? { ...panelContent, views } : panelContent;
    }
    // "Check a drive": live conditions along the active TomTom driving route
    if (panelContent?.type === 'drive') {
      const routeConfigured = driveRouteQuery.data?.configured ?? true;
      const route = driveRouteQuery.data?.route ?? null;
      const report = route
        ? buildDriveReport(route, {
            alerts: visibleAlerts,
            roadWeather,
            cameras,
            signs: highwaySigns,
            incidents,
            plows: plowTrucks,
          })
        : undefined;
      return {
        ...panelContent,
        report,
        routeLoading: driveRouteQuery.isLoading,
        routeConfigured,
        routeNotFound: Boolean(
          driveRouteQuery.isSuccess && routeConfigured && driveRouteQuery.data?.route === null,
        ),
        routeError: driveRouteQuery.isError
          ? 'Couldn’t load the driving route right now. Try again in a moment.'
          : undefined,
      };
    }
    // Deep links to a static road corridor (/roads/* and "Conditions near me")
    if (panelContent?.type === 'corridor') {
      const sources = {
        alerts: visibleAlerts,
        roadWeather,
        cameras,
        signs: highwaySigns,
        incidents,
      };
      const corridor = CORRIDORS.find((c) => c.id === panelContent.id);
      return corridor ? { ...panelContent, report: buildCorridorReport(corridor, sources) } : null;
    }
    if (panelContent?.type === 'plow') {
      const latest = plowTrucks.find((t) => t.id === panelContent.data.id);
      return latest ? { ...panelContent, data: latest } : panelContent;
    }
    if (panelContent?.type === 'nearMe') {
      const { lat, lng } = panelContent.coordinates;
      return {
        ...panelContent,
        context: buildNearMe(lat, lng, {
          alerts: visibleAlerts,
          roadWeather,
          cameras,
          signs: highwaySigns,
          incidents,
          plows: plowTrucks,
          powerOutages,
        }),
      };
    }
    if (panelContent?.type !== 'location') return panelContent;
    const { lat, lng } = panelContent.coordinates;
    return {
      ...panelContent,
      context: buildLocationContext(lat, lng, {
        alerts: visibleAlerts,
        roadWeather,
        cameras,
        incidents,
        powerOutages,
      }),
    };
  }, [
    panelContent,
    driveRouteQuery.data,
    driveRouteQuery.isLoading,
    driveRouteQuery.isSuccess,
    driveRouteQuery.isError,
    visibleAlerts,
    roadWeather,
    cameras,
    incidents,
    highwaySigns,
    plowTrucks,
    powerOutages,
  ]);

  // Share a snapshot only for public named endpoints/corridors, without map coordinates.
  const getShare = useCallback((): ShareContent => {
    const fallback = {
      url: shareUrl(window.location.origin, window.location.hash),
      text: describeSelection(currentSelection, panelShareName(detailPanelContent)),
    };
    if (
      shownPanelContent?.type === 'drive' &&
      shownPanelContent.report &&
      shownPanelContent.from &&
      shownPanelContent.to &&
      currentSelection?.type === 'drive'
    ) {
      const { from, to, report } = shownPanelContent;
      const name = `${from.name} to ${to.name}`;
      const sel = new URLSearchParams({
        sel: `drive:${currentSelection.from}~${currentSelection.to}`,
      });
      return {
        url: `${window.location.origin}/?${sel}`,
        text: name,
        summary: conditionsSummary(name, report),
      };
    }
    if (shownPanelContent?.type === 'corridor' && shownPanelContent.report) {
      const { report, id } = shownPanelContent;
      const name = `${report.corridor.route}: ${report.corridor.name}`;
      const sel = new URLSearchParams({ sel: `corridor:${id}` });
      return {
        url: `${window.location.origin}/?${sel}`,
        text: name,
        summary: conditionsSummary(name, report),
      };
    }
    return fallback;
  }, [currentSelection, detailPanelContent, shownPanelContent]);

  // Count the first successful result for each displayed drive, not polling refreshes.
  const trackedDrive = useRef<string | null>(null);
  useEffect(() => {
    if (panelContent?.type !== 'drive' || !panelContent.from || !panelContent.to) {
      trackedDrive.current = null;
      return;
    }
    const key = `${panelContent.from.id}~${panelContent.to.id}`;
    if (activeDriveRoute && trackedDrive.current !== key) {
      trackedDrive.current = key;
      trackFeature('drive_result');
    }
  }, [panelContent, activeDriveRoute]);

  // Opening an alert or nearby item from the "What's here?" panel
  const handlePanelNavigate = useCallback(
    (content: DetailPanelContent): void => {
      if (content?.type === 'camera') trackFeature('camera_open');
      setDroppedPin(null);
      if (content?.type === 'alert') handleAlertClick(content.data);
      else setDetailPanelContent(content);
      // Picking a road from the list shows its stretch of map
      if (content?.type === 'corridor' && map.current) {
        const corridor = CORRIDORS.find((c) => c.id === content.id);
        if (corridor) {
          map.current.fitBounds(corridorBounds(corridor), {
            padding: isMobile
              ? { top: 80, bottom: Math.round(window.innerHeight * 0.55), left: 30, right: 30 }
              : { top: 60, bottom: 60, left: 420, right: 460 },
            maxZoom: 11,
            duration: 800,
          });
        }
      }
    },
    [handleAlertClick, isMobile],
  );

  // Re-evaluate freshness even if a feed stops returning successful updates.
  const [suggestionTime, setSuggestionTime] = useState(() => new Date());
  useVisibleInterval(() => setSuggestionTime(new Date()), 60_000);
  const layerSuggestions = useMemo(() => {
    const suggestions = suggestLayers(
      { roadWeather, plowTrucks, airMonitors, fireDanger },
      suggestionTime,
    );
    if (powerOutages && shouldAutoShowOutages(powerOutages)) {
      suggestions.powerOutages = `${formatOutageCount(powerOutages.summary.totalCustomersOut)} customers out statewide`;
    }
    return suggestions;
  }, [roadWeather, plowTrucks, airMonitors, fireDanger, powerOutages, suggestionTime]);

  // "Right now": serious things in layers that are off (utils/rightNow.ts)
  const rightNow = useMemo(
    () =>
      rightNowItems(
        {
          rivers: riverGauges,
          air: airMonitors,
          fire: fireDanger,
          roadWeather,
          signs: highwaySigns,
          outages: powerOutages,
          outageViewport,
        },
        isLayerVisible,
      ),
    [
      riverGauges,
      airMonitors,
      fireDanger,
      roadWeather,
      highwaySigns,
      powerOutages,
      outageViewport,
      isLayerVisible,
    ],
  );

  // Opening one turns its layer on (so it leaves the list), flies to it and opens its card
  const openRightNow = useCallback(
    (item: RightNowItem): void => {
      const m = map.current;
      const flyTo = (lng: number, lat: number): void => {
        m?.flyTo({ center: [lng, lat], zoom: Math.max(m.getZoom(), 10), duration: 1200 });
      };
      setLayerVisibility((prev) => ({ ...prev, [item.layer]: true }));
      if (item.kind === 'river') {
        const g = riverGauges.find((x) => x.id === item.id);
        if (g) {
          flyTo(g.lng, g.lat);
          handleRiverGaugeClick(g);
        }
      } else if (item.kind === 'air') {
        const a = airMonitors.find((x) => x.id === item.id);
        if (a) {
          flyTo(a.lng, a.lat);
          handleAirMonitorClick(a);
        }
      } else if (item.kind === 'fire') {
        const area = fireDanger?.areas.find((x) => x.id === item.id);
        if (area && fireDanger) {
          flyTo(area.labelLng, area.labelLat);
          handleFireDangerClick(area, fireDanger);
        }
      } else if (item.kind === 'roadWeather') {
        const st = roadWeather.find((x) => x.id === item.id);
        if (st) {
          flyTo(st.lng, st.lat);
          handleRoadWeatherClick(st);
        }
      } else if (item.kind === 'outage') {
        const town = powerOutages?.towns.find((t) => t.code === item.id);
        if (town && powerOutages) {
          const center = findTownCenter(town.name);
          if (center) flyTo(center.lng, center.lat);
          handleOutageTownClick({
            id: town.code,
            name: center?.name ?? town.name,
            county: center?.county ?? null,
            lat: center?.lat ?? 44.26,
            lng: center?.lng ?? -72.58,
            town,
            snapshot: powerOutages,
          });
        }
      } else {
        const sign = highwaySigns.find((x) => x.id === item.id);
        if (sign) {
          flyTo(sign.lng, sign.lat);
          handleHighwaySignClick(sign);
        }
      }
    },
    [
      riverGauges,
      airMonitors,
      fireDanger,
      roadWeather,
      highwaySigns,
      powerOutages,
      handleRiverGaugeClick,
      handleAirMonitorClick,
      handleFireDangerClick,
      handleRoadWeatherClick,
      handleHighwaySignClick,
      handleOutageTownClick,
    ],
  );

  // Map buttons: only "my location", plus a compass that shows once the map is
  // turned or tilted (tap it to face north again). No zoom buttons, full screen
  // or scale bar: scroll, pinch, double-click and +/- keys zoom.
  useEffect(() => {
    const m = map.current;
    if (!m || !mapLoaded) return;
    const nav = new maplibregl.NavigationControl({ showZoom: false, visualizePitch: true });
    m.addControl(nav, 'bottom-right');
    const corner = m.getContainer().querySelector('.maplibregl-ctrl-bottom-right');
    const locate = corner?.querySelector('.maplibregl-ctrl-geolocate')?.closest('.maplibregl-ctrl');
    if (corner && locate) corner.prepend(locate);
    return () => {
      try {
        m.removeControl(nav);
      } catch {
        // the map was already removed
      }
    };
  }, [mapLoaded]);

  const [mapTurned, setMapTurned] = useState(false);
  useEffect(() => {
    const m = map.current;
    if (!m || !mapLoaded) return;
    const update = (): void => setMapTurned(m.getBearing() !== 0 || m.getPitch() !== 0);
    m.on('rotate', update);
    m.on('pitch', update);
    return () => {
      m.off('rotate', update);
      m.off('pitch', update);
    };
  }, [mapLoaded]);

  // Phone: moving the map lowers the sheets, so the map gets the screen back
  useEffect(() => {
    const m = map.current;
    if (!m || !mapLoaded || !isMobile) return;
    const lower = (): void => {
      setSheetDetent('peek');
      setCardDetent('peek');
    };
    m.on('dragstart', lower);
    return () => {
      m.off('dragstart', lower);
    };
  }, [isMobile, mapLoaded]);

  // Phone: a detail card opens over the map, so the controls sheet steps back
  // to peek; each new item opens at half height
  const panelOpen = shownPanelContent !== null;
  useEffect(() => {
    if (isMobile && panelOpen) setSheetDetent('peek');
  }, [isMobile, panelOpen]);

  const panelKey = panelItemKey(shownPanelContent);
  const shownKey = useRef<string | null>(null);
  useEffect(() => {
    // Only a new item: the open one refreshing with new data stays put
    if (!isMobile || !panelKey || shownKey.current === panelKey) return;
    shownKey.current = panelKey;
    setCardDetent('half');
    // Keep the item in view above the card: pan only if the card would cover
    // it (or it's off screen), and never fight a fly-to already under way
    const m = map.current;
    const point = panelPoint(shownPanelContent);
    if (!m || !point || m.isMoving()) return;
    const height = m.getContainer().clientHeight;
    const width = m.getContainer().clientWidth;
    const cardTop = height - sheetHeights(height, sheetPeek).half;
    const { x, y } = m.project(point);
    if (y > 48 && y < cardTop - 48 && x > 24 && x < width - 24) return;
    m.easeTo({ center: point, offset: [0, -(height - cardTop) / 2], duration: 600 });
  }, [isMobile, panelKey, shownPanelContent, sheetPeek]);
  useEffect(() => {
    if (!panelKey) shownKey.current = null;
  }, [panelKey]);

  const pinPoint =
    detailPanelContent?.type === 'location' ? detailPanelContent.coordinates : droppedPin;

  const searchBox = (
    <SearchBox
      items={searchItems}
      onSelect={handleSearchSelect}
      onActivate={() => setSearchActive(true)}
      loadingMore={searchLoading}
      isDark={isDark}
      inSheet={isMobile}
      {...(isMobile ? { onFocus: () => setSheetDetent('full') } : {})}
    />
  );

  const openNearMe = useCallback((): void => {
    trackFeature('near_me_open');
    const control = geolocateRef.current;
    if (!control) return;
    const stop = (): void => {
      control.off('geolocate', onFound);
      control.off('outofmaxbounds', stop);
      control.off('error', stop);
      setLocating(false);
    };
    const onFound = (position: GeolocationPosition): void => {
      stop();
      setDroppedPin(null);
      setDetailPanelContent({
        type: 'nearMe',
        coordinates: { lat: position.coords.latitude, lng: position.coords.longitude },
      });
    };
    control.on('geolocate', onFound);
    control.on('outofmaxbounds', stop);
    control.on('error', stop);
    setLocating(true);
    // false when location is blocked: MapLibre disables the control without an error
    if (!control.trigger()) {
      stop();
      showMapNotice(BLOCKED_LOCATION_TITLE.replace('"Locate me"', '"Conditions near me"'));
    }
  }, [showMapNotice]);

  const nearMeButton = <NearMeButton isDark={isDark} locating={locating} onClick={openNearMe} />;

  const checkRoadButton = (
    <CheckRoadButton
      isDark={isDark}
      onClick={() => {
        trackFeature('drive_open');
        setDroppedPin(null);
        setDetailPanelContent({ type: 'drive' });
      }}
    />
  );

  const currentFavorite = favoriteForContent(shownPanelContent, searchItems);
  const favoritesMenu = (
    <FavoritesMenu favorites={favorites} onOpen={openFavorite} onRemove={toggleFavorite} />
  );

  const radarControls = mapLoaded && (
    <div className="control-section">
      <RadarOverlay
        map={map.current}
        isDark={isDark}
        key={mapStyleVersion}
        collapsed={showStargazing}
      />
    </div>
  );

  // A collapsed button beside "Check a road"; there only when something is happening
  const rightNowList = <RightNow items={rightNow} onOpen={openRightNow} />;

  const panelBody = (
    <div className="controls-panel-scroll">
      {LIVEVIEW_STATE === 'NH' && alertsUnavailable && (
        <p role="status">
          Weather alerts could not be refreshed. Previously loaded alerts may be out of date.
        </p>
      )}
      {/* Radar Controls (on phones, after the layers: "Layers" opens to them) */}
      {!isMobile && radarControls}

      {/* Map Features (Travel Layer with Weather Stations and Ski Resorts toggles) */}
      {mapLoaded && (
        <TravelLayer
          map={map.current}
          visible={true}
          compact={!isMobile}
          suggestions={layerSuggestions}
          chipStripContainer={isMobile ? chipStripEl : null}
          onOpenAllLayers={() => setSheetDetent('half')}
          currentZoom={currentZoom}
          isDark={isDark}
          showWeatherStations={isLayerVisible('weatherStations')}
          onToggleWeatherStations={toggleWeatherStations}
          showCameras={isLayerVisible('trafficCameras')}
          onToggleCameras={() => toggleLayer('trafficCameras')}
          onOpenCameraGallery={() => {
            trackFeature('camera_gallery');
            setCameraGalleryOpen(true);
          }}
          showRoadWeather={isLayerVisible('roadWeather')}
          onToggleRoadWeather={() => toggleLayer('roadWeather')}
          showHighwaySigns={isLayerVisible('highwaySigns')}
          onToggleHighwaySigns={() => toggleLayer('highwaySigns')}
          showPlows={isLayerVisible('plowTrucks')}
          onTogglePlows={() => toggleLayer('plowTrucks')}
          showAirQuality={isLayerVisible('airQuality')}
          onToggleAirQuality={() => toggleLayer('airQuality')}
          showRivers={isLayerVisible('riverGauges')}
          riversAutomatic={layerVisibility.riverGauges === null}
          onToggleRivers={() => toggleLayer('riverGauges')}
          showEvChargers={isLayerVisible('evChargers')}
          onToggleEvChargers={() => toggleLayer('evChargers')}
          showFireDanger={isLayerVisible('fireDanger')}
          onToggleFireDanger={() => toggleLayer('fireDanger')}
          showPowerOutages={isLayerVisible('powerOutages')}
          onTogglePowerOutages={() => toggleLayer('powerOutages')}
          powerOutageCount={powerOutages?.summary.affectedTowns ?? 0}
          showFerries={isLayerVisible('ferries')}
          onToggleFerries={() => toggleLayer('ferries')}
          showSeasonalRoads={isLayerVisible('seasonalRoads')}
          onToggleSeasonalRoads={() => toggleLayer('seasonalRoads')}
          onIncidentsLoaded={handleIncidentsLoaded}
          showSkiResorts={isLayerVisible('skiResorts')}
          onToggleSkiResorts={toggleSkiResorts}
          showCreemeeStands={isLayerVisible('creemeeStands')}
          onToggleCreemeeStands={toggleCreemeeStands}
          showCampingSites={isLayerVisible('campingSites')}
          onToggleCampingSites={toggleCampingSites}
          showCampgrounds={showCampgrounds}
          onToggleCampgrounds={() => {
            trackLayer('campgrounds');
            setShowCampgrounds(!showCampgrounds);
          }}
          showBackcountrySites={showBackcountrySites}
          onToggleBackcountrySites={() => {
            trackLayer('backcountrySites');
            setShowBackcountrySites(!showBackcountrySites);
          }}
          showBeachSites={isLayerVisible('beachSites')}
          onToggleBeachSites={toggleBeachSites}
          showStargazing={showStargazing}
          onToggleStargazing={toggleStargazing}
          showTrafficFlow={showTrafficFlow}
          onToggleTrafficFlow={toggleTrafficFlow}
          onIncidentClick={handleIncidentClick}
          onDarkSkySiteClick={selectDarkSky}
          mapStyleVersion={mapStyleVersion}
          campgroundCount={campgroundCount}
          backcountryCount={backcountryCount}
        />
      )}

      {isMobile && radarControls}

      {/* Below radar and the layers, after the road reports list */}

      {/* Weather Stations Layer */}
      {mapLoaded && (
        <WeatherStationsLayer
          map={map.current}
          visible={isLayerVisible('weatherStations')}
          onStationClick={handleStationClick}
          onStationsLoaded={handleStationsLoaded}
        />
      )}

      {/* Ski Resorts Layer */}
      {mapLoaded && (
        <SkiLayer
          map={map.current}
          visible={isLayerVisible('skiResorts')}
          onSelect={selectSki}
          onLoaded={onSkiLoaded}
        />
      )}

      {/* Camping Sites Layer - Campgrounds shown individually */}
      {mapLoaded && showCampgrounds && (
        <CampingLayer
          map={map.current}
          visible={isLayerVisible('campingSites')}
          onSelect={selectCampground}
          onLoaded={onCampgroundsLoaded}
        />
      )}

      {/* Backcountry Sites Layer - Grouped by wilderness area */}
      {mapLoaded && showBackcountrySites && (
        <CampingAreasLayer
          map={map.current}
          visible={isLayerVisible('campingSites')}
          mapStyleVersion={mapStyleVersion}
          onSelect={selectCampingArea}
          onLoaded={onCampingAreasLoaded}
        />
      )}

      {/* Beach Sites Layer */}
      {mapLoaded && (
        <BeachLayer
          map={map.current}
          visible={isLayerVisible('beachSites')}
          onSelect={selectBeach}
          onLoaded={onBeachLoaded}
        />
      )}

      {/* Creemee Stands Layer */}
      {mapLoaded && (
        <CreemeeLayer
          map={map.current}
          visible={isLayerVisible('creemeeStands')}
          onSelect={selectCreemee}
          onLoaded={onCreemeeLoaded}
        />
      )}

      {/* Road weather stations (VTL-61) */}
      {mapLoaded && (
        <RoadWeatherLayer
          map={map.current}
          visible={isLayerVisible('roadWeather')}
          onStationClick={handleRoadWeatherClick}
          onStationsLoaded={handleRoadWeatherLoaded}
        />
      )}

      {/* Highway message signs */}
      {mapLoaded && (
        <HighwaySignLayer
          map={map.current}
          visible={isLayerVisible('highwaySigns')}
          onSelect={handleHighwaySignClick}
          onLoaded={handleHighwaySignsLoaded}
        />
      )}

      {/* VTrans plow trucks and their last-hour trails */}
      {mapLoaded && (
        <PlowLayer
          map={map.current}
          visible={isLayerVisible('plowTrucks')}
          load={
            LIVEVIEW_STATE === 'VT' &&
            shouldLoadPlowSuggestions(suggestionTime, layerSuggestions.roadWeather)
          }
          isDark={isDark}
          currentZoom={currentZoom}
          mapStyleVersion={mapStyleVersion}
          onSelect={handlePlowClick}
          onLoaded={setPlowTrucks}
        />
      )}

      {/* Air quality monitors (VTL-76) */}
      {mapLoaded && (
        <AirQualityLayer
          map={map.current}
          visible={isLayerVisible('airQuality')}
          onMonitorClick={handleAirMonitorClick}
          onMonitorsLoaded={handleAirMonitorsLoaded}
        />
      )}

      {/* River and lake gauges (VTL-81) */}
      {mapLoaded && (
        <RiverLayer
          map={map.current}
          visible={isLayerVisible('riverGauges')}
          floodOnly={layerVisibility.riverGauges === null}
          onSelect={handleRiverGaugeClick}
          onLoaded={handleRiverGaugesLoaded}
        />
      )}

      {/* Lake Champlain ferries (VTL-81) */}
      {mapLoaded && (
        <FerryLayer
          map={map.current}
          visible={isLayerVisible('ferries')}
          isDark={isDark}
          mapStyleVersion={mapStyleVersion}
          onSelect={handleFerryClick}
        />
      )}

      {/* Fire danger areas (VTL-81) */}
      {mapLoaded && (
        <FireDangerLayer
          map={map.current}
          visible={isLayerVisible('fireDanger')}
          mapStyleVersion={mapStyleVersion}
          onSelect={handleFireDangerClick}
          onLoaded={handleFireDangerLoaded}
        />
      )}

      {/* Power outages (vtoutages.org statewide + GMP GeoJSON enrichment) */}
      {mapLoaded && (
        <PowerOutageLayer
          map={map.current}
          visible={isLayerVisible('powerOutages')}
          mapStyleVersion={mapStyleVersion}
          onSelectTown={handleOutageTownClick}
          onSelectIncident={handleOutageIncidentClick}
          onLoaded={handlePowerOutagesLoaded}
        />
      )}

      {/* EV chargers (VTL-81) */}
      {mapLoaded && (
        <EvChargerLayer
          map={map.current}
          visible={isLayerVisible('evChargers')}
          load={LIVEVIEW_STATE === 'VT' && (searchActive || evLinked)}
          onSelect={handleEvChargerClick}
          onLoaded={handleEvChargersLoaded}
        />
      )}

      {/* Traffic Cameras Layer (VTL-56) */}
      {mapLoaded && (
        <CameraLayer
          map={map.current}
          visible={isLayerVisible('trafficCameras')}
          currentZoom={currentZoom}
          onCameraClick={handleCameraClick}
          onCamerasLoaded={handleCamerasLoaded}
        />
      )}

      {/* "What's here?" pin (VTL-65) */}
      {mapLoaded && (
        <WhatsHerePin
          map={map.current}
          point={pinPoint}
          open={detailPanelContent?.type === 'location'}
          onOpen={openWhatsHere}
          onDismiss={() => setDroppedPin(null)}
        />
      )}

      {/* Seasonal notch/gap/toll road closures (VTL-55) */}
      {mapLoaded && (
        <SeasonalRoadsLayer
          map={map.current}
          visible={isLayerVisible('seasonalRoads')}
          isDark={isDark}
          mapStyleVersion={mapStyleVersion}
          closures={closures}
          onRoadClick={handleSeasonalRoadClick}
        />
      )}

      {/* Active "Check a drive" route highlight */}
      {mapLoaded && (
        <DriveRouteLayer
          map={map.current}
          route={activeDriveRoute}
          isDark={isDark}
          mapStyleVersion={mapStyleVersion}
        />
      )}

      {/* Traffic Flow Layer */}
      {mapLoaded && (
        <TrafficFlowLayer map={map.current} visible={showTrafficFlow} isDark={isDark} />
      )}

      {/* Contact (VTL-74): forwards to the maintainer via Cloudflare Email Routing */}
      <footer className="panel-footer">
        {LIVEVIEW_STATE === 'VT' && (
          <nav className="panel-page-links" aria-label="Vermont conditions pages">
            <a href="/roads">Road conditions</a>
            <a href="/cameras">Traffic cameras</a>
            <a href="/roads/seasonal">Seasonal closures</a>
            <a href="/plows">Plow tracker</a>
            <a href="/ski">Ski conditions</a>
            <a href="/towns">Town weather</a>
            <a href="/creemees">Creemee stands</a>
            <a href="/about">About</a>
          </nav>
        )}
        {LIVEVIEW_STATE === 'NH' && (
          <>
            <nav className="panel-page-links" aria-label="New Hampshire conditions pages">
              <a href="/cameras/">Traffic cameras</a>
              <a href="/road-conditions/">Road conditions</a>
              <a href="/weather/">Weather</a>
              <a href="/about/">About</a>
            </nav>
            <p className="panel-source-credit">
              Road and camera data: <a href="https://newengland511.org/">New England 511</a> and{' '}
              <a href="https://nec-por.ne-compass.com/DeveloperPortal/">Tri-State</a>.
            </p>
          </>
        )}
        <a className="panel-contact" href="mailto:hello@vtliveview.com">
          <Mail size={13} aria-hidden="true" />
          <span>Contact: hello@vtliveview.com</span>
        </a>
      </footer>
    </div>
  );

  const containerStyle: CSSProperties = {
    ...(isMobile ? { '--sheet-peek': `${panelOpen ? cardPeek : sheetPeek}px` } : {}),
    ...(weatherBottom !== null ? { '--weather-bottom': `${weatherBottom + 12}px` } : {}),
  } as CSSProperties;

  return (
    <div
      data-season={mapSeason}
      className={`weather-map-container ${isMobile ? 'phone' : controlsCollapsed ? 'controls-hidden' : ''} ${!mapTurned ? 'map-unturned' : ''} ${currentZoom < COMPACT_BELOW_ZOOM ? 'map-far' : ''} ${isDark ? 'dark' : ''}`}
      style={Object.keys(containerStyle).length > 0 ? containerStyle : undefined}
    >
      <div ref={mapContainer} className="map-container" />

      {loading && (
        <div className="loading-overlay">
          <div className="loading-spinner" aria-hidden="true" />
          <p role="status">
            Loading {LIVEVIEW_STATE === 'NH' ? 'New Hampshire' : 'Vermont'} Weather Map...
          </p>
          {LIVEVIEW_STATE === 'VT' && <a href="/roads">View road conditions</a>}
        </div>
      )}

      {/* Current Weather Display: mounted without waiting for the map's load
          event, so its request runs while the map loads (VTL-86) */}
      <CurrentWeather
        lat={mapCenter.lat}
        lon={mapCenter.lng}
        isDark={isDark}
        isMobile={isMobile}
        onBottomChange={setWeatherBottom}
      />

      {/* Desktop: share and theme float at the top right; on phones they're in the sheet */}
      {!isMobile && (
        <div className="standalone-theme-toggle">
          {LIVEVIEW_STATE === 'VT' && !installApp.installed && (
            <InstallAppButton compact onClick={installApp.requestInstall} />
          )}
          <ShareMenu getShare={getShare} isDark={isDark} />
          <ThemeToggle isDark={isDark} onToggle={toggleTheme} />
        </div>
      )}

      {isMobile ? (
        <BottomSheet
          // Hidden, not removed, while a card is open: it holds the layers
          className={panelOpen ? 'behind-card' : ''}
          detent={sheetDetent}
          onDetentChange={setSheetDetent}
          isDark={isDark}
          onPeekHeight={setSheetPeek}
          header={
            <>
              <RightNow
                compact
                items={rightNow}
                onOpen={openRightNow}
                onShowAll={() => setSheetDetent('half')}
              />
              <div className="sheet-primary-actions">
                {searchBox}
                {checkRoadButton}
              </div>
              <div ref={setChipStripEl} className="sheet-chip-strip" />
            </>
          }
        >
          {favoritesMenu}
          {nearMeButton}
          {rightNowList}
          <div className="sheet-actions">
            <ShareMenu getShare={getShare} isDark={isDark} variant="panel" />
            <ThemeToggle isDark={isDark} onToggle={toggleTheme} />
            {LIVEVIEW_STATE === 'VT' && !installApp.installed && (
              <InstallAppButton onClick={installApp.requestInstall} />
            )}
          </div>
          {panelBody}
        </BottomSheet>
      ) : (
        <div
          className={`controls-panel ${controlsCollapsed ? 'controls-collapsed' : ''} ${isDark ? 'dark' : ''}`}
        >
          <button
            type="button"
            className="desktop-controls-toggle"
            onClick={() => setControlsCollapsed((collapsed) => !collapsed)}
            aria-label={controlsCollapsed ? 'Expand map controls' : 'Collapse map controls'}
            aria-expanded={!controlsCollapsed}
            aria-controls="desktop-controls-content"
          >
            {controlsCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            {controlsCollapsed && <span>Map controls</span>}
          </button>
          <div
            id="desktop-controls-content"
            className="desktop-controls-content"
            hidden={controlsCollapsed}
          >
            <div className="logo-container">
              <img
                src={seasonalLogoSrc(mapSeason, isDark)}
                alt={`${LIVEVIEW_STATE} LiveView`}
                className="app-logo"
              />
            </div>
            {searchBox}
            {nearMeButton}
            {checkRoadButton}
            {favoritesMenu}
            {rightNowList}
            {panelBody}
          </div>
        </div>
      )}

      <AlertPopup
        alerts={sortedAlerts}
        isDark={isDark}
        selectedKey={highlightedAlert ? alertKey(highlightedAlert) : null}
        onSelect={handleAlertSelect}
        onDetails={handleAlertClick}
        onDismiss={handleDismissAlert}
      />

      {LIVEVIEW_STATE === 'VT' &&
        isMobile &&
        mapLoaded &&
        sheetDetent === 'peek' &&
        !panelOpen &&
        !mapNotice &&
        !installApp.installed &&
        installApp.suggestInstall && (
          <InstallAppSuggestion
            onInstall={installApp.requestInstall}
            onDismiss={installApp.dismissSuggestion}
          />
        )}

      {LIVEVIEW_STATE === 'VT' && installApp.guideOpen && (
        <InstallAppGuide
          platform={installApp.platform}
          isDark={isDark}
          onClose={installApp.closeGuide}
        />
      )}

      {mapNotice && (
        <div className={`map-notice ${isDark ? 'dark' : ''}`} role="status">
          <span>{mapNotice.text}</span>
          <button type="button" onClick={() => setMapNotice(null)} aria-label="Dismiss message">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Detail Panel */}
      <DetailPanel
        content={shownPanelContent}
        onClose={closeDetailPanel}
        getShare={getShare}
        onNavigate={handlePanelNavigate}
        {...(currentFavorite
          ? {
              favorite: {
                saved: favorites.some((item) => favoriteKey(item) === favoriteKey(currentFavorite)),
                onToggle: () => {
                  if (!favorites.some((item) => favoriteKey(item) === favoriteKey(currentFavorite)))
                    trackFeature('favorite_save');
                  toggleFavorite(currentFavorite);
                },
              },
            }
          : {})}
        onOpenCameraGallery={() => {
          trackFeature('camera_gallery');
          setCameraGalleryOpen(true);
        }}
        isDark={isDark}
        {...(isMobile
          ? {
              sheet: {
                detent: cardDetent,
                onDetentChange: setCardDetent,
                onPeekHeight: setCardPeek,
              },
            }
          : {})}
      />

      <CameraGallery
        open={cameraGalleryOpen}
        cameras={cameras}
        onSelectCamera={handleSelectGalleryCamera}
        onClose={() => setCameraGalleryOpen(false)}
        isDark={isDark}
      />
    </div>
  );
}

export default WeatherMap;
