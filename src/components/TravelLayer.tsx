import { useState, useEffect, useRef, useCallback, useMemo, ReactNode, memo } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronRight, Layers, TrafficCone, ZoomIn } from 'lucide-react';
import maplibregl from 'maplibre-gl';
import { fetchAllIncidentsWithStatus, type TravelIncident } from '../services/travelApi';
import { getIncidentColor, REPORTS_ALL_ZOOM, shouldShowIncident } from '../utils/incidentColors';
import { getIncidentIcon } from '../utils/incidentIcons';
import { useMapMarkers, type BuiltMarker } from '../hooks/useMapMarkers';
import { createMapMarker } from '../utils/mapMarker';
import { incidentSeverity } from '../utils/notable';
import { INTERVALS, LIVEVIEW_STATE, layerAvailable } from '../utils/constants';
import { useVisibleInterval } from '../hooks/useVisibleInterval';
import type { MapLibreMap, IncidentType } from '../types';
import StargazingLayer from './StargazingLayer';
import type { DarkSkySite } from '../types/stargazing';
import { LAYER_STYLES, layerColorVars, type LayerStyleKey } from '../config/layers';
import { isChipInSeason } from '../config/seasonalLayers';
import { byTier, layerTier } from '../config/layerTiers';
import type { LayerSuggestions } from '../utils/layerSuggestions';
import CampingContent from './CampingContent';
import './TravelLayer.css';

// =============================================================================
// Types
// =============================================================================

interface TravelLayerProps {
  map: MapLibreMap | null;
  visible: boolean;
  /** Desktop: show layer categories as compact disclosures. */
  compact?: boolean;
  suggestions?: LayerSuggestions;
  /** Mobile: also render the layer chips as a one-row strip here (VTL-93). */
  chipStripContainer?: HTMLElement | null;
  /** Phone: "All layers" at the end of the chip row opens the full set */
  onOpenAllLayers?: () => void;
  currentZoom: number;
  isDark: boolean;
  showWeatherStations: boolean;
  onToggleWeatherStations: () => void;
  /** Traffic cameras chip (VTL-56); omitted props hide the chip. */
  showCameras?: boolean;
  onToggleCameras?: () => void;
  onOpenCameraGallery?: () => void;
  /** Seasonal road closures chip (VTL-55); omitted props hide the chip. */
  showSeasonalRoads?: boolean;
  onToggleSeasonalRoads?: () => void;
  /** Road weather stations chip (VTL-61); omitted props hide the chip. */
  showRoadWeather?: boolean;
  onToggleRoadWeather?: () => void;
  /** Highway message signs chip; omitted props hide the chip. */
  showHighwaySigns?: boolean;
  onToggleHighwaySigns?: () => void;
  /** VTrans plow trucks chip; omitted props hide the chip */
  showPlows?: boolean;
  onTogglePlows?: () => void;
  showAirQuality?: boolean;
  onToggleAirQuality?: () => void;
  /** River gauges chip (VTL-81) */
  showRivers?: boolean;
  riversAutomatic?: boolean;
  onToggleRivers?: () => void;
  /** EV chargers chip (VTL-81) */
  showEvChargers?: boolean;
  onToggleEvChargers?: () => void;
  /** Fire danger chip (VTL-81) */
  showFireDanger?: boolean;
  onToggleFireDanger?: () => void;
  /** Power outages chip */
  showPowerOutages?: boolean;
  onTogglePowerOutages?: () => void;
  powerOutageCount?: number;
  /** Ferries chip (VTL-81) */
  showFerries?: boolean;
  onToggleFerries?: () => void;
  /** Called with every successful incident refresh (seasonal-road override). */
  onIncidentsLoaded?: (incidents: TravelIncident[]) => void;
  showSkiResorts: boolean;
  onToggleSkiResorts: () => void;
  showCreemeeStands: boolean;
  onToggleCreemeeStands: () => void;
  showCampingSites: boolean;
  onToggleCampingSites: () => void;
  showCampgrounds: boolean;
  onToggleCampgrounds: () => void;
  showBackcountrySites: boolean;
  onToggleBackcountrySites: () => void;
  campgroundCount: number;
  backcountryCount: number;
  showBeachSites: boolean;
  onToggleBeachSites: () => void;
  showStargazing: boolean;
  onToggleStargazing: () => void;
  showTrafficFlow: boolean;
  onToggleTrafficFlow: () => void;
  /** Opens an incident in the side panel (marker or list click) */
  onIncidentClick?: (incident: TravelIncident) => void;
  /** Opens a dark sky site in the side panel */
  onDarkSkySiteClick?: (site: DarkSkySite) => void;
  mapStyleVersion: number;
}

