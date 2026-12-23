/** The parts of Vermont with their own webcam page: /cameras/<slug> */
export interface CameraRegion {
  slug: string;
  /** "Northern Vermont" */
  name: string;
  /** Places people know, for the intro and description */
  places: string;
  /** Whole counties, so every camera is in exactly one region */
  counties: readonly string[];
}

export const CAMERA_REGIONS: readonly CameraRegion[] = [
  {
    slug: 'northern-vermont',
    name: 'Northern Vermont',
    places: 'Burlington, Stowe, St. Johnsbury and Jay',
    counties: ['Caledonia', 'Chittenden', 'Essex', 'Franklin', 'Grand Isle', 'Lamoille', 'Orleans'],
  },
  {
    slug: 'central-vermont',
    name: 'Central Vermont',
    places: 'Montpelier, Middlebury, Rutland and White River Junction',
    counties: ['Addison', 'Orange', 'Rutland', 'Washington', 'Windsor'],
  },
  {
    slug: 'southern-vermont',
    name: 'Southern Vermont',
    places: 'Brattleboro, Bennington, Manchester and Woodford',
    counties: ['Bennington', 'Windham'],
  },
];

export const cameraRegionPath = (r: CameraRegion): string => `/cameras/${r.slug}`;
export const CAMERA_REGION_PATHS = CAMERA_REGIONS.map(cameraRegionPath);

export function cameraRegionBySlug(slug: string): CameraRegion | null {
  return CAMERA_REGIONS.find((r) => r.slug === slug) ?? null;
}
