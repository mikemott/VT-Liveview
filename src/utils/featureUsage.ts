// Fixed event names only. Never send a location, route, camera ID, or identifiers.
export const USAGE_EVENTS = [
  'drive_open',
  'drive_result',
  'camera_open',
  'camera_gallery',
  'layer_trafficCameras',
  'layer_roadWeather',
  'layer_highwaySigns',
  'layer_plowTrucks',
  'layer_airQuality',
  'layer_riverGauges',
  'layer_evChargers',
  'layer_fireDanger',
  'layer_powerOutages',
  'layer_ferries',
  'layer_seasonalRoads',
  'layer_weatherStations',
  'layer_skiResorts',
  'layer_creemeeStands',
  'layer_campingSites',
  'layer_beachSites',
  'layer_trafficFlow',
  'layer_stargazing',
  'layer_campgrounds',
  'layer_backcountrySites',
  'favorite_save',
  'favorite_open',
  'near_me_open',
  'install_request',
  'install_complete',
  'share_link',
  'share_summary',
  'share_native',
  'share_destination',
] as const;

export type UsageEvent = (typeof USAGE_EVENTS)[number];

export function isUsageEvent(value: string): value is UsageEvent {
  return (USAGE_EVENTS as readonly string[]).includes(value);
}

export function trackFeature(event: UsageEvent): void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
  if (!['vtliveview.com', 'www.vtliveview.com'].includes(window.location.hostname)) return;
  if (navigator.doNotTrack === '1' || Reflect.get(navigator, 'globalPrivacyControl') === true)
    return;
  if (!isUsageEvent(event)) return;
  void fetch('/api/usage/' + event, {
    method: 'POST',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    keepalive: true,
    cache: 'no-store',
  }).catch(() => {
    // Analytics must never interfere with the app.
  });
}

export function trackLayer(layer: string): void {
  const event = 'layer_' + layer;
  if (isUsageEvent(event)) trackFeature(event);
}
