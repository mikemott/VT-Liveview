import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Download, X } from 'lucide-react';
import {
  dismissInstallSuggestion,
  rememberInstallSuggestion,
  type InstallPlatform,
} from '../utils/installApp';
import './InstallApp.css';

export function InstallAppButton({
  compact = false,
  onClick,
}: {
  compact?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`install-app-button${compact ? ' map-share-button install-app-compact' : ''}`}
      aria-label="Install VT LiveView"
      title="Install VT LiveView"
      onClick={onClick}
    >
      <Download size={18} aria-hidden="true" />
      <span>{compact ? 'Install' : 'Install VT LiveView'}</span>
    </button>
  );
}

export function InstallAppSuggestion({
  onInstall,
  onDismiss,
}: {
  onInstall: () => void;
  onDismiss: () => void;
}) {
  useEffect(() => {
    rememberInstallSuggestion();
    return () => dismissInstallSuggestion();
  }, []);
  return (
    <div className="install-app-suggestion">
      <button type="button" className="install-suggestion-action" onClick={onInstall}>
        <Download size={16} aria-hidden="true" />
        Install VT LiveView
      </button>
      <button type="button" aria-label="Dismiss install suggestion" onClick={onDismiss}>
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

const STEPS: Record<InstallPlatform, string[]> = {
  ios: [
    'Open VT LiveView in Safari.',
    'Open the browser’s Share menu.',
    'Choose Add to Home Screen.',
    'Turn on Open as Web App if offered, then tap Add.',
  ],
  android: [
    'Open VT LiveView in Chrome or another browser that supports web apps.',
    'Open the browser menu.',
    'Choose Install app or Add to Home Screen, then confirm.',
  ],
  desktop: [
    'Open your browser’s menu or look for the install icon in the address bar.',
    'Choose Install app or, in Safari on Mac, Add to Dock.',
    'If no install option is available, try a browser that supports installing web apps.',
  ],
};

export function InstallAppGuide({
  platform,
  isDark,
  onClose,
}: {
  platform: InstallPlatform;
  isDark: boolean;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return createPortal(
    <dialog
      ref={dialogRef}
      className={`install-app-guide${isDark ? ' dark' : ''}`}
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <div className="install-guide-header">
        <h2 id={titleId}>Install VT LiveView</h2>
        <button type="button" onClick={onClose} aria-label="Close install instructions">
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <p>Open the map directly from your home screen or desktop. Free, no account needed.</p>
      <ol>
        {STEPS[platform].map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p className="install-guide-note">
        Live road and weather conditions require an internet connection.
      </p>
      <button type="button" className="install-guide-done" onClick={onClose}>
        Done
      </button>
    </dialog>,
    document.body,
  );
}