interface IncidentsByType {
  [key: string]: TravelIncident[];
}

/** Chips are grouped by what people are doing, not by where the data comes from */
type ChipGroup = 'weather' | 'roads' | 'places';

const CHIP_GROUPS: { id: ChipGroup; label: string }[] = [
  { id: 'roads', label: 'Roads' },
  { id: 'weather', label: 'Weather' },
  { id: 'places', label: 'Places' },
];

interface GroupedChip extends FilterChipProps {
  group: ChipGroup;
}

// =============================================================================
// Helper Functions
// =============================================================================

function getIcon(type: IncidentType, size: number = 16): ReactNode {
  const Icon = LAYER_STYLES[type].icon;
  return <Icon size={size} strokeWidth={2.5} aria-hidden="true" />;
}

function getTypeLabel(type: IncidentType, short: boolean = false): string {
  const labels: Record<IncidentType, string> = {
    ACCIDENT: 'Collisions',
    CONSTRUCTION: 'Construction',
    CLOSURE: short ? 'Closures' : 'Road Closures',
    FLOODING: short ? 'Floods' : 'Flooding',
    HAZARD: 'Hazards',
  };
  return labels[type] || 'Other';
}

/** Singular names for marker labels */
const INCIDENT_NAME: Record<IncidentType, string> = {
  ACCIDENT: 'Collision',
  CONSTRUCTION: 'Construction',
  CLOSURE: 'Road closure',
  FLOODING: 'Flooding',
  HAZARD: 'Hazard',
};

function buildIncidentMarker(incident: TravelIncident): BuiltMarker {
  const element = createMapMarker({
    layer: incident.type,
    // Hard-coded icon SVG, white via currentColor
    iconSvg: getIncidentIcon(incident.type, 16, 'currentColor'),
    label: `${INCIDENT_NAME[incident.type]}: ${incident.title}`,
    title: incident.title,
    notable: incidentSeverity(incident) > 0,
    className: 'incident-marker',
  });
  element.dataset.type = incident.type.toLowerCase();
  return { lngLat: [incident.location.lng, incident.location.lat], element };
}

/**
 * The one chip for every 511 and river-gauge report. It isn't a map layer of
 * its own (its five types are), so it has no layer color: it stays in the
 * app's green rather than taking a slot in the palette.
 */
const ROAD_REPORTS = {
  label: 'Road reports',
  icon: TrafficCone,
  description:
    'Crashes, full closures and flooding statewide; hazards, lane closures and construction as you zoom in',
};

type ChipLayer = LayerStyleKey | 'roadReports';

interface FilterChipProps {
  layer: ChipLayer;
  /** Stable hook for tests (data-chip-type) */
  chipType: string;
  active: boolean;
  onClick: () => void;
  count?: number;
  suggestion?: string;
  automatic?: boolean;
}

/** A layer toggle; label, icon and color come from the layer registry (VTL-64). */
function FilterChip({
  layer,
  chipType,
  active,
  onClick,
  count = 0,
  suggestion,
  automatic,
}: FilterChipProps) {
  const {
    label,
    icon: Icon,
    description,
  } = layer === 'roadReports' ? ROAD_REPORTS : LAYER_STYLES[layer];
  return (
    <button
      className={`filter-chip ${active ? 'active' : suggestion ? 'suggested' : ''}`}
      onClick={onClick}
      aria-pressed={active}
      data-chip-type={chipType}
      {...(layer === 'roadReports' ? {} : { style: layerColorVars(layer) })}
      {...(automatic
        ? {
            title: 'Automatic: current or forecast flooding only. Click to show all gauges.',
            'aria-description': 'Automatic flooding only; click to show all gauges',
          }
        : layer === 'riverGauges'
          ? {
              title: active
                ? 'All river gauges. Click to hide.'
                : 'River gauges hidden. Click for automatic flooding only.',
              'aria-description': active
                ? 'All gauges; click to hide'
                : 'Hidden; click for automatic flooding only',
            }
          : suggestion
            ? { title: suggestion, 'aria-description': suggestion }
            : description
              ? { title: description }
              : {})}
    >
      <span className="chip-icon">
        <Icon size={14} strokeWidth={2.5} aria-hidden="true" />
      </span>
      <span className="chip-label">{label}</span>
      {layer === 'riverGauges' && (automatic || active) && (
        <span className="chip-count" aria-hidden="true">
          {automatic ? 'Auto' : 'All'}
        </span>
      )}
      {count > 0 && <span className="chip-count">{count}</span>}
    </button>
  );
}

