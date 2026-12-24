/**
 * DriveDetail - "Check a drive": point-to-point live road conditions across Vermont.
 *
 * Users pick From & To via Vermont autocomplete (all 256 towns, ski areas,
 * car ferries, notches, and hubs) or 1-tap popular quick-picks / recent drives /
 * GPS location, then see the traffic-aware drive time, closed-notch warnings,
 * pavement temperatures, highway signs, 511 incidents, NWS alerts, active plows,
 * and live traffic cameras in driving order.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  Clock,
  ChevronRight,
  Compass,
  LocateFixed,
  MapPin,
  MessageSquareWarning,
  MountainSnow,
  Navigation,
  RefreshCw,
  Ship,
  Signpost,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { DetailPanelContent } from '../../types/detailPanel';
import {
  endpointFromPlace,
  findDrivePlace,
  popularDrivePlaces,
  searchDrivePlaces,
  type DriveEndpoint,
  type DrivePlace,
  type DrivePlaceKind,
} from '../../data/drivePlaces';
import { resolveActiveSeason } from '../../config/seasons';
import { LAYER_STYLES, layerColorVars } from '../../config/layers';
import type { HighwaySign } from '../../services/highwaySignApi';
import { routeSignRisk, SIGN_CLOSED, signMessage } from '../../utils/highwaySigns';
import { describeFriction, describeRoadRisk, getRoadRisk } from '../../utils/roadWeather';
import { isFullClosure } from '../../utils/seasonalRoads';
import { sortAlerts, severityColor } from '../../utils/alerts';
import { formatDateTime } from '../../utils/formatDateTime';
import { getObservationAge } from '../../utils/observationAge';
import { formatDistance, formatDuration, type DriveReport } from '../../utils/driveReport';
import { SOURCES } from '../../utils/sourceLinks';
import Temp from '../Temp';
import WinterOutlook from '../WinterOutlook';
import { CameraStrip } from './NearbyCameras';
import DestinationWeather from './DestinationWeather';
import { DetailRows, DetailSource, DetailStatus } from './DetailParts';
import './DetailViews.css';
import './Corridor.css';
import './DriveDetail.css';

const LAST_FROM_KEY = 'vtl:drive:lastFrom';
const RECENT_DRIVES_KEY = 'vtl:drive:recent';
const MAX_RECENT = 4;

// Same Vermont map bounds as backend /api/route
const IN_MAP_BOUNDS = (lat: number, lng: number): boolean =>
  lat >= 40.5 && lat <= 47.5 && lng >= -77.5 && lng <= -68.5;

const TONE = { bad: 'bad', warn: 'warn', ok: 'neutral' } as const;

const PLACE_ICON: Record<DrivePlaceKind, LucideIcon> = {
  town: MapPin,
  hub: Compass,
  ski: MountainSnow,
  ferry: Ship,
  notch: Signpost,
};

interface RecentDrive {
  fromId: string;
  toId: string;
}

function readLastFrom(): DriveEndpoint | undefined {
  try {
    const id = localStorage.getItem(LAST_FROM_KEY);
    if (!id) return undefined;
    const place = findDrivePlace(id);
    return place ? endpointFromPlace(place) : undefined;
  } catch {
    return undefined;
  }
}

function saveLastFrom(endpoint: DriveEndpoint | undefined): void {
  if (!endpoint || endpoint.isUserLocation || !findDrivePlace(endpoint.id)) return;
  try {
    localStorage.setItem(LAST_FROM_KEY, endpoint.id);
  } catch {
    // Ignore storage errors (private browsing, quota)
  }
}

function readRecentDrives(): RecentDrive[] {
  try {
    const raw = localStorage.getItem(RECENT_DRIVES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RecentDrive =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as RecentDrive).fromId === 'string' &&
          typeof (item as RecentDrive).toId === 'string' &&
          Boolean(findDrivePlace((item as RecentDrive).fromId)) &&
          Boolean(findDrivePlace((item as RecentDrive).toId)),
      )
      .slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

function saveRecentDrive(from: DriveEndpoint, to: DriveEndpoint): RecentDrive[] {
  if (from.isUserLocation || to.isUserLocation) return readRecentDrives();
  if (!findDrivePlace(from.id) || !findDrivePlace(to.id)) return readRecentDrives();
  const prev = readRecentDrives().filter((r) => !(r.fromId === from.id && r.toId === to.id));
  const next = [{ fromId: from.id, toId: to.id }, ...prev].slice(0, MAX_RECENT);
  try {
    localStorage.setItem(RECENT_DRIVES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

/** One entry per message: the same words often run on several signs in a row */
function groupSigns(signs: HighwaySign[]): { text: string; signs: HighwaySign[] }[] {
  const groups = new Map<string, HighwaySign[]>();
  for (const sign of signs) {
    const text = signMessage(sign);
    groups.set(text, [...(groups.get(text) ?? []), sign]);
  }
  return [...groups].map(([text, list]) => ({ text, signs: list }));
}

