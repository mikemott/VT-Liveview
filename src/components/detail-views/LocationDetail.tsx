/**
 * LocationDetail - "What's here?" for a point on the map (VTL-65)
 *
 * Answers "what's it like there?": the town it's in, alerts covering it, the
 * weather now, snow (coming, on the ground, measured nearby), the forecast,
 * the nearest road temperature and camera, closures and accidents close by,
 * and sunrise/sunset.
 */
import { AlertTriangle, ExternalLink, Route, Sunrise, Sunset, ZapOff } from 'lucide-react';
import { endpointFromPlace, findDrivePlace } from '../../data/drivePlaces';
import { useForecast } from '../../hooks/useForecast';
import { useAirQuality } from '../../hooks/useAirQuality';
import { aqiCategory, aqiShortName, pollutantLabel, upcomingAirDays } from '../../utils/aqi';
import { calculateSunTimes } from '../../utils/astronomy';
import { nearestTown } from '../../utils/geo';
import { formatMiles } from '../../utils/locationContext';
import { findTownCenter, formatEtor, formatOutageCount } from '../../utils/powerOutages';
import { cToF } from '../../utils/roadWeather';
import { LAYER_STYLES, layerColorVars, type LayerStyleKey } from '../../config/layers';
import type { DetailPanelContent, LocationContext, NearbyItem } from '../../types/detailPanel';
import { nwsPointForecastUrl, SOURCES } from '../../utils/sourceLinks';
import { DetailHeader, DetailSource } from './DetailParts';
import NearbyCameras from './NearbyCameras';
import CurrentHere from './CurrentHere';
import SnowHere from './SnowHere';
import AqiBadge, { AqiForecastList } from './AqiBadge';
import './DetailViews.css';

interface LocationDetailProps {
  coordinates: { lat: number; lng: number };
  context?: LocationContext | undefined;
  /** Open an alert or nearby item in the panel */
  onOpen?: ((content: DetailPanelContent) => void) | undefined;
  isDark: boolean;
}

/** "Today", "Tomorrow" or a weekday, for a YYYY-MM-DD in Vermont's calendar */
// Vermont time, whatever the viewer's time zone: it's sunrise at this place
const formatTime = (date: Date): string =>
  date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/New_York',
  });

function describeNearby(item: NearbyItem): {
  layer: LayerStyleKey;
  title: string;
  detail: string;
  content: DetailPanelContent;
} {
  switch (item.kind) {
    case 'roadWeather': {
      const s = item.data;
      const temp =
        s.pavementTempC !== null
          ? `Pavement ${cToF(s.pavementTempC)}°F`
          : s.airTempC !== null
            ? `Air ${cToF(s.airTempC)}°F`
            : 'No reading';
      return {
        layer: 'roadWeather',
        title: temp + (s.surface ? ` · ${s.surface}` : ''),
        detail: s.name,
        content: { type: 'roadWeather', data: s },
      };
    }
    case 'camera':
      return {
        layer: 'trafficCameras',
        title: 'Traffic camera',
        detail: item.data.name,
        content: { type: 'camera', data: item.data },
      };
    case 'incident':
      return {
        layer: item.data.type,
        title: item.data.title,
        detail: item.data.roadName || LAYER_STYLES[item.data.type].label,
        content: { type: 'incident', data: item.data },
      };
  }
}