/**
 * Mobile: every layer chip in one row that scrolls sideways (VTL-93). Layers
 * that were on when the strip appeared come first; the order then stays put,
 * so a chip doesn't jump away from the finger that just toggled it.
 */
/**
 * Phone: one scrolling row in the bottom sheet's header. The layers that are
 * on come first, then the important ones that are off; each chip toggles its
 * layer, and "All layers" at the end opens the full set. The order is fixed
 * when the row first appears, so a chip never jumps away from a finger: one
 * turned on or off stays where it was.
 */
function ChipStrip({
  chips,
  allChips,
  isDark,
  onOpenAll,
}: {
  chips: FilterChipProps[];
  allChips: FilterChipProps[];
  isDark: boolean;
  onOpenAll?: () => void;
}) {
  const [order, setOrder] = useState<string[]>(() => chips.map((c) => c.chipType));
  // Keep cameras first, followed by condition-based recommendations. Remember
  // promoted chips for this session so toggling one never moves it under a finger.
  const [promoted, setPromoted] = useState<string[]>([]);
  const suggestions = chips.filter((c) => c.suggestion).map((c) => c.chipType);
  const additions = suggestions.filter((type) => !promoted.includes(type));
  if (additions.length > 0) setPromoted([...promoted, ...additions]);
  const added = chips.map((c) => c.chipType).filter((type) => !order.includes(type));
  if (added.length > 0) setOrder([...order, ...added]);
  const byType = new Map(allChips.map((c) => [c.chipType, c]));
  const priority = [...promoted, ...additions];
  // A snow/plow recommendation earns the next spot after cameras.
  const shown = [
    ...new Set([
      'cameras',
      ...priority.filter((type) => type === 'plows'),
      ...priority,
      'traffic',
      ...order,
      ...added,
    ]),
  ]
    .map((type) => byType.get(type))
    .filter((c): c is FilterChipProps => c !== undefined);

  return (
    <div className={`chip-strip ${isDark ? 'dark' : ''}`} role="toolbar" aria-label="Layers">
      <div className="chip-strip-scroll">
        {shown.map((chip) => (
          <FilterChip key={chip.chipType} {...chip} />
        ))}
      </div>
      {onOpenAll && (
        <button
          type="button"
          className="filter-chip chip-strip-all"
          aria-label="All layers"
          onClick={onOpenAll}
        >
          <span className="chip-icon">
            <Layers size={14} strokeWidth={2.5} aria-hidden="true" />
          </span>
          <span className="chip-label" aria-hidden="true">
            Layers
          </span>
        </button>
      )}
    </div>
  );
}

// =============================================================================
// Component
// =============================================================================

