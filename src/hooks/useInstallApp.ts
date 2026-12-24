import { useState, useSyncExternalStore } from 'react';
import {
  dismissInstallSuggestion,
  installSnapshot,
  requestNativeInstall,
  subscribeInstall,
} from '../utils/installApp';

export function useInstallApp() {
  const state = useSyncExternalStore(subscribeInstall, installSnapshot);
  const [guideOpen, setGuideOpen] = useState(false);

  const requestInstall = (): void => {
    dismissInstallSuggestion();
    void requestNativeInstall().then((outcome) => {
      if (outcome === 'unavailable') setGuideOpen(true);
    });
  };

  return {
    ...state,
    guideOpen: guideOpen && !state.installed,
    requestInstall,
    dismissSuggestion: dismissInstallSuggestion,
    closeGuide: () => setGuideOpen(false),
  };
}
