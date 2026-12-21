/**
 * "Conditions near me": finds you and opens the weather, nearest camera and
 * roads around you in one card. Styled like "Check a road".
 */
import { LocateFixed } from 'lucide-react';
import './CheckRoadButton.css';

interface NearMeButtonProps {
  onClick: () => void;
  isDark: boolean;
  /** Waiting for the browser to share a location */
  locating?: boolean;
}

export default function NearMeButton({ onClick, isDark, locating = false }: NearMeButtonProps) {
  return (
    <div className={`check-road near-me ${isDark ? 'dark' : ''}`}>
      <button
        type="button"
        className="check-road-button near-me-button"
        onClick={onClick}
        aria-busy={locating}
      >
        <LocateFixed size={16} aria-hidden="true" />
        <span>Conditions near me</span>
        {locating && <span className="check-road-hint">Finding you…</span>}
      </button>
    </div>
  );
}
