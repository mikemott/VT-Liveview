/**
 * VTrans highway message signs that are showing something right now:
 * chain-up rules, low-grip warnings, closures. Blank signs aren't drawn.
 */
import { memo } from 'react';
import { fetchHighwaySigns, type HighwaySign } from '../services/highwaySignApi';
import { useLayerData } from '../hooks/useLayerData';
import { useMapMarkers, type BuiltMarker } from '../hooks/useMapMarkers';
import { createMapMarker } from '../utils/mapMarker';
import { signMessage } from '../utils/highwaySigns';
import { signSeverity } from '../utils/notable';
import type { MapLibreMap } from '../types';

interface HighwaySignLayerProps {
  map: MapLibreMap | null;
  visible: boolean;
  onSelect: (sign: HighwaySign) => void;
  /** Called after each successful fetch (shared links) */
  onLoaded?: (signs: HighwaySign[]) => void;
}

/** Operators change messages through the day; the backend caches 2 minutes */
const REFRESH_MS = 3 * 60 * 1000;

// Lucide MessageSquareWarning icon (hard-coded; white via currentColor)
const SIGN_ICON = `
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"
       viewBox="0 0 24 24" fill="none" stroke="currentColor"
       stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"/>
    <path d="M12 15h.01"/>
    <path d="M12 7v4"/>
  </svg>
`;

function buildSignMarker(sign: HighwaySign): BuiltMarker {
  const message = signMessage(sign);
  const element = createMapMarker({
    layer: 'highwaySigns',
    iconSvg: SIGN_ICON,
    // textContent/attributes only: no markup from the feed reaches the DOM as HTML
    label: `Highway message: ${sign.name}, ${message}`,
    title: message,
    notable: signSeverity(sign) > 0,
    className: 'highway-sign-marker',
  });
  return { lngLat: [sign.lng, sign.lat], element };
}

function HighwaySignLayer({ map, visible, onSelect, onLoaded }: HighwaySignLayerProps) {
  // Small list (a few dozen signs); load while hidden too, for shared links
  const signs = useLayerData(!!map, fetchHighwaySigns, REFRESH_MS, onLoaded, 'highway signs');
  useMapMarkers(map, visible, signs, buildSignMarker, onSelect);
  return null;
}

export default memo(HighwaySignLayer);
