/**
 * "Check a road": opens the corridor list in the detail panel.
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
        <span>Check a road</span>
        <span className="check-road-hint">I-89, I-91, passes…</span>
      </button>
    </div>
  );
}
