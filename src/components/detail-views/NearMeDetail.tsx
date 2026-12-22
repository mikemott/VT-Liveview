/**
 * NearMeDetail - "Conditions near me": the weather where you are, the nearest
 * live camera, and the roads around you (road pages, pavement temperature,
 * crashes and closures, highway messages, plows), in one card.
 */
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ExternalLink, Route, ZapOff } from 'lucide-react';
import WinterOutlook from '../WinterOutlook';
import { useForecast } from '../../hooks/useForecast';
import { fetchCurrentWeather } from '../../services/graphqlClient';
import { fetchPlowTrucks } from '../../services/plowApi';
import { LAYER_STYLES, layerColorVars, type LayerStyleKey } from '../../config/layers';
import type { DetailPanelContent } from '../../types/detailPanel';
import { roundWeatherCoord } from '../../utils/lastWeather';
import { formatMiles } from '../../utils/locationContext';
import { findTownCenter, formatOutageCount } from '../../utils/powerOutages';
import { bothUnits } from '../../utils/temperature';
import { cToF, describeRoadRisk } from '../../utils/roadWeather';
import { signMessage } from '../../utils/highwaySigns';
import type { NearMeContext } from '../../utils/nearMe';
import { buildNearMe } from '../../utils/nearMe';
import { nwsPointForecastUrl, SOURCES } from '../../utils/sourceLinks';
import { DetailHeader, DetailSource } from './DetailParts';
import NearbyCameras from './NearbyCameras';
import './DetailViews.css';

interface NearMeDetailProps {
  coordinates: { lat: number; lng: number };
  /** Built from the map's layer data; plows are added here */
  context?: NearMeContext | undefined;
  onOpen?: ((content: DetailPanelContent) => void) | undefined;
  isDark: boolean;
}

interface Row {
  key: string;
  layer: LayerStyleKey | 'road';
  title: string;
  detail: string;
  distanceMi: number;
  content: DetailPanelContent;
}

const TONE_WORD = { ok: 'Clear', warn: 'Caution', bad: 'Problem' } as const;

