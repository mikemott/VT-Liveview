/**
 * CameraDetail - latest snapshot from a VTrans traffic camera (VTL-56), with
 * where it is in words and the road weather at the same site (VTL-94)
 */
import type { ReactNode } from 'react';
import { MapPin, RefreshCw, VideoOff } from 'lucide-react';
import type { TrafficCamera } from '../../services/cameraApi';
import { locationRows } from '../../utils/cameraLocation';
import type { RoadWeatherStation } from '../../services/roadWeatherApi';
import { useCameraImage } from '../../hooks/useCameraImage';
import { useCameraLocation, useSiteRoadWeather } from '../../hooks/useCameraSite';
import { getObservationAge } from '../../utils/observationAge';
import { describeRoadRisk } from '../../utils/roadWeather';
import { SOURCES } from '../../utils/sourceLinks';
import type { CameraView } from '../../utils/cameraSites';
import Temp from '../Temp';
import LayerBadge from './LayerBadge';
import { DetailSource } from './DetailParts';
import './DetailViews.css';

/** How often to reload the picture while the panel is open. */
const REFRESH_MS = 60_000;

interface CameraDetailProps {
  camera: TrafficCamera;
  /** Every view at this camera's site, when it has more than one (VTL-99) */
  views?: CameraView[] | undefined;
  /** Switch the panel to another view at the site */
  onSelectView?: ((camera: TrafficCamera) => void) | undefined;
  isDark: boolean;
}

/** Buttons to switch between the views at a site (VTL-99) */
function ViewSwitcher({
  views,
  currentId,
  onSelect,
}: {
  views: CameraView[];
  currentId: string;
  onSelect: (camera: TrafficCamera) => void;
}) {
  return (
    <div className="camera-views" role="group" aria-label="Camera views">
      {views.map(({ camera, label }) => {
        const current = camera.id === currentId;
        return (
          <button
            key={camera.id}
            type="button"
            className={`camera-view-button${camera.online ? '' : ' offline'}`}
            aria-pressed={current}
            title={camera.online ? camera.name : `${camera.name} (offline)`}
            onClick={() => {
              if (!current) onSelect(camera);
            }}
          >
            {label}
            {!camera.online && <span className="sr-only"> (offline)</span>}
          </button>
        );
      })}
    </div>
  );
}

const fmtTemp = (c: number | null): ReactNode => (c === null ? null : <Temp value={c} unit="C" />);

function SiteRoadWeather({ station }: { station: RoadWeatherStation }) {
  const age = getObservationAge(station.observedAt);
  const rows: [string, ReactNode][] = [
    ['Conditions', describeRoadRisk(station)],
    ['Surface', station.surface],
    ['Pavement', fmtTemp(station.pavementTempC)],
    ['Air', fmtTemp(station.airTempC)],
  ];
  return (
    <section className="camera-site-weather" aria-label="Road weather at this camera">
      <h3 className="camera-section-title">Road weather here</h3>
      <dl className="detail-rows">
        {rows
          .filter(([, value]) => value !== null && value !== undefined)
          .map(([label, value]) => (
            <div key={label} className="detail-row">
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      {age.ago && (
        <div className={`camera-caption${age.isStale ? ' stale' : ''}`}>
          {age.isStale ? '⚠️ Old reading: ' : 'Reading '}
          {age.ago} · {station.name}
        </div>
      )}
    </section>
  );
}

export default function CameraDetail({ camera, views, onSelectView, isDark }: CameraDetailProps) {
  const state = useCameraImage(camera.id, REFRESH_MS);
  const { data: location } = useCameraLocation(camera.id);
  const siteStation = useSiteRoadWeather(camera);

  const age =
    state.status === 'ready' && state.image.takenAt
      ? getObservationAge(state.image.takenAt.toISOString())
      : null;
  const where = [camera.roadway, camera.direction && `${camera.direction}bound`]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className={`detail-view camera-detail ${isDark ? 'dark' : ''}`}>
      <LayerBadge layer="trafficCameras" label="Traffic camera" />
      <div className="station-name">{camera.name}</div>
      {where && (
        <div className="station-location">
          <MapPin size={14} />
          <span>{where}</span>
        </div>
      )}

      {views && views.length > 1 && onSelectView && (
        <ViewSwitcher views={views} currentId={camera.id} onSelect={onSelectView} />
      )}

      <div className="camera-image-frame">
        {state.status === 'ready' && (
          <img src={state.image.url} alt={`Latest view from ${camera.name}`} />
        )}
        {state.status === 'loading' && (
          <div className="camera-image-placeholder">Loading image…</div>
        )}
        {(state.status === 'none' || state.status === 'error') && (
          <div className="camera-image-placeholder">
            <VideoOff size={28} aria-hidden="true" />
            <span>
              {state.status === 'none'
                ? 'This camera has no current image.'
                : "Couldn't load the camera image right now."}
            </span>
          </div>
        )}
      </div>

      <div className={`camera-caption${age?.isStale ? ' stale' : ''}`} role="status">
        {age ? (
          <>
            {age.isStale ? '⚠️ Old image: ' : 'Image '}
            {age.ago} ({age.asOf})
          </>
        ) : state.status === 'ready' ? (
          'Latest image'
        ) : null}
        {state.status === 'ready' && (
          <span className="camera-refresh-note">
            <RefreshCw size={12} aria-hidden="true" /> updates every minute while open
          </span>
        )}
      </div>

      <section className="camera-location" aria-label="Camera location">
        <h3 className="camera-section-title">Location</h3>
        <dl className="detail-rows">
          {locationRows(camera, location).map(([label, value]) => (
            <div key={label} className="detail-row">
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <a
          className="camera-map-link"
          href={`https://www.google.com/maps/search/?api=1&query=${camera.lat},${camera.lng}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open in Maps ↗
        </a>
      </section>

      {siteStation && <SiteRoadWeather station={siteStation} />}

      <DetailSource sources={[SOURCES.vtrans, SOURCES.newEngland511]}>
        cameras, location{siteStation ? ' and road weather' : ''} from VTrans
      </DetailSource>
    </div>
  );
}
