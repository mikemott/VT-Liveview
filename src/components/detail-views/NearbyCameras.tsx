/**
 * The two closest live traffic cameras, as small pictures in a detail panel:
 * one look at the road without leaving the panel. Each opens the full camera
 * view. Shows nothing when no camera is near or the list can't load.
 */
import { useQuery } from '@tanstack/react-query';
import { VideoOff } from 'lucide-react';
import { fetchCameras, type TrafficCamera } from '../../services/cameraApi';
import { useCameraImage } from '../../hooks/useCameraImage';
import { getObservationAge } from '../../utils/observationAge';
import { formatMiles } from '../../utils/locationContext';
import { SAME_SITE_MI } from '../../hooks/useCameraSite';
import { nearbyCameras } from '../../utils/nearbyCameras';
import type { CameraView } from '../../utils/cameraSites';
import './NearbyCameras.css';

/** Thumbnails refresh less often than the full camera view (every minute) */
const THUMB_REFRESH_MS = 3 * 60_000;

interface NearbyCamerasProps {
  lat: number;
  lng: number;
  /** Section heading */
  label?: string;
  onOpen?: ((camera: TrafficCamera, views: CameraView[]) => void) | undefined;
}

export interface CameraStripItem {
  camera: TrafficCamera;
  /** The site's views, for the camera panel's view switcher */
  views: CameraView[];
  /** Where it is, shown before the image age: "3 mi", "Same site", "Waterbury" */
  place?: string | undefined;
}

type OpenCamera = ((camera: TrafficCamera, views: CameraView[]) => void) | undefined;

function CameraThumb({ item, onOpen }: { item: CameraStripItem; onOpen?: OpenCamera }) {
  const state = useCameraImage(item.camera.id, THUMB_REFRESH_MS);
  const age =
    state.status === 'ready' && state.image.takenAt
      ? getObservationAge(state.image.takenAt.toISOString())
      : null;
  const meta = [item.place, age?.ago && `${age.isStale ? 'old image, ' : ''}${age.ago}`]
    .filter(Boolean)
    .join(' · ');

  const body = (
    <>
      <span className="nearby-camera-frame">
        {state.status === 'ready' ? (
          <img src={state.image.url} alt={`Latest view from ${item.camera.name}`} />
        ) : state.status === 'loading' ? (
          <span className="nearby-camera-placeholder">Loading…</span>
        ) : (
          <span className="nearby-camera-placeholder">
            <VideoOff size={18} aria-hidden="true" />
            <span className="sr-only">No current image</span>
          </span>
        )}
      </span>
      <span className="nearby-camera-name">{item.camera.name}</span>
      {meta && <span className={`nearby-camera-meta${age?.isStale ? ' stale' : ''}`}>{meta}</span>}
    </>
  );

  return (
    <li className="nearby-camera">
      {onOpen ? (
        <button
          type="button"
          className="nearby-camera-button"
          onClick={() => onOpen(item.camera, item.views)}
        >
          {body}
        </button>
      ) : (
        <div className="nearby-camera-button">{body}</div>
      )}
    </li>
  );
}

/** A labelled row of camera pictures */
export function CameraStrip({
  items,
  label,
  onOpen,
}: {
  items: CameraStripItem[];
  label: string;
  onOpen?: OpenCamera;
}) {
  if (items.length === 0) return null;
  return (
    <section className="detail-section nearby-cameras" aria-label={label}>
      <div className="section-label">{label}</div>
      <ul className="nearby-camera-list">
        {items.map((item) => (
          <CameraThumb key={item.camera.id} item={item} onOpen={onOpen} />
        ))}
      </ul>
    </section>
  );
}

export default function NearbyCameras({
  lat,
  lng,
  label = 'Cameras nearby',
  onOpen,
}: NearbyCamerasProps) {
  // Same list the camera layer shows; shared with any other panel that asks
  const { data: cameras } = useQuery({
    queryKey: ['cameras', 'list'],
    queryFn: fetchCameras,
    staleTime: 10 * 60_000,
    retry: 1,
  });
  const items = (cameras ? nearbyCameras(lat, lng, cameras) : []).map(
    ({ camera, views, distanceMi }): CameraStripItem => ({
      camera,
      views,
      // Most road weather stations share a pole with a camera
      place: distanceMi < SAME_SITE_MI ? 'Same site' : formatMiles(distanceMi),
    }),
  );
  return <CameraStrip items={items} label={label} onOpen={onOpen} />;
}