function TravelLayer({
  map,
  visible,
  compact = false,
  suggestions,
  chipStripContainer = null,
  onOpenAllLayers,
  currentZoom,
  isDark,
  showWeatherStations,
  onToggleWeatherStations,
  showCameras = false,
  onToggleCameras,
  onOpenCameraGallery,
  showSeasonalRoads = false,
  onToggleSeasonalRoads,
  showRoadWeather = false,
  onToggleRoadWeather,
  showHighwaySigns = false,
  onToggleHighwaySigns,
  showPlows = false,
  onTogglePlows,
  showAirQuality = false,
  onToggleAirQuality,
  showRivers = false,
  riversAutomatic = false,
  onToggleRivers,
  showEvChargers = false,
  onToggleEvChargers,
  showFireDanger = false,
  onToggleFireDanger,
  showPowerOutages = false,
  onTogglePowerOutages,
  powerOutageCount = 0,
  showFerries = false,
  onToggleFerries,
  onIncidentsLoaded,
  showSkiResorts,
  onToggleSkiResorts,
  showCreemeeStands,
  onToggleCreemeeStands,
  showCampingSites,
  onToggleCampingSites,
  showCampgrounds,
  onToggleCampgrounds,
  showBackcountrySites,
  onToggleBackcountrySites,
  campgroundCount,
  backcountryCount,
  showBeachSites,
  onToggleBeachSites,
  showStargazing,
  onToggleStargazing,
  showTrafficFlow,
  onToggleTrafficFlow,
  onIncidentClick,
  onDarkSkySiteClick,
  mapStyleVersion,
}: TravelLayerProps) {
  const [incidents, setIncidents] = useState<TravelIncident[]>([]);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [openGroups, setOpenGroups] = useState<Record<ChipGroup, boolean>>({
    roads: false,
    weather: false,
    places: false,
  });
  const [showOffSeason, setShowOffSeason] = useState(false);
  // One chip for all road reports; zoom decides which show (shouldShowIncident)
  const [showReports, setShowReports] = useState(true);
  const [selectedIncident, setSelectedIncident] = useState<TravelIncident | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Sources that failed on the last refresh while others loaded
  const [unavailableSources, setUnavailableSources] = useState<string[]>([]);
  const onIncidentsLoadedRef = useRef(onIncidentsLoaded);
  useEffect(() => {
    onIncidentsLoadedRef.current = onIncidentsLoaded;
  }, [onIncidentsLoaded]);

  // Each source's last incidents, so a fast source can show before a slow one
  // returns, and a refresh doesn't drop the slow source's markers meanwhile (VTL-89)
  const bySourceRef = useRef(new Map<string, TravelIncident[]>());

  // Fetch incidents function (accessible to retry button)
  const fetchIncidentsData = useCallback(async (): Promise<void> => {
    if (!map) return;

    setLoading(true);
    try {
      setError(null); // Clear previous errors
      const { incidents: data, unavailableSources: failed } = await fetchAllIncidentsWithStatus(
        (label, list) => {
          bySourceRef.current.set(label, list);
          const soFar = [...bySourceRef.current.values()].flat();
          setIncidents(soFar);
          onIncidentsLoadedRef.current?.(soFar);
        },
      );
      for (const label of failed) bySourceRef.current.delete(label);
      setIncidents(data);
      onIncidentsLoadedRef.current?.(data);
      setUnavailableSources(failed);
      setLastUpdated(new Date());
    } catch (error) {
      if (LIVEVIEW_STATE === 'NH') {
        bySourceRef.current.clear();
        setIncidents([]);
        onIncidentsLoadedRef.current?.([]);
      }
      if (import.meta.env.DEV) {
        console.error('Error fetching travel incidents:', error);
      }
      setError(error instanceof Error ? error.message : 'Failed to load incidents');
    } finally {
      setLoading(false);
    }
  }, [map]);

  // Fetch incidents on mount, then every 2 minutes while the page is visible
  useEffect(() => {
    if (!map) return;
    void fetchIncidentsData();
  }, [map, fetchIncidentsData]);
  useVisibleInterval(() => void fetchIncidentsData(), map ? INTERVALS.INCIDENTS_REFRESH : null);

  const onIncidentClickRef = useRef(onIncidentClick);
  useEffect(() => {
    onIncidentClickRef.current = onIncidentClick;
  }, [onIncidentClick]);

  /** Remove the highlighted route, if any */
  const clearHighlight = useCallback((): void => {
    if (!map) return;
    if (map.getLayer('incident-highlight')) map.removeLayer('incident-highlight');
    if (map.getLayer('incident-highlight-outline')) map.removeLayer('incident-highlight-outline');
    if (map.getSource('incident-highlight')) map.removeSource('incident-highlight');
  }, [map]);

  /** Highlight an incident's route in its layer color; optionally bring it into view */
  const showHighlight = useCallback(
    (incident: TravelIncident, fit: boolean): void => {
      if (!map) return;
      clearHighlight();
      const color = getIncidentColor(incident.type).primary;
      if (incident.geometry?.type === 'LineString') {
        map.addSource('incident-highlight', {
          type: 'geojson',
          data: { type: 'Feature', properties: {}, geometry: incident.geometry },
        });
        map.addLayer({
          id: 'incident-highlight-outline',
          type: 'line',
          source: 'incident-highlight',
          paint: { 'line-color': color, 'line-width': 8, 'line-opacity': 0.4 },
        });
        map.addLayer({
          id: 'incident-highlight',
          type: 'line',
          source: 'incident-highlight',
          paint: { 'line-color': color, 'line-width': 4, 'line-opacity': 0.8 },
        });
      }
      if (!fit) return;
      const coordinates = incident.geometry?.coordinates;
      if (coordinates && coordinates.length > 0) {
        const bounds = coordinates.reduce(
          (bnds, coord) => bnds.extend(coord),
          new maplibregl.LngLatBounds(coordinates[0], coordinates[0]),
        );
        map.fitBounds(bounds, {
          padding: { top: 100, bottom: 100, left: 450, right: 100 },
          maxZoom: 14,
        });
      } else if (incident.location?.lat && incident.location?.lng) {
        // Point reports (like flooding): fly to the location
        map.flyTo({
          center: [incident.location.lng, incident.location.lat],
          zoom: 13,
          duration: 1500,
          padding: { top: 100, bottom: 100, left: 450, right: 100 },
        });
      }
    },
    [map, clearHighlight],
  );

  // List item: toggle the highlight and zoom to it; selecting also opens the panel
  const handleIncidentClick = (incident: TravelIncident): void => {
    if (!map) return;
    if (selectedIncident?.id === incident.id) {
      setSelectedIncident(null);
      clearHighlight();
      return;
    }
    setSelectedIncident(incident);
    showHighlight(incident, true);
    onIncidentClickRef.current?.(incident);
  };

  // Map marker: highlight in place (the user is already looking there) and open the panel
  const handleMarkerActivate = useCallback(
    (incident: TravelIncident): void => {
      setSelectedIncident(incident);
      showHighlight(incident, false);
      onIncidentClickRef.current?.(incident);
    },
    [showHighlight],
  );

  // Drop the highlighted route only once its incident is filtered off (e.g. the
  // Construction chip is turned off). Closing the side panel or opening
  // something else keeps it (VTL-79)
  const highlightStale =
    selectedIncident !== null &&
    (!showReports || !shouldShowIncident(selectedIncident, currentZoom));
  useEffect(() => {
    if (!highlightStale) return;
    clearHighlight();
    setSelectedIncident(null);
  }, [highlightStale, clearHighlight]);

  // Filter incidents by active filters and zoom level
  // Memoize to prevent unnecessary marker recreation
  const visibleIncidents = useMemo(() => {
    if (!showReports) return [];
    return incidents.filter((incident) => shouldShowIncident(incident, currentZoom));
  }, [incidents, currentZoom, showReports]);

  // Incidents with a usable location get a marker
  const markerIncidents = useMemo(
    () => visibleIncidents.filter((i) => i.location?.lat && i.location?.lng),
    [visibleIncidents],
  );
  useMapMarkers(map, visible, markerIncidents, buildIncidentMarker, handleMarkerActivate);

  // Remove the highlight route when the layer unmounts
  useEffect(() => {
    if (!map) return;
    return () => {
      // The parent may already have removed the map (see FINDINGS C1)
      try {
        if (map.getLayer('incident-highlight')) map.removeLayer('incident-highlight');
        if (map.getLayer('incident-highlight-outline'))
          map.removeLayer('incident-highlight-outline');
        if (map.getSource('incident-highlight')) map.removeSource('incident-highlight');
      } catch {
        // Map already destroyed; nothing to clean up
      }
    };
  }, [map]);

  // Group incidents by type
  const incidentsByType: IncidentsByType = visibleIncidents.reduce((acc, incident) => {
    const incidentList = acc[incident.type] ?? (acc[incident.type] = []);
    incidentList.push(incident);
    return acc;
  }, {} as IncidentsByType);

  const totalCount = visibleIncidents.length;

  const chips: GroupedChip[] = [];
  /** Adds a chip; layers whose toggle wasn't passed in get none */
  const addChip = (
    group: ChipGroup,
    layer: ChipLayer,
    chipType: string,
    active: boolean,
    onClick: (() => void) | undefined,
    count?: number,
  ): void => {
    if (!onClick || !layerAvailable(layer)) return;
    const suggestion = !active && layer !== 'roadReports' ? suggestions?.[layer] : undefined;
    chips.push({
      group,
      layer,
      chipType,
      active,
      onClick,
      ...(count ? { count } : {}),
      ...(suggestion ? { suggestion } : {}),
      ...(layer === 'riverGauges' && riversAutomatic ? { automatic: true } : {}),
    });
  };
  addChip('weather', 'weatherStations', 'weather', showWeatherStations, onToggleWeatherStations);
  addChip('weather', 'airQuality', 'air', showAirQuality, onToggleAirQuality);
  addChip('weather', 'riverGauges', 'rivers', showRivers, onToggleRivers);
  addChip('weather', 'fireDanger', 'fire', showFireDanger, onToggleFireDanger);
  addChip(
    'weather',
    'powerOutages',
    'outages',
    showPowerOutages,
    onTogglePowerOutages,
    powerOutageCount,
  );
  if (!compact) addChip('roads', 'trafficFlow', 'traffic', showTrafficFlow, onToggleTrafficFlow);
  addChip('roads', 'trafficCameras', 'cameras', showCameras, onToggleCameras);
  addChip('roads', 'roadWeather', 'roadwx', showRoadWeather, onToggleRoadWeather);
  addChip('roads', 'highwaySigns', 'signs', showHighwaySigns, onToggleHighwaySigns);
  addChip('roads', 'plowTrucks', 'plows', showPlows, onTogglePlows);
  addChip(
    'roads',
    'roadReports',
    'reports',
    showReports,
    () => setShowReports((on) => !on),
    totalCount,
  );
  addChip('roads', 'seasonalRoads', 'seasonal', showSeasonalRoads, onToggleSeasonalRoads);
  if (compact) addChip('roads', 'trafficFlow', 'traffic', showTrafficFlow, onToggleTrafficFlow);
  addChip('places', 'skiResorts', 'ski', showSkiResorts, onToggleSkiResorts);
  addChip('places', 'stargazing', 'stargazing', showStargazing, onToggleStargazing);
  addChip('places', 'creemeeStands', 'creemee', showCreemeeStands, onToggleCreemeeStands);
  addChip('places', 'campingSites', 'camping', showCampingSites, onToggleCampingSites);
  addChip('places', 'beachSites', 'beach', showBeachSites, onToggleBeachSites);
  addChip(compact ? 'roads' : 'places', 'evChargers', 'ev', showEvChargers, onToggleEvChargers);
  addChip(compact ? 'roads' : 'places', 'ferries', 'ferries', showFerries, onToggleFerries);

  // A chip that's off and out of season waits in the "Out of season" group.
  // One that's on always stays in its group, so it can be found to turn off.
  const month = new Date().getMonth() + 1;
  const isOffSeason = (chip: GroupedChip): boolean =>
    !chip.active &&
    !chip.suggestion &&
    chip.layer !== 'roadReports' &&
    !isChipInSeason(chip.layer, month);
  const seasonChips = chips.filter((chip) => !isOffSeason(chip));
  const offSeasonChips = chips.filter(isOffSeason);
  // Within a group, the most important layers come first (config/layerTiers.ts)
  const chipTier = (chip: GroupedChip): number =>
    chip.suggestion ? 0 : chip.layer === 'roadReports' ? 1 : layerTier(chip.layer, month);
  // Phone bar: what's on, then the important layers that are off (tiers 1-2,
  // and places in season), most important first
  const isCommon = (chip: GroupedChip): boolean =>
    chipTier(chip) <= 2 || (chip.group === 'places' && chipTier(chip) === 3);
  const barChips = [
    ...byTier(
      chips.filter((chip) => chip.active),
      chipTier,
    ),
    ...byTier(
      seasonChips.filter((chip) => !chip.active && isCommon(chip)),
      chipTier,
    ),
  ];

  const showReportList =
    showReports && !showStargazing && !showCampingSites && (!compact || openGroups.roads);

  if (!visible) return null;

  return (
    <div className="travel-section">
      {chipStripContainer &&
        createPortal(
          <ChipStrip
            chips={barChips}
            allChips={chips}
            isDark={isDark}
            {...(onOpenAllLayers ? { onOpenAll: onOpenAllLayers } : {})}
          />,
          chipStripContainer,
        )}
      {/* TODO(VTL-45 Phase 4): make the header a <button> (see docs/review/FINDINGS.md, Low/a11y) */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
      <div className="section-header" onClick={() => setExpanded(!expanded)}>
        <h3>
          Map features
          {totalCount > 0 && <span className="incident-badge">{totalCount}</span>}
        </h3>
        <button
          className="expand-toggle"
          aria-label={expanded ? 'Collapse map features' : 'Expand map features'}
          aria-expanded={expanded}
          aria-controls="map-features-content"
        >
          {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>
      </div>

      {expanded && (
        <div className="section-content" id="map-features-content">
          {CHIP_GROUPS.map(({ id, label }) => {
            const groupChips = byTier(
              seasonChips.filter((chip) => chip.group === id),
              (chip) => (compact && chip.layer === 'trafficFlow' ? 5 : chipTier(chip)),
            );
            const groupLabel = compact
              ? { roads: 'Travel', weather: 'Weather & conditions', places: 'Recreation' }[id]
              : label;
            const groupOpen = !compact || openGroups[id];
            const activeCount = groupChips.filter((chip) => chip.active).length;
            const suggested = groupChips.filter((chip) => chip.suggestion);
            if (groupChips.length === 0) return null;
            return (
              <div key={id} className="filter-group" role="group" aria-label={groupLabel}>
                {compact ? (
                  <button
                    type="button"
                    className="filter-group-toggle"
                    aria-expanded={groupOpen}
                    aria-controls={`layer-group-${id}`}
                    onClick={() => setOpenGroups((groups) => ({ ...groups, [id]: !groups[id] }))}
                  >
                    <span>{groupLabel}</span>
                    {suggested.length > 0 ? (
                      <span className="group-active-count group-suggested-count">
                        {suggested.length} suggested
                      </span>
                    ) : (
                      activeCount > 0 && (
                        <span className="group-active-count">{activeCount} on</span>
                      )
                    )}
                    {groupOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  </button>
                ) : (
                  <h4 className="filter-group-label">{label}</h4>
                )}
                <div id={`layer-group-${id}`} hidden={!groupOpen}>
                  <div className="filter-chips">
                    {groupChips.map((chip) => (
                      <FilterChip key={chip.chipType} {...chip} />
                    ))}
                  </div>
                  {suggested.map((chip) => (
                    <p key={chip.chipType} className="layer-suggestion-note">
                      {chip.suggestion}
                    </p>
                  ))}
                  {id === 'roads' && showCameras && onOpenCameraGallery && (
                    <button
                      type="button"
                      className="camera-gallery-inline-btn"
                      onClick={onOpenCameraGallery}
                    >
                      <span>Open camera gallery</span>
                      <ChevronRight size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {offSeasonChips.length > 0 && (
            <div className="filter-group filter-offseason">
              <button
                type="button"
                className="filter-offseason-toggle"
                aria-expanded={showOffSeason}
                aria-controls="offseason-chips"
                onClick={() => setShowOffSeason((open) => !open)}
              >
                {showOffSeason ? (
                  <ChevronDown size={14} aria-hidden="true" />
                ) : (
                  <ChevronRight size={14} aria-hidden="true" />
                )}
                Out of season ({offSeasonChips.length})
              </button>
              {showOffSeason && (
                <div className="filter-chips" id="offseason-chips">
                  {offSeasonChips.map((chip) => (
                    <FilterChip key={chip.chipType} {...chip} />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Stargazing content - shown when stargazing chip is active */}
          {showStargazing && (
            <div hidden={compact && !openGroups.places}>
              <StargazingLayer
                map={map}
                isDark={isDark}
                key={mapStyleVersion}
                {...(onDarkSkySiteClick ? { onSiteClick: onDarkSkySiteClick } : {})}
              />
            </div>
          )}

          {/* Camping content - shown when camping chip is active */}
          {showCampingSites && (
            <div hidden={compact && !openGroups.places}>
              <CampingContent
                showCampgrounds={showCampgrounds}
                onToggleCampgrounds={onToggleCampgrounds}
                showBackcountrySites={showBackcountrySites}
                onToggleBackcountrySites={onToggleBackcountrySites}
                campgroundCount={campgroundCount}
                backcountryCount={backcountryCount}
              />
            </div>
          )}

          {/* Incidents content - hidden when road reports are off, or stargazing or camping is active */}
          {showReportList && (
            <>
              {/* Loading state with skeleton, until the first source shows something */}
              {loading && totalCount === 0 && (
                <div className="incidents-skeleton" aria-live="polite" aria-busy="true">
                  <div className="skeleton-item" />
                  <div className="skeleton-item" />
                  <div className="skeleton-item" />
                </div>
              )}

              {/* Last updated timestamp */}
              {lastUpdated && !loading && (
                <div className="last-updated" aria-live="polite">
                  <span style={{ fontSize: '11px', opacity: 0.7 }}>
                    Updated{' '}
                    {lastUpdated.toLocaleTimeString('en-US', {
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              )}

              {/* Error state with retry */}
              {error && !loading && (
                <div className="incidents-error" role="alert" aria-live="assertive">
                  <p style={{ margin: '0 0 8px 0', color: '#ef4444' }}>
                    ⚠️ Failed to load incidents
                  </p>
                  <p style={{ margin: '0 0 8px 0', fontSize: '12px', opacity: 0.8 }}>{error}</p>
                  <button
                    className="retry-button"
                    onClick={() => {
                      void fetchIncidentsData();
                    }}
                    aria-label="Retry loading incidents"
                  >
                    Retry
                  </button>
                </div>
              )}

              {/* Partial outage: some sources loaded, others didn't */}
              {!error && !loading && unavailableSources.length > 0 && (
                <div className="incidents-partial" role="status">
                  ⚠️ {unavailableSources.join(' and ')} unavailable right now. Showing what loaded.
                </div>
              )}

              {/* Incidents list. Never claim "no incidents" when a fetch failed. */}
              {!error && !loading && totalCount === 0 && (
                <div className="no-incidents">
                  {incidents.length > 0 ? (
                    // Loaded, but these only show closer in
                    <p>Nothing serious reported. Zoom in for construction and lane closures.</p>
                  ) : unavailableSources.length === 0 ? (
                    <>
                      <span className="success-icon">✓</span>
                      <p>No travel incidents reported</p>
                    </>
                  ) : (
                    <p>No incidents in the data that loaded</p>
                  )}
                </div>
              )}

              {totalCount > 0 && (
                <div className="incidents-list">
                  {(Object.keys(incidentsByType) as IncidentType[]).sort().map((type) => (
                    <div key={type} className="incident-group">
                      <div className="group-header">
                        <span
                          className="group-icon"
                          style={{ color: getIncidentColor(type).primary }}
                        >
                          {getIcon(type)}
                        </span>
                        <span className="group-title">
                          {getTypeLabel(type)} ({incidentsByType[type]?.length ?? 0})
                        </span>
                      </div>
                      {(incidentsByType[type] ?? []).map((incident) => (
                        // TODO(VTL-45 Phase 4/H15): keyboard access for incident items
                        // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
                        <div
                          key={incident.id}
                          className={`incident-item ${selectedIncident?.id === incident.id ? 'selected' : ''} ${incident.geometry || incident.location ? 'clickable' : ''}`}
                          data-incident-type={incident.type.toLowerCase()}
                          style={layerColorVars(incident.type)}
                          onClick={() =>
                            (incident.geometry || incident.location) &&
                            handleIncidentClick(incident)
                          }
                        >
                          <div className="incident-title">
                            {incident.title}
                            {(incident.geometry || incident.location) &&
                              selectedIncident?.id === incident.id && (
                                <span style={{ marginLeft: '8px', fontSize: '12px' }}>📍</span>
                              )}
                          </div>
                          {incident.roadName && (
                            <div className="incident-road">{incident.roadName}</div>
                          )}
                          {incident.description && (
                            <div className="incident-desc">{incident.description}</div>
                          )}
                          <div className="incident-source">
                            {incident.source}
                            {(incident.geometry || incident.location) && (
                              <span style={{ marginLeft: '8px', fontSize: '11px', opacity: 0.7 }}>
                                • Click to view
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}

              {/* Zoom hint: more reports show closer in */}
              {currentZoom < REPORTS_ALL_ZOOM && incidents.length > totalCount && (
                <div className="zoom-hint">
                  <ZoomIn size={16} />
                  <span>
                    Zoom in to see {incidents.length - totalCount} more report
                    {incidents.length - totalCount === 1 ? '' : 's'}
                  </span>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default memo(TravelLayer);
