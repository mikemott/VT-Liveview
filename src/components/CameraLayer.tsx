import { useCallback, useEffect, useMemo, useRef, useState, memo } from 'react';
import { fetchCameras, type TrafficCamera } from '../services/cameraApi';
import { LIVEVIEW_STATE } from '../utils/constants';
import { useVisibleInterval } from '../hooks/useVisibleInterval';
import { useMapMarkers, type BuiltMarker } from '../hooks/useMapMarkers';
import { createMapMarker } from '../utils/mapMarker';
import { groupCameraSites, type CameraSite } from '../utils/cameraSites';
import { clusterMarkers, clusterZoomBucket, type MarkerCluster } from '../utils/markerCluster';
import type { MapLibreMap } from '../types';

interface CameraLayerProps {
  map: MapLibreMap | null;
  visible: boolean;
  /** Current map zoom; below 9.5 nearby camera sites cluster to keep highways scannable */
  currentZoom?: number | undefined;
  onCameraClick: (camera: TrafficCamera) => void;
  /** Called after each successful list fetch (search, shared links). */
  onCamerasLoaded?: (cameras: TrafficCamera[]) => void;
}

// Lucide "video" icon (hard-coded; white via currentColor)
const CAMERA_ICON = `
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
       fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round"
       stroke-linejoin="round" aria-hidden="true">
    <path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/>
    <rect x="2" y="6" width="14" height="12" rx="2"/>
  </svg>`;

// One marker per site (VTL-99), or a cluster badge at statewide zoom
function buildCameraClusterMarker(cluster: MarkerCluster<CameraSite>): BuiltMarker {
  if (cluster.items.length > 1) {
    const totalViews = cluster.items.reduce((sum, site) => sum + site.views.length, 0);
    const anyOnline = cluster.items.some((site) => site.views.some((v) => v.camera.online));
    const element = createMapMarker({
      layer: 'trafficCameras',
      shape: 'pill',
      iconSvg: CAMERA_ICON,
      text: String(cluster.items.length),
      label: `${cluster.items.length} traffic camera sites (${totalViews} views) — zoom in`,
      title: `${cluster.items.length} camera sites (click to zoom in)`,
      dimmed: !anyOnline,
      className: 'camera-marker map-marker--cluster',
    });
    return { lngLat: [cluster.lng, cluster.lat], element };
  }

  const { primary: camera, views } = cluster.items[0]!;
  const viewCount = views.length;
  const online = views.some((v) => v.camera.online);
  const many = viewCount > 1 ? ` (${viewCount} views)` : '';
  const element = createMapMarker({
    layer: 'trafficCameras',
    iconSvg: CAMERA_ICON,
    label: `Traffic camera: ${camera.name}${many}${online ? '' : ' (offline)'}`,
    title: `${camera.name}${many}`,
    dimmed: !online,
    className: `camera-marker${online ? '' : ' offline'}${viewCount > 1 ? ' camera-marker--multi' : ''}`,
  });
  // Small count badge in the corner, drawn by CSS from this attribute
  if (viewCount > 1) element.dataset.views = String(viewCount);
  return { lngLat: [camera.lng, camera.lat], element };
}

const LIST_REFRESH_MS = 10 * 60 * 1000;

function CameraLayer({
  map,
  visible,
  currentZoom,
  onCameraClick,
  onCamerasLoaded,
}: CameraLayerProps) {
  const [cameras, setCameras] = useState<TrafficCamera[]>([]);
  const onLoadedRef = useRef(onCamerasLoaded);
  useEffect(() => {
    onLoadedRef.current = onCamerasLoaded;
  }, [onCamerasLoaded]);

  // Fetch once there's a map (also for search/shared links while the layer is
  // hidden), then refresh every 10 minutes while the page is visible
  const [refreshTick, setRefreshTick] = useState(0);
  useVisibleInterval(() => setRefreshTick((t) => t + 1), map ? LIST_REFRESH_MS : null);
  useEffect(() => {
    if (!map) return;
    let cancelled = false;
    const load = async (): Promise<void> => {
      try {
        const list = await fetchCameras();
        if (cancelled) return;
        setCameras(list);
        onLoadedRef.current?.(list);
      } catch (error) {
        if (!cancelled && LIVEVIEW_STATE === 'NH') {
          setCameras([]);
          onLoadedRef.current?.([]);
        }
        if (import.meta.env.DEV) console.error('Error fetching traffic cameras:', error);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [map, refreshTick]);

  const zoomBucket = clusterZoomBucket(currentZoom);
  const sites = useMemo(() => groupCameraSites(cameras), [cameras]);
  const clusters = useMemo(
    () => clusterMarkers(sites, (s) => [s.primary.lat, s.primary.lng], zoomBucket),
    [sites, zoomBucket],
  );
  const onClusterClick = useCallback(
    (cluster: MarkerCluster<CameraSite>): void => {
      if (cluster.items.length > 1) {
        map?.easeTo({
          center: [cluster.lng, cluster.lat],
          zoom: Math.min(Math.max((currentZoom ?? 8) + 2, 10), 12),
          duration: 500,
        });
        return;
      }
      onCameraClick(cluster.items[0]!.primary);
    },
    [map, currentZoom, onCameraClick],
  );
  useMapMarkers(map, visible, clusters, buildCameraClusterMarker, onClusterClick);

  return null;
}

export default memo(CameraLayer);
