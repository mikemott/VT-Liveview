/**
 * "Check a drive": opens the point-to-point drive checker in the detail panel.
 */
import { Route } from 'lucide-react';
import './CheckRoadButton.css';

interface CheckRoadButtonProps {
  onClick: () => void;
  isDark: boolean;
}

export default function CheckRoadButton({ onClick, isDark }: CheckRoadButtonProps) {
  return (
    <div className={`check-road ${isDark ? 'dark' : ''}`}>
      <button type="button" className="check-road-button" onClick={onClick}>
        <Route size={16} aria-hidden="true" />
        <span>Check a drive</span>
        <span className="check-road-hint">From A to B…</span>
      </button>
    </div>
  );
}