export default function NearMeDetail({ coordinates, context, onOpen, isDark }: NearMeDetailProps) {
  const { lat, lng } = coordinates;
  const qLat = roundWeatherCoord(lat);
  const qLng = roundWeatherCoord(lng);
  const { data: now } = useQuery({
    queryKey: ['currentWeather', qLat, qLng],
    queryFn: () => fetchCurrentWeather(qLat, qLng),
    staleTime: 5 * 60 * 1000,
  });
  const { data: forecast } = useForecast({ lat, lng, enabled: true });
  // Plows load here even when their layer is off
  const { data: plows } = useQuery({
    queryKey: ['plows', 'list'],
    queryFn: fetchPlowTrucks,
    staleTime: 60 * 1000,
    refetchInterval: 60 * 1000,
  });
  const near =
    context && plows
      ? {
          ...context,
          plows: buildNearMe(lat, lng, {
            alerts: [],
            roadWeather: [],
            cameras: [],
            signs: [],
            incidents: [],
            plows,
          }).plows,
        }
      : context;

  const rows: Row[] = [];
  for (const { item: r, distanceMi } of near?.roads ?? []) {
    rows.push({
      key: `road:${r.corridor.id}`,
      layer: 'road',
      title: `${r.corridor.route} ${r.corridor.name}`,
      detail: `${TONE_WORD[r.status.tone]} · ${r.status.headline}`,
      distanceMi,
      content: { type: 'corridor', id: r.corridor.id },
    });
  }
  if (near?.station) {
    const s = near.station.item;
    rows.push({
      key: `roadwx:${s.id}`,
      layer: 'roadWeather',
      title: `Pavement ${cToF(s.pavementTempC!)}°F${s.surface ? ` · ${s.surface}` : ''}`,
      detail: `${describeRoadRisk(s)} · ${s.name}`,
      distanceMi: near.station.distanceMi,
      content: { type: 'roadWeather', data: s },
    });
  }
  for (const { item: i, distanceMi } of near?.incidents ?? []) {
    rows.push({
      key: `incident:${i.id}`,
      layer: i.type,
      title: i.title,
      detail: i.roadName || LAYER_STYLES[i.type].label,
      distanceMi,
      content: { type: 'incident', data: i },
    });
  }
  for (const { item: s, distanceMi } of near?.signs ?? []) {
    rows.push({
      key: `sign:${s.id}`,
      layer: 'highwaySigns',
      title: signMessage(s),
      detail: s.name,
      distanceMi,
      content: { type: 'highwaySign', data: s },
    });
  }
  const plowCount = near?.plows.length ?? 0;
  const nearestPlow = near?.plows[0];
  if (nearestPlow) {
    rows.push({
      key: 'plows',
      layer: 'plowTrucks',
      title: `${plowCount} plow${plowCount === 1 ? '' : 's'} working nearby`,
      detail: `Nearest: truck ${nearestPlow.item.name}`,
      distanceMi: nearestPlow.distanceMi,
      content: { type: 'plow', data: nearestPlow.item },
    });
  }

  const temp =
    now && now.temperature !== null ? bothUnits(now.temperature, now.temperatureUnit).f : null;
  const periods = forecast?.forecast?.slice(0, 2) ?? [];
  const town = near?.town;

  return (
    <div className={`detail-view near-me-detail ${isDark ? 'dark' : ''}`}>
      <DetailHeader
        name={town ? `Near ${town.name}` : 'Near you'}
        location={town ? `${town.county} County` : null}
      />

      {near && near.alerts.length > 0 && (
        <ul className="location-alerts">
          {near.alerts.map((alert, i) => (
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

      <div className="detail-section near-me-now">
        <div className="section-label">Weather</div>
        {temp !== null && now ? (
          <p className="near-me-weather">
            <span className="near-me-temp">{temp}°F</span> {now.description}
            {now.windSpeed && !/^0\b/.test(now.windSpeed)
              ? ` · wind ${[now.windDirection, now.windSpeed].filter(Boolean).join(' ')}`
              : ''}
          </p>
        ) : (
          <p className="detail-note">Loading the latest observation…</p>
        )}
        <WinterOutlook lat={lat} lng={lng} className="location-winter-outlook" />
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

      <NearbyCameras
        lat={lat}
        lng={lng}
        label="Nearest cameras"
        onOpen={
          onOpen &&
          ((camera, views) =>
            onOpen({ type: 'camera', data: camera, ...(views.length ? { views } : {}) }))
        }
      />

      <div className="detail-section">
        <div className="section-label">Your roads</div>
        {rows.length > 0 ? (
          <ul className="location-nearby">
            {rows.map((row) => {
              const Icon = row.layer === 'road' ? Route : LAYER_STYLES[row.layer].icon;
              const vars = row.layer === 'road' ? undefined : layerColorVars(row.layer);
              return (
                <li key={row.key}>
                  <button
                    type="button"
                    className="location-nearby-item"
                    style={vars}
                    onClick={() => onOpen?.(row.content)}
                  >
                    <Icon size={16} aria-hidden="true" className="location-nearby-icon" />
                    <span className="location-nearby-text">
                      <span className="location-nearby-title">{row.title}</span>
                      <span className="location-nearby-detail">{row.detail}</span>
                    </span>
                    <span className="location-nearby-distance">{formatMiles(row.distanceMi)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="detail-note">
            {context ? 'Nothing reported on the roads around you.' : 'Loading road reports…'}
          </p>
        )}
      </div>

      {near?.power && (
        <div className="detail-section">
          <div className="section-label">Power</div>
          {near.power.townOutage && near.power.snapshot ? (
            <button
              type="button"
              className="location-nearby-item"
              style={layerColorVars('powerOutages')}
              onClick={() => {
                const t = near.power!.townOutage!;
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
                    snapshot: near.power!.snapshot!,
                  },
                });
              }}
            >
              <ZapOff size={16} aria-hidden="true" className="location-nearby-icon" />
              <span className="location-nearby-text">
                <span className="location-nearby-title">
                  {formatOutageCount(near.power.townOutage.customersOut)} out in{' '}
                  {near.power.townOutage.name}
                </span>
                <span className="location-nearby-detail">{near.power.utility.name}</span>
              </span>
            </button>
          ) : (
            <p className="detail-note">
              <strong>{near.power.utility.name}</strong>
              {near.power.snapshot ? ' · No outages reported in your town' : ''} ·{' '}
              <a href={near.power.utility.outageUrl} target="_blank" rel="noopener noreferrer">
                Outage info <ExternalLink size={12} aria-hidden="true" />
              </a>
              {near.power.utility.phone ? ` (${near.power.utility.phone})` : ''}
            </p>
          )}
        </div>
      )}

      <DetailSource
        sources={[
          { name: 'National Weather Service', href: nwsPointForecastUrl(lat, lng) },
          SOURCES.vtrans,
          SOURCES.newEngland511,
          ...(near?.power ? [SOURCES.vtOutages] : []),
        ]}
      />
    </div>
  );
}