interface PlaceComboboxProps {
  label: string;
  placeholder: string;
  value: DriveEndpoint | undefined;
  excludeId?: string | undefined;
  onSelect: (endpoint: DriveEndpoint | undefined) => void;
  onFocusField: () => void;
  trailingAction?: React.ReactNode;
}

function PlaceCombobox({
  label,
  placeholder,
  value,
  excludeId,
  onSelect,
  onFocusField,
  trailingAction,
}: PlaceComboboxProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const query = draft ?? value?.name ?? '';

  const results = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed || trimmed === value?.name) return [];
    return searchDrivePlaces(trimmed, 8).filter((p) => p.id !== excludeId);
  }, [query, value?.name, excludeId]);

  const showList = open && query.trim().length > 0 && query.trim() !== value?.name;
  const activeId = showList && results[active] ? `${listId}-opt-${active}` : undefined;

  const choose = (place: DrivePlace): void => {
    onSelect(endpointFromPlace(place));
    setDraft(null);
    setOpen(false);
    inputRef.current?.blur();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      if (results.length) setActive((i) => (i + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (results.length) setActive((i) => (i - 1 + results.length) % results.length);
    } else if (e.key === 'Enter') {
      const pick = results[active];
      if (showList && pick) {
        e.preventDefault();
        choose(pick);
      }
    } else if (e.key === 'Escape') {
      if (open) {
        e.stopPropagation();
        setOpen(false);
        setDraft(null);
      }
    }
  };

  return (
    <div className="drive-field">
      <div className="drive-input-row">
        <input
          ref={inputRef}
          type="text"
          className="drive-input"
          placeholder={placeholder}
          value={query}
          role="combobox"
          aria-label={label}
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeId}
          autoComplete="off"
          spellCheck={false}
          onFocus={() => {
            onFocusField();
            setOpen(true);
            // Select existing value so typing immediately replaces it
            if (value) inputRef.current?.select();
          }}
          onChange={(e) => {
            const next = e.target.value;
            setDraft(next);
            setActive(0);
            setOpen(true);
            if (!next.trim() && value) onSelect(undefined);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => {
            setTimeout(() => {
              setOpen(false);
              // Revert uncommitted text to the last valid selection
              setDraft(null);
            }, 150);
          }}
        />
        {query ? (
          <button
            type="button"
            className="drive-field-btn"
            aria-label={`Clear ${label.toLowerCase()}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setDraft('');
              onSelect(undefined);
              inputRef.current?.focus();
            }}
          >
            <X size={14} aria-hidden="true" />
          </button>
        ) : (
          trailingAction
        )}
      </div>

      <ul id={listId} role="listbox" className="drive-suggestions" hidden={!showList}>
        {results.map((place, i) => {
          const Icon = PLACE_ICON[place.kind];
          return (
            <li
              key={place.id}
              id={`${listId}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              className={`drive-suggestion ${i === active ? 'active' : ''}`}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(place);
              }}
              onMouseEnter={() => setActive(i)}
            >
              <Icon size={15} className="drive-suggestion-icon" aria-hidden="true" />
              <span className="drive-suggestion-text">
                <span className="drive-suggestion-name">{place.name}</span>
                <span className="drive-suggestion-detail">{place.detail}</span>
              </span>
            </li>
          );
        })}
        {showList && results.length === 0 && (
          <li className="drive-suggestion-empty" role="presentation">
            No matching Vermont places
          </li>
        )}
      </ul>
    </div>
  );
}

