import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, MonitorX, RefreshCw } from 'lucide-react';
import CurrentWeather from './CurrentWeather';
import { fetchMergedAlerts, type MergedAlertData } from '../services/graphqlClient';
import {
  fetchAllIncidentsWithStatus,
  type IncidentFetchResult,
  type TravelIncident,
} from '../services/travelApi';
import { isDarkMode } from '../utils/mapStyles';
import { resolveActiveSeason, seasonalLogoSrc } from '../config/seasons';
import { INTERVALS, LIVEVIEW_STATE } from '../utils/constants';
import './MapUnavailable.css';

const INCIDENT_LABELS: Record<TravelIncident['type'], string> = {
  ACCIDENT: 'Collisions',
  CLOSURE: 'Road closures',
  CONSTRUCTION: 'Construction',
  FLOODING: 'Flooding',
  HAZARD: 'Hazards',
};

const INCIDENT_ORDER: TravelIncident['type'][] = [
  'CLOSURE',
  'ACCIDENT',
  'FLOODING',
  'HAZARD',
  'CONSTRUCTION',
];

interface MapUnavailableProps {
  /** Why the map couldn't start; only shown in development. */
  reason?: string;
}

/**
 * Text-only view shown when the map can't render (no WebGL).
 * Keeps the parts of the app that don't need a map: weather, alerts, incidents.
 */
export default function MapUnavailable({ reason }: MapUnavailableProps) {
  const isDark = isDarkMode();
  const season = resolveActiveSeason();

  const alertsQuery = useQuery<MergedAlertData[]>({
    queryKey: ['fallback', 'alerts', LIVEVIEW_STATE],
    queryFn: () => fetchMergedAlerts(LIVEVIEW_STATE),
    refetchInterval: INTERVALS.INCIDENTS_REFRESH,
  });

  const incidentsQuery = useQuery<IncidentFetchResult>({
    queryKey: ['fallback', 'incidents'],
    queryFn: () => fetchAllIncidentsWithStatus(),
    refetchInterval: INTERVALS.INCIDENTS_REFRESH,
  });

  const alertCount = alertsQuery.data?.length ?? 0;
  const incidents = incidentsQuery.data?.incidents ?? [];
  const unavailableSources = incidentsQuery.data?.unavailableSources ?? [];
  const incidentCount = incidents.length;
  const alertsStatus = alertsQuery.isLoading
    ? 'Loading alerts…'
    : alertsQuery.isError
      ? "Couldn't load alerts right now."
      : alertCount === 0
        ? `No active weather alerts for ${LIVEVIEW_STATE === 'NH' ? 'New Hampshire' : 'Vermont'}.`
        : `${alertCount} active weather alert${alertCount === 1 ? '' : 's'}.`;
  const incidentsStatus = incidentsQuery.isLoading
    ? 'Loading incidents…'
    : incidentsQuery.isError
      ? "Couldn't load travel incidents right now."
      : incidentCount === 0
        ? unavailableSources.length > 0
          ? 'No incidents in the data that loaded.'
          : 'No travel incidents reported.'
        : `${incidentCount} travel incident${incidentCount === 1 ? '' : 's'}.`;

  const incidentsByType = INCIDENT_ORDER.map((type) => ({
    type,
    items: incidents.filter((i) => i.type === type),
  })).filter((group) => group.items.length > 0);

  return (
    <div data-season={season} className={`map-unavailable ${isDark ? 'dark' : ''}`}>
      <header className="map-unavailable-header">
        <img
          src={seasonalLogoSrc(season, isDark)}
          alt={`${LIVEVIEW_STATE} LiveView`}
          className="map-unavailable-logo"
        />
      </header>

      <main className="map-unavailable-main">
        <section className="map-unavailable-notice" role="status">
          <MonitorX size={28} aria-hidden="true" />
          <div>
            <h1>The map can't load in this browser</h1>
            <p>
              The interactive map needs WebGL, which is turned off or unavailable here. Turning on
              hardware acceleration in your browser settings, updating your browser, or trying
              another device usually fixes it. Current alerts and road incidents are listed below.
            </p>
            {import.meta.env.DEV && reason && <p className="map-unavailable-reason">{reason}</p>}
            <button
              type="button"
              className="map-unavailable-retry"
              onClick={() => window.location.reload()}
            >
              <RefreshCw size={16} aria-hidden="true" />
              Try again
            </button>
          </div>
        </section>

        <section aria-labelledby="fallback-weather">
          <h2 id="fallback-weather">
            Weather · {LIVEVIEW_STATE === 'NH' ? 'Concord' : 'Montpelier'}
          </h2>
          <div className="map-unavailable-weather">
            <CurrentWeather isDark={isDark} />
          </div>
        </section>

        <section aria-labelledby="fallback-alerts">
          <h2 id="fallback-alerts">Weather alerts</h2>
          {/* Short polite summary; the list itself stays outside the live region */}
          <p
            className={alertCount > 0 ? 'sr-only' : 'map-unavailable-muted'}
            role="status"
            aria-live="polite"
          >
            {alertsStatus}
          </p>
          <ul className="map-unavailable-list">
            {alertsQuery.data?.map((alert) => (
              <li
                key={alert.id}
                className={`map-unavailable-alert severity-${alert.severity?.toLowerCase()}`}
              >
                <AlertTriangle size={16} aria-hidden="true" />
                <div>
                  <strong>{alert.event}</strong>
                  <span>{alert.headline || alert.areaDesc}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="fallback-incidents">
          <h2 id="fallback-incidents">Roads &amp; travel</h2>
          <p
            className={incidentCount > 0 ? 'sr-only' : 'map-unavailable-muted'}
            role="status"
            aria-live="polite"
          >
            {incidentsStatus}
          </p>
          {/* On a failed refetch TanStack keeps the old data; don't show its stale partial note */}
          {!incidentsQuery.isError && unavailableSources.length > 0 && (
            <p className="map-unavailable-partial">
              {unavailableSources.join(' and ')} unavailable right now. Showing what loaded.
            </p>
          )}
          {incidentsByType.map((group) => (
            <div key={group.type} className="map-unavailable-group">
              <h3>
                {INCIDENT_LABELS[group.type]} ({group.items.length})
              </h3>
              <ul className="map-unavailable-list">
                {group.items.map((incident) => (
                  <li key={incident.id} className="map-unavailable-incident">
                    <div>
                      <strong>{incident.roadName || incident.title}</strong>
                      <span>{incident.description || incident.title}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
