/**
 * CameraDetail - latest snapshot from a VTrans traffic camera (VTL-56), with
 * where it is in words and the road weather at the same site (VTL-94)
 */
import { useEffect, useState, type ReactNode } from 'react';
import { LayoutGrid, MapPin, Pause, Play, RefreshCw, VideoOff } from 'lucide-react';
import { LIVEVIEW_STATE } from '../../utils/constants';
import {
  cameraHistoryFrameUrl,
  type CameraHistoryFrame,
  type TrafficCamera,
} from '../../services/cameraApi';
import { locationRows } from '../../utils/cameraLocation';
import type { RoadWeatherStation } from '../../services/roadWeatherApi';
import { useCameraImage } from '../../hooks/useCameraImage';
import { useCameraHistory } from '../../hooks/useCameraHistory';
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
/** Playback cadence for the camera time-lapse loop. */
const TIMELAPSE_STEP_MS = 800;

function formatEasternShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/New_York',
  });
}

interface CameraDetailProps {
  camera: TrafficCamera;
  /** Every view at this camera's site, when it has more than one (VTL-99) */
  views?: CameraView[] | undefined;
  /** Switch the panel to another view at the site */
  onSelectView?: ((camera: TrafficCamera) => void) | undefined;
  /** Open the in-app camera gallery modal */
  onOpenGallery?: (() => void) | undefined;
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

export default function CameraDetail({
  camera,
  views,
  onSelectView,
  onOpenGallery,
  isDark,
}: CameraDetailProps) {
  const state = useCameraImage(camera.id, REFRESH_MS);
  const historyFrames = useCameraHistory(camera.id);
  const { data: location } = useCameraLocation(camera.id);
  const siteStation = useSiteRoadWeather(camera);

  // null = live image; 0..historyFrames.length - 1 = scrubbing historical frames
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);

  const hasTimelapse = historyFrames.length >= 2;
  const clampedIndex =
    scrubIndex !== null && hasTimelapse ? Math.min(scrubIndex, historyFrames.length - 1) : null;
  const activeFrame: CameraHistoryFrame | null =
    clampedIndex !== null ? (historyFrames[clampedIndex] ?? null) : null;
  const isViewingHistory = activeFrame !== null;

  // Preload historical frame URLs once time-lapse is available so scrubbing is instant
  useEffect(() => {
    if (!hasTimelapse || typeof Image === 'undefined') return;
    for (const frame of historyFrames) {
      const img = new Image();
      img.src = cameraHistoryFrameUrl(camera.id, frame.frameId);
    }
  }, [camera.id, hasTimelapse, historyFrames]);

  // Step through frames oldest → newest during playback
  useEffect(() => {
    if (!playing || !hasTimelapse) return;
    const id = window.setInterval(() => {
      setScrubIndex((prev) => {
        if (prev === null || prev >= historyFrames.length - 1) return 0;
        return prev + 1;
      });
    }, TIMELAPSE_STEP_MS);
    return () => window.clearInterval(id);
  }, [playing, hasTimelapse, historyFrames.length]);

  const togglePlay = (): void => {
    if (!hasTimelapse) return;
    setPlaying((wasPlaying) => {
      if (!wasPlaying && (scrubIndex === null || scrubIndex >= historyFrames.length - 1)) {
        setScrubIndex(0);
      }
      return !wasPlaying;
    });
  };

  const age = isViewingHistory
    ? getObservationAge(activeFrame.takenAt)
    : state.status === 'ready' && state.image.takenAt
      ? getObservationAge(state.image.takenAt.toISOString())
      : null;
  const frozen = !isViewingHistory && state.status === 'ready' && state.image.frozen;
  const where = [camera.roadway, camera.direction && `${camera.direction}bound`]
    .filter(Boolean)
    .join(' · ');