interface DriveDetailProps {
  from?: DriveEndpoint | undefined;
  to?: DriveEndpoint | undefined;
  report?: DriveReport | undefined;
  routeLoading?: boolean | undefined;
  routeConfigured?: boolean | undefined;
  routeNotFound?: boolean | undefined;
  routeError?: string | undefined;
  onOpen?: ((content: DetailPanelContent) => void) | undefined;
  isDark: boolean;
}

export default function DriveDetail({
  from,
  to,
  report,
  routeLoading = false,
  routeConfigured = true,
  routeNotFound = false,
  routeError,
  onOpen,
  isDark,
}: DriveDetailProps) {
  const queryClient = useQueryClient();
  const [activeField, setActiveField] = useState<'from' | 'to'>(from ? 'to' : 'from');
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const prefilledRef = useRef(false);

  const popular = useMemo(() => popularDrivePlaces(resolveActiveSeason()), []);

  // Pre-fill `from` from last used Vermont place once when opening with `from` empty
  useEffect(() => {
    if (prefilledRef.current || from || !onOpen) return;
    prefilledRef.current = true;
    const saved = readLastFrom();
    if (saved && saved.id !== to?.id) {
      onOpen({ type: 'drive', from: saved, ...(to ? { to } : {}) });
    }
  }, [from, to, onOpen]);

  // Persist lastFrom + recent drives to localStorage once a complete route loads
  useEffect(() => {
    if (from) saveLastFrom(from);
  }, [from]);

  useEffect(() => {
    if (from && to && report) {
      saveRecentDrive(from, to);
    }
  }, [from, to, report]);

  const sameEndpoint = Boolean(
    from && to && Math.hypot(from.lat - to.lat, from.lng - to.lng) < 0.0005,
  );
  const bothSelected = Boolean(from && to && !sameEndpoint);
  const recent = bothSelected ? [] : readRecentDrives();

  const updateEndpoints = (
    nextFrom: DriveEndpoint | undefined,
    nextTo: DriveEndpoint | undefined,
  ): void => {
    setGeoError(null);
    onOpen?.({
      type: 'drive',
      ...(nextFrom ? { from: nextFrom } : {}),
      ...(nextTo ? { to: nextTo } : {}),
    });
  };

  const handleSwap = (): void => {
    updateEndpoints(to, from);
  };

  const handleUseMyLocation = (): void => {
    setGeoError(null);
    if (!('geolocation' in navigator)) {
      setGeoError('Location isn’t available in this browser.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const { latitude: lat, longitude: lng } = pos.coords;
        if (!IN_MAP_BOUNDS(lat, lng)) {
          setGeoError(
            'Your location is outside the Vermont map area. Pick a Vermont town instead.',
          );
          return;
        }
        updateEndpoints(
          { id: 'my-location', name: 'My location', lat, lng, isUserLocation: true },
          to,
        );
        setActiveField('to');
      },
      () => {
        setLocating(false);
        setGeoError('Couldn’t read your location. Allow location access or pick a town below.');
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    );
  };

  const targetField: 'from' | 'to' = !from ? 'from' : !to ? 'to' : activeField;

  const handleQuickPick = (place: DrivePlace): void => {
    const endpoint = endpointFromPlace(place);
    if (targetField === 'from') {
      const nextTo = to?.id === place.id ? undefined : to;
      updateEndpoints(endpoint, nextTo);
      setActiveField('to');
    } else {
      const nextFrom = from?.id === place.id ? undefined : from;
      updateEndpoints(nextFrom, endpoint);
    }
  };

  const handleRecentClick = (item: RecentDrive): void => {
    const f = findDrivePlace(item.fromId);
    const t = findDrivePlace(item.toId);
    if (f && t) updateEndpoints(endpointFromPlace(f), endpointFromPlace(t));
  };

  const coldest = report?.coldest ?? null;
  const lowestGrip = report?.lowestGrip ?? null;
  const coldestAge = coldest ? getObservationAge(coldest.observedAt) : null;
  const hazardStations =
    report?.stations.filter((station) => getRoadRisk(station) === 'hazard') ?? [];
  const freezingStations =
    report?.stations.filter((station) => getRoadRisk(station) === 'freezing') ?? [];
  const closureCount =
    (report?.incidents.filter(isFullClosure).length ?? 0) +
    (report?.seasonalWarnings.filter(
      ({ status }) => status.status === 'closed511' || status.status === 'seasonal',
    ).length ?? 0);
  const collisionCount =
    report?.incidents.filter((incident) => incident.type === 'ACCIDENT').length ?? 0;
  const hazardCount =
    report?.incidents.filter(
      (incident) => incident.type === 'FLOODING' || incident.type === 'HAZARD',
    ).length ?? 0;
  const severeAlertCount =
    report?.alerts.filter(
      ({ properties }) => properties.severity === 'Severe' || properties.severity === 'Extreme',
    ).length ?? 0;
  const urgentSignCount = new Set(
    report?.signs.filter((sign) => routeSignRisk(sign) !== null).map(signMessage) ?? [],
  ).size;
  const conditionCounts: string[] = [
    closureCount > 0 ? `${closureCount} closure${closureCount === 1 ? '' : 's'}` : '',
    collisionCount > 0 ? `${collisionCount} collision${collisionCount === 1 ? '' : 's'}` : '',
    hazardCount > 0 ? `${hazardCount} road hazard${hazardCount === 1 ? '' : 's'}` : '',
    severeAlertCount > 0
      ? `${severeAlertCount} severe/extreme weather alert${severeAlertCount === 1 ? '' : 's'}`
      : '',
    hazardStations.length > 0
      ? `${hazardStations.length} slippery-road report${hazardStations.length === 1 ? '' : 's'}`
      : '',
    urgentSignCount > 0
      ? `${urgentSignCount} highway warning${urgentSignCount === 1 ? '' : 's'}`
      : '',
    freezingStations.length > 0
      ? `${freezingStations.length} freezing pavement report${freezingStations.length === 1 ? '' : 's'}`
      : '',
  ].filter(Boolean);
  const reportCount =
    (report?.alerts.length ?? 0) +
    (report?.incidents.length ?? 0) +
    (report?.seasonalWarnings.length ?? 0);

  return (
    <div className={`detail-view drive-detail ${isDark ? 'dark' : ''}`}>
      {!bothSelected && (
        <p className="detail-note drive-intro">
          Pick a start and destination in Vermont to check live road temperatures, incidents, alerts
          and cameras along your route.
        </p>
      )}

      <div className="drive-picker">
        <div className="drive-track" aria-hidden="true">
          <span className="drive-track-dot drive-track-dot--start" />
          <span className="drive-track-line" />
          <span className="drive-track-dot drive-track-dot--end" />
        </div>

        <div className="drive-fields">
          <PlaceCombobox
            label="Starting point"
            placeholder="From: town, ski area, or hub…"
            value={from}
            excludeId={to?.id}
            onSelect={(next) => {
              updateEndpoints(next, to);
              if (next && !to) setActiveField('to');
            }}
            onFocusField={() => setActiveField('from')}
            trailingAction={
              <button
                type="button"
                className="drive-field-btn drive-locate-btn"
                aria-label="Use my location as starting point"
                title="Use my location"
                disabled={locating}
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleUseMyLocation}
              >
                <LocateFixed size={15} aria-hidden="true" />
              </button>
            }
          />
          <PlaceCombobox
            label="Destination"
            placeholder="To: town, ski area, or hub…"
            value={to}
            excludeId={from?.id}
            onSelect={(next) => updateEndpoints(from, next)}
            onFocusField={() => setActiveField('to')}
          />
        </div>

        <button
          type="button"
          className="drive-swap-btn"
          aria-label="Swap start and destination"
          title="Swap"
          disabled={!from && !to}
          onClick={handleSwap}
        >
          <ArrowUpDown size={16} aria-hidden="true" />
        </button>
      </div>

      {geoError && (
        <p className="drive-inline-error" role="status">
          {geoError}
        </p>
      )}

      {sameEndpoint && (
        <p className="drive-inline-error" role="status">
          Pick two different locations to check the drive between them.
        </p>
      )}

      {/* Quick-picks & recent drives while picking endpoints */}
      {!bothSelected && (
        <>
          {recent.length > 0 && (
            <section className="detail-section drive-quick-section" aria-label="Recent drives">
              <div className="section-label">Recent drives</div>
              <ul className="drive-recent-list">
                {recent.map((item) => {
                  const f = findDrivePlace(item.fromId);
                  const t = findDrivePlace(item.toId);
                  if (!f || !t) return null;
                  return (
                    <li key={`${item.fromId}~${item.toId}`}>
                      <button
                        type="button"
                        className="drive-recent-item"
                        onClick={() => handleRecentClick(item)}
                      >
                        <Clock size={14} aria-hidden="true" className="drive-recent-icon" />
                        <span className="drive-recent-label">
                          {f.shortName}
                          <ArrowRight size={13} aria-hidden="true" />
                          {t.shortName}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <section className="detail-section drive-quick-section" aria-label="Popular places">
            <div className="section-label">
              {targetField === 'from' ? 'Popular starting points' : 'Popular destinations'}
            </div>
            <div className="drive-chips">
              {popular.map((place) => {
                const isOther =
                  (targetField === 'from' && to?.id === place.id) ||
                  (targetField === 'to' && from?.id === place.id);
                const isCurrent =
                  (targetField === 'from' && from?.id === place.id) ||
                  (targetField === 'to' && to?.id === place.id);
                return (
                  <button
                    key={place.id}
                    type="button"
                    className={`drive-chip ${isCurrent ? 'selected' : ''}`}
                    disabled={isOther}
                    onClick={() => handleQuickPick(place)}
                  >
                    {place.kind === 'ski' && (
                      <MountainSnow size={13} aria-hidden="true" className="drive-chip-icon" />
                    )}
                    <span>{place.shortName}</span>
                  </button>
                );
              })}
            </div>
          </section>
        </>
      )}

      {/* Route loading / error states */}
      {bothSelected && routeLoading && !report && (
        <div className="drive-loading" role="status" aria-live="polite">
          <Navigation size={16} aria-hidden="true" />
          <span>Finding route and checking live conditions…</span>
        </div>
      )}

      {bothSelected && !routeLoading && !routeConfigured && (
        <div className="drive-notice" role="status">
          Point-to-point routing isn’t configured on this server yet. You can still browse statewide
          corridors on the <a href="/roads">all roads page</a>.
        </div>
      )}

      {bothSelected && !routeLoading && routeConfigured && routeNotFound && (
        <div className="drive-notice" role="status">
          No driving route was found between these two places. Try a nearby Vermont town.
        </div>
      )}

      {bothSelected && !routeLoading && routeError && !report && (
        <div className="drive-error-box" role="alert">
          <p>{routeError}</p>
          <button
            type="button"
            className="drive-retry-btn"
            onClick={() => void queryClient.invalidateQueries({ queryKey: ['driveRoute'] })}
          >
            <RefreshCw size={14} aria-hidden="true" />
            <span>Try again</span>
          </button>
        </div>
      )}

      {/* Live Drive Report */}
      {bothSelected && report && (
        <div className="drive-report">
          <div className="drive-summary-card">
            <dl className="drive-trip-summary" aria-label="Trip summary">
              <div className="drive-trip-stat">
                <dt>Drive time</dt>
                <dd>{formatDuration(report.route.durationSec)}</dd>
              </div>
              <div className="drive-trip-stat">
                <dt>Distance</dt>
                <dd>{formatDistance(report.route.distanceMi)}</dd>
              </div>
              <div
                className={`drive-trip-stat ${report.route.trafficDelaySec >= 120 ? 'has-delay' : ''}`}
              >
                <dt>Traffic delay</dt>
                <dd>
                  {report.route.trafficDelaySec > 0 && report.route.trafficDelaySec < 60
                    ? '<1 min'
                    : `${report.route.trafficDelaySec >= 60 ? '+' : ''}${Math.max(0, Math.round(report.route.trafficDelaySec / 60))} min`}
                </dd>
              </div>
            </dl>
            <DetailStatus tone={TONE[report.status.tone]}>
              <span className="drive-status-title">
                {/traffic delay reported along this route/.test(report.status.headline)
                  ? 'Traffic delays reported'
                  : report.status.headline}
              </span>
              {conditionCounts.length > 0 && (
                <span className="drive-status-counts">{conditionCounts.join(' · ')}</span>
              )}
              {reportCount > 0 && (
                <span className="drive-status-counts">
                  {reportCount} route report{reportCount === 1 ? '' : 's'} below
                </span>
              )}
            </DetailStatus>
            {report.unavailable.length > 0 && (
              <p className="detail-note drive-availability">
                Not loaded right now: {report.unavailable.join(' and ')}. Conditions may be
                incomplete.
              </p>
            )}
          </div>

          <CameraStrip
            key={`${from?.id ?? ''}~${to?.id ?? ''}`}
            label="Cameras along the way"
            items={report.cameras}
            browseItems={report.allCameras}
            onOpen={
              onOpen &&
              ((camera, views) =>
                onOpen({ type: 'camera', data: camera, ...(views.length ? { views } : {}) }))
            }
          />

          {reportCount > 0 && (
            <section className="detail-section" aria-label="Weather alerts and road reports">
              <h3 className="section-label">Weather alerts &amp; road reports</h3>
              <ul className="corridor-signs">
                {sortAlerts(report.alerts).map((a, i) => (
                  <li key={a.properties.id ?? `alert-${i}`}>
                    <button
                      type="button"
                      className="location-nearby-item drive-alert-item"
                      style={{
                        borderInlineStart: `3px solid ${severityColor(a.properties.severity)}`,
                      }}
                      onClick={() => onOpen?.({ type: 'alert', data: a })}
                      disabled={!onOpen}
                    >
                      <AlertTriangle
                        size={16}
                        aria-hidden="true"
                        className="location-nearby-icon"
                      />
                      <span className="location-nearby-text">
                        <span className="location-nearby-title">{a.properties.event}</span>
                        <span className="location-nearby-detail">
                          {[
                            a.properties.severity,
                            formatDateTime(a.properties.expires) &&
                              `Until ${formatDateTime(a.properties.expires)}`,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                        {a.properties.areaDesc && (
                          <span className="location-nearby-detail">{a.properties.areaDesc}</span>
                        )}
                      </span>
                      <ChevronRight size={16} aria-hidden="true" className="drive-report-chevron" />
                    </button>
                  </li>
                ))}
                {report.seasonalWarnings.map(({ road, status }) => (
                  <li key={road.id}>
                    <button
                      type="button"
                      className="location-nearby-item"
                      style={layerColorVars('seasonalRoads')}
                      onClick={() => onOpen?.({ type: 'seasonalRoad', data: road, status })}
                      disabled={!onOpen}
                    >
                      <AlertTriangle
                        size={16}
                        aria-hidden="true"
                        className="location-nearby-icon"
                      />
                      <span className="location-nearby-text">
                        <span className="location-nearby-title">{road.name}</span>
                        <span className="location-nearby-detail">
                          Seasonal road · {status.label}
                        </span>
                      </span>
                      <ChevronRight size={16} aria-hidden="true" className="drive-report-chevron" />
                    </button>
                  </li>
                ))}
                {report.incidents.map((i) => (
                  <li key={i.id}>
                    <button
                      type="button"
                      className="location-nearby-item"
                      style={layerColorVars(i.type)}
                      onClick={() => onOpen?.({ type: 'incident', data: i })}
                      disabled={!onOpen}
                    >
                      <AlertTriangle
                        size={16}
                        aria-hidden="true"
                        className="location-nearby-icon"
                      />
                      <span className="location-nearby-text">
                        <span className="location-nearby-title">{i.title}</span>
                        <span className="location-nearby-detail">
                          {LAYER_STYLES[i.type].label} · {i.roadName}
                        </span>
                      </span>
                      <ChevronRight size={16} aria-hidden="true" className="drive-report-chevron" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {to && <DestinationWeather destination={to} />}

          {(report.stations.length > 0 || report.plows.length > 0) && (
            <section className="detail-section drive-road-conditions" aria-label="Road conditions">
              <h3 className="section-label">Road conditions</h3>
              <DetailRows
                rows={[
                  [
                    'Coldest pavement',
                    coldest && coldest.pavementTempC !== null ? (
                      <>
                        <Temp value={coldest.pavementTempC} unit="C" /> at {coldest.name}
                        {coldestAge?.isStale ? ' (old reading)' : ''}
                      </>
                    ) : null,
                  ],
                  [
                    'Lowest grip',
                    lowestGrip && lowestGrip.friction !== null
                      ? `${lowestGrip.friction.toFixed(2)} (${describeFriction(lowestGrip.friction)}) at ${lowestGrip.name}`
                      : null,
                  ],
                  [
                    'Road weather sensors',
                    report.stations.length > 0
                      ? `${report.stations.length} along this drive`
                      : null,
                  ],
                  [
                    'Plow trucks',
                    report.plows.length > 0 ? `${report.plows.length} reported near route` : null,
                  ],
                ]}
              />
              {hazardStations.length > 0 && (
                <details className="drive-sensor-details">
                  <summary>
                    {hazardStations.length} hazardous surface report
                    {hazardStations.length === 1 ? '' : 's'}
                  </summary>
                  <ul className="corridor-signs">
                    {hazardStations.map((station) => (
                      <li key={station.id}>
                        <button
                          type="button"
                          className="location-nearby-item"
                          style={layerColorVars('roadWeather')}
                          onClick={() => onOpen?.({ type: 'roadWeather', data: station })}
                          disabled={!onOpen}
                        >
                          <AlertTriangle
                            size={16}
                            aria-hidden="true"
                            className="location-nearby-icon"
                          />
                          <span className="location-nearby-text">
                            <span className="location-nearby-title">{station.name}</span>
                            <span className="location-nearby-detail">
                              {describeRoadRisk(station)}
                              {getObservationAge(station.observedAt).isStale
                                ? ' (old reading)'
                                : ''}
                            </span>
                          </span>
                          <ChevronRight
                            size={16}
                            aria-hidden="true"
                            className="drive-report-chevron"
                          />
                        </button>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>
          )}

          {report.signs.length > 0 && (
            <section className="detail-section" aria-label="Highway messages">
              <h3 className="section-label">Highway messages</h3>
              <ul className="corridor-signs">
                {groupSigns(report.signs).map(({ text, signs }) => (
                  <li key={text}>
                    <button
                      type="button"
                      className="location-nearby-item"
                      style={layerColorVars('highwaySigns')}
                      onClick={() => onOpen?.({ type: 'highwaySign', data: signs[0]! })}
                      disabled={!onOpen}
                    >
                      <MessageSquareWarning
                        size={16}
                        aria-hidden="true"
                        className="location-nearby-icon"
                      />
                      <span className="location-nearby-text">
                        <span className="location-nearby-title corridor-sign-text">{text}</span>
                        <span className="location-nearby-detail">
                          {signs.length > 1 ? `${signs.length} signs: ` : ''}
                          {signs.map((s) => s.name).join(', ')}
                        </span>
                        {SIGN_CLOSED.test(text) && (
                          <span className="location-nearby-detail">
                            Informational closure notice · location not verified by sign
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <WinterOutlook
            lat={report.forecastPoint.lat}
            lng={report.forecastPoint.lng}
            className="location-winter-outlook corridor-outlook"
            contextLabel="Route midpoint"
          />

          <p className="detail-note">
            Conditions are based on reports near your route. Unreported hazards may exist,
            especially on bridges, in shade and at elevation.
          </p>
        </div>
      )}

      <p className="detail-note corridor-page-link">
        <a href="/roads">All Vermont road conditions</a>
      </p>
      <DetailSource
        sources={[SOURCES.vtrans, SOURCES.newEngland511, SOURCES.nws, SOURCES.tomtom]}
      />
    </div>
  );
}