export default function LocationDetail({
  coordinates,
  context,
  onOpen,
  isDark,
}: LocationDetailProps) {
  const { lat, lng } = coordinates;
  const town = nearestTown(lat, lng);
  const { data, isLoading, error } = useForecast({ lat, lng, enabled: true });
  const { data: air } = useAirQuality(lat, lng);
  const airDays = upcomingAirDays(air?.forecast ?? []);
  const periods = data?.forecast?.slice(0, 4) ?? [];
  const sun = calculateSunTimes(lat, lng);
  // Cameras get their own strip of pictures below
  const nearby = context?.nearby.filter((item) => item.kind !== 'camera') ?? [];
  const coords = `${Math.abs(lat).toFixed(4)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(4)}°${lng >= 0 ? 'E' : 'W'}`;

  return (
    <div className={`detail-view location-detail ${isDark ? 'dark' : ''}`}>
      <DetailHeader
        name={town ? `Near ${town.name}` : 'This spot'}
        location={town ? `${town.county} County · ${coords}` : coords}
      />

      {context && context.alerts.length > 0 && (
        <ul className="location-alerts">
          {context.alerts.map((alert, i) => (
            <li key={alert.properties.id ?? i}>
              <button
                type="button"
                className="location-alert"
                onClick={() => onOpen?.({ type: 'alert', data: alert })}
              >
                <AlertTriangle size={16} aria-hidden="true" />
                <span>{alert.properties.event}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="detail-section">
        <div className="section-label">Weather now</div>
        <CurrentHere lat={lat} lng={lng} />
      </div>

      <SnowHere lat={lat} lng={lng} />

      <div className="detail-section">
        <div className="section-label">Forecast</div>
        {isLoading && <p className="detail-note">Loading forecast…</p>}
        {error && !isLoading && (
          <p className="detail-note">Couldn't load the forecast for this spot right now.</p>
        )}
        {periods.length > 0 && (
          <ul className="location-forecast">
            {periods.map((p) => (
              <li key={p.startTime}>
                <span className="location-forecast-name">{p.name}</span>
                <span className="location-forecast-temp">
                  {p.temperature}°{p.temperatureUnit}
                </span>
                <span className="location-forecast-text">
                  {p.shortForecast}
                  {p.precipChance ? ` · ${p.precipChance}%` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {air && (air.current || airDays.length > 0) && (
        <div className="detail-section">
          <div className="section-label">Air quality</div>
          {air.current && (
            <div className="location-aqi-now">
              <AqiBadge category={air.current.category} aqi={air.current.aqi} />
              <span className="location-aqi-text">
                <span className="location-aqi-name">{aqiShortName(air.current.category)}</span>
                <span className="location-aqi-detail">
                  {pollutantLabel(air.current.pollutant)} · {air.current.name} monitor,{' '}
                  {Math.round(air.current.distanceMi)} mi away
                </span>
              </span>
            </div>
          )}
          {air.current && air.current.category >= 3 && (
            <p className="detail-note">{aqiCategory(air.current.category).advice}</p>
          )}
          <AqiForecastList days={airDays} />
        </div>
      )}

      {nearby.length > 0 && (
        <div className="detail-section">
          <div className="section-label">Nearby</div>
          <ul className="location-nearby">
            {nearby.map((item) => {
              const { layer, title, detail, content } = describeNearby(item);
              const Icon = LAYER_STYLES[layer].icon;
              return (
                <li key={`${item.kind}:${item.data.id}`}>
                  <button
                    type="button"
                    className="location-nearby-item"
                    style={layerColorVars(layer)}
                    onClick={() => onOpen?.(content)}
                  >
                    <Icon size={16} aria-hidden="true" className="location-nearby-icon" />
                    <span className="location-nearby-text">
                      <span className="location-nearby-title">{title}</span>
                      <span className="location-nearby-detail">{detail}</span>
                    </span>
                    <span className="location-nearby-distance">{formatMiles(item.distanceMi)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <NearbyCameras
        lat={lat}
        lng={lng}
        onOpen={
          onOpen &&
          ((camera, views) =>
            onOpen({ type: 'camera', data: camera, ...(views.length ? { views } : {}) }))
        }
      />

      <div className="location-sun">
        <Sunrise size={14} aria-hidden="true" /> {formatTime(sun.sunrise)}
        <Sunset size={14} aria-hidden="true" /> {formatTime(sun.sunset)}
      </div>

      {context?.power && (
        <div className="detail-section">
          <div className="section-label">Electric utility</div>
          {context.power.activeGmpIncident && context.power.snapshot ? (
            <button
              type="button"
              className="location-nearby-item"
              style={layerColorVars('powerOutages')}
              onClick={() => {
                const inc = context.power!.activeGmpIncident!;
                onOpen?.({
                  type: 'outageIncident',
                  data: {
                    id: inc.id,
                    name: `${inc.town} power outage`,
                    lat: inc.lat,
                    lng: inc.lng,
                    incident: inc,
                    snapshot: context.power!.snapshot!,
                  },
                });
              }}
            >
              <ZapOff size={16} aria-hidden="true" className="location-nearby-icon" />
              <span className="location-nearby-text">
                <span className="location-nearby-title">
                  Active outage here ·{' '}
                  {formatOutageCount(context.power.activeGmpIncident.customersAffected)}
                </span>
                <span className="location-nearby-detail">
                  {context.power.utility.name}
                  {context.power.activeGmpIncident.etor
                    ? ` · Est. restore ${formatEtor(context.power.activeGmpIncident.etor)}`
                    : ''}
                </span>
              </span>
            </button>
          ) : context.power.townOutage && context.power.snapshot ? (
            <button
              type="button"
              className="location-nearby-item"
              style={layerColorVars('powerOutages')}
              onClick={() => {
                const t = context.power!.townOutage!;
                const center = findTownCenter(t.name);
                onOpen?.({
                  type: 'outageTown',
                  data: {
                    id: t.code,
                    name: center?.name ?? t.name,
                    county: center?.county ?? null,
                    lat: center?.lat ?? lat,
                    lng: center?.lng ?? lng,
                    town: t,
                    snapshot: context.power!.snapshot!,
                  },
                });
              }}
            >
              <ZapOff size={16} aria-hidden="true" className="location-nearby-icon" />
              <span className="location-nearby-text">
                <span className="location-nearby-title">
                  {formatOutageCount(context.power.townOutage.customersOut)} out in{' '}
                  {context.power.townOutage.name}
                </span>
                <span className="location-nearby-detail">{context.power.utility.name}</span>
              </span>
            </button>
          ) : (
            <p className="detail-note">
              <strong>{context.power.utility.name}</strong>
              {context.power.snapshot
                ? context.power.utilitySummary && context.power.utilitySummary.customersOut > 0
                  ? ` · ${formatOutageCount(context.power.utilitySummary.customersOut)} out across territory (none reported here)`
                  : ' · No outages reported here'
                : ''}
            </p>
          )}
          <p className="detail-note">
            <a href={context.power.utility.outageUrl} target="_blank" rel="noopener noreferrer">
              Outage info <ExternalLink size={12} aria-hidden="true" />
            </a>
            {context.power.utility.phone ? ` · Report: ${context.power.utility.phone}` : ''}
          </p>
        </div>
      )}

      {onOpen && (
        <div className="detail-section">
          <button
            type="button"
            className="location-nearby-item"
            style={layerColorVars('roadWeather')}
            onClick={() => {
              const townSlug = town
                ? town.name
                    .toLowerCase()
                    .replace(/['’]/g, '')
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-|-$/g, '')
                : '';
              const matched = townSlug ? findDrivePlace(`town:${townSlug}`) : undefined;
              const to = matched
                ? endpointFromPlace(matched)
                : {
                    id: `pt:${lat.toFixed(4)},${lng.toFixed(4)}`,
                    name: town ? town.name : 'Selected spot',
                    lat,
                    lng,
                  };
              onOpen({ type: 'drive', to });
            }}
          >
            <Route size={16} aria-hidden="true" className="location-nearby-icon" />
            <span className="location-nearby-text">
              <span className="location-nearby-title">
                Check drive to {town ? town.name : 'this spot'}
              </span>
              <span className="location-nearby-detail">
                Live route time, road temps, incidents and cameras
              </span>
            </span>
          </button>
        </div>
      )}

      <DetailSource
        sources={[
          { name: 'National Weather Service', href: nwsPointForecastUrl(lat, lng) },
          ...(air?.current || airDays.length ? [SOURCES.airNow] : []),
          ...(context?.power ? [SOURCES.vtOutages, SOURCES.vcgi] : []),
        ]}
      />
    </div>
  );
}
