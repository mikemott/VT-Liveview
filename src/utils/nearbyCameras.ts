/**
 * The closest live camera sites to a point, for the strip in detail panels.
 * One entry per site (VTL-99), so the two views on one pole don't fill it.
 */
import type { TrafficCamera } from '../services/cameraApi';
import { groupCameraSites, type CameraView } from './cameraSites';
import { distanceMiles } from './geo';

/** Farther than this isn't "nearby" for judging the road */
export const NEARBY_CAMERA_MI = 10;
export const MAX_NEARBY_CAMERAS = 2;

export interface NearbyCamera {
  /** The view to show: the site's first online one */
  camera: TrafficCamera;
  /** Every view at the site when it has more than one, for the camera panel */
  views: CameraView[];
  distanceMi: number;
}

export function nearbyCameras(
  lat: number,
  lng: number,
  cameras: readonly TrafficCamera[],
  { max = MAX_NEARBY_CAMERAS, maxMi = NEARBY_CAMERA_MI } = {},
): NearbyCamera[] {
  return groupCameraSites(cameras)
    .filter((site) => site.primary.online)
    .map((site) => ({
      camera: site.primary,
      views: site.views.length > 1 ? site.views : [],
      distanceMi: distanceMiles(lat, lng, site.primary.lat, site.primary.lng),
    }))
    .filter((c) => c.distanceMi <= maxMi)
    .sort((a, b) => a.distanceMi - b.distanceMi)
    .slice(0, max);
}
