/**
 * RoadWeatherDetail - a VTrans road weather station (VTL-61)
 */
import type { ReactNode } from 'react';
import { MapPin } from 'lucide-react';
import type { RoadWeatherStation } from '../../services/roadWeatherApi';
import { getObservationAge } from '../../utils/observationAge';
import { describeFriction, describeRoadRisk, getRoadRisk } from '../../utils/roadWeather';
import { SOURCES } from '../../utils/sourceLinks';
import { LIVEVIEW_STATE } from '../../utils/constants';
import Temp from '../Temp';
import LayerBadge from './LayerBadge';
import { DetailSource } from './DetailParts';
import NearbyCameras from './NearbyCameras';
import type { DetailPanelContent } from '../../types/detailPanel';
import './DetailViews.css';

interface RoadWeatherDetailProps {
  station: RoadWeatherStation;
  /** Open another item in the panel (a nearby camera) */
  onNavigate?: ((content: DetailPanelContent) => void) | undefined;
  isDark: boolean;
}

const fmtTemp = (c: number | null): ReactNode => (c === null ? '—' : <Temp value={c} unit="C" />);

export default function RoadWeatherDetail({ station, onNavigate, isDark }: RoadWeatherDetailProps) {
  const risk = getRoadRisk(station);
  const age = getObservationAge(station.observedAt);
  const where = [station.roadway, station.direction && `${station.direction}bound`]
    .filter(Boolean)
    .join(' · ');

  const rows: [string, ReactNode][] = [
    ['Air', fmtTemp(station.airTempC)],
    ['Dew point', fmtTemp(station.dewPointC)],
    ['Surface', station.surface ?? 'Not reported'],
    [
      'Friction',
      station.friction === null
        ? 'Not reported'
        : `${station.friction.toFixed(2)} (${describeFriction(station.friction)})`,
    ],
    ['Precipitation', station.precip ?? 'Not reported'],
  ];

  return (
    <div className={`detail-view road-weather-detail ${isDark ? 'dark' : ''}`}>
      <LayerBadge layer="roadWeather" label="Road weather station" />
      <div className="station-name">{station.name}</div>
      {(where || station.location) && (
        <div className="station-location">
          <MapPin size={14} />
          <span>{[where, station.location].filter(Boolean).join(' — ')}</span>
        </div>
      )}

      <div className={`road-weather-headline risk-${risk}`} role="status">
        <div className="road-weather-pavement">
          <span className="road-weather-pavement-value">{fmtTemp(station.pavementTempC)}</span>
          <span className="road-weather-pavement-label">pavement</span>
        </div>
        <div className="road-weather-risk">{describeRoadRisk(station)}</div>
      </div>

      <dl className="detail-rows">
        {rows.map(([label, value]) => (
          <div key={label} className="detail-row">
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      {age.ago && (
        <div className={`camera-caption${age.isStale ? ' stale' : ''}`}>
          {age.isStale ? '⚠️ Old reading: ' : 'Reading '}
          {age.ago} ({age.asOf})
        </div>
      )}

      {LIVEVIEW_STATE === 'NH' && !station.observedAt && (
        <p className="detail-note" role="status">
          Observation time could not be verified; this reading may be old.
        </p>
      )}

      <p className="detail-note">
        Pavement temperature is measured at this spot only; bridges and shaded curves can be colder.
      </p>

      <NearbyCameras
        lat={station.lat}
        lng={station.lng}
        onOpen={
          onNavigate &&
          ((camera, views) =>
            onNavigate({ type: 'camera', data: camera, ...(views.length ? { views } : {}) }))
        }
      />

      <DetailSource
        sources={[
          ...(LIVEVIEW_STATE === 'VT' ? [SOURCES.vtrans] : []),
          SOURCES.newEngland511,
          SOURCES.triState,
        ]}
      >
        road weather information system (RWIS)
      </DetailSource>
    </div>
  );
}