  const sliderValue = clampedIndex ?? Math.max(0, historyFrames.length - 1);
  const currentFrameTime = activeFrame ? formatEasternShort(activeFrame.takenAt) : 'Live';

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
        {isViewingHistory ? (
          <img
            src={cameraHistoryFrameUrl(camera.id, activeFrame.frameId)}
            alt={`Historical view from ${camera.name} at ${currentFrameTime}`}
          />
        ) : state.status === 'ready' ? (
          <img src={state.image.url} alt={`Latest view from ${camera.name}`} />
        ) : state.status === 'loading' ? (
          <div className="camera-image-placeholder">Loading image…</div>
        ) : (
          <div className="camera-image-placeholder">
            <VideoOff size={28} aria-hidden="true" />
            <span>
              {state.status === 'none'
                ? 'This camera has no current image.'
                : "Couldn't load the camera image right now."}
            </span>
          </div>
        )}
        {isViewingHistory && (
          <span className="camera-history-pill" aria-hidden="true">
            {currentFrameTime}
          </span>
        )}
      </div>

      {hasTimelapse && (
        <div className="camera-timelapse" role="group" aria-label="Camera time-lapse">
          <button
            type="button"
            className="camera-timelapse-play"
            aria-label={playing ? 'Pause time-lapse' : 'Play time-lapse'}
            onClick={togglePlay}
          >
            {playing ? (
              <Pause size={14} aria-hidden="true" />
            ) : (
              <Play size={14} aria-hidden="true" />
            )}
          </button>
          <div className="camera-timelapse-track">
            <input
              type="range"
              className="camera-timelapse-slider"
              min={0}
              max={historyFrames.length - 1}
              step={1}
              value={sliderValue}
              aria-label="Camera time-lapse"
              aria-valuetext={
                isViewingHistory
                  ? `${currentFrameTime} (frame ${sliderValue + 1} of ${historyFrames.length})`
                  : `Live (frame ${historyFrames.length} of ${historyFrames.length})`
              }
              onChange={(e) => {
                setPlaying(false);
                const idx = Number(e.target.value);
                setScrubIndex(idx >= historyFrames.length - 1 ? null : idx);
              }}
            />
            <div className="camera-timelapse-labels">
              <span>{formatEasternShort(historyFrames[0]!.takenAt)}</span>
              <span>
                {isViewingHistory
                  ? `${sliderValue + 1} / ${historyFrames.length}`
                  : `${historyFrames.length} frames`}
              </span>
              <span>Now</span>
            </div>
          </div>
          {isViewingHistory && (
            <button
              type="button"
              className="camera-timelapse-live"
              onClick={() => {
                setPlaying(false);
                setScrubIndex(null);
              }}
            >
              Live
            </button>
          )}
        </div>
      )}

      <div className={`camera-caption${frozen || age?.isStale ? ' stale' : ''}`} role="status">
        {frozen ? (
          '⚠️ Camera feed appears frozen — image may be outdated.'
        ) : age ? (
          <>
            {isViewingHistory ? 'Captured ' : age.isStale ? '⚠️ Old image: ' : 'Image '}
            {age.ago} ({age.asOf})
          </>
        ) : state.status === 'ready' ? (
          LIVEVIEW_STATE === 'NH' ? (
            'Image time not verified; the camera may be delayed.'
          ) : (
            'Latest image'
          )
        ) : null}
        {!isViewingHistory && state.status === 'ready' && (
          <span className="camera-refresh-note">
            <RefreshCw size={12} aria-hidden="true" /> checks for new images every minute
          </span>
        )}
      </div>

      {onOpenGallery && (
        <button type="button" className="camera-gallery-launch" onClick={onOpenGallery}>
          <LayoutGrid size={15} aria-hidden="true" />
          <span>Browse all {LIVEVIEW_STATE === 'NH' ? 'New Hampshire' : 'Vermont'} cameras</span>
        </button>
      )}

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

      <DetailSource
        sources={[
          ...(LIVEVIEW_STATE === 'VT' ? [SOURCES.vtrans] : []),
          SOURCES.newEngland511,
          SOURCES.triState,
        ]}
      >
        cameras{LIVEVIEW_STATE === 'VT' ? ', location' : ''}
        {siteStation ? ' and road weather' : ''} from{' '}
        {LIVEVIEW_STATE === 'NH' ? 'New England 511' : 'VTrans'}
      </DetailSource>
    </div>
  );
}
