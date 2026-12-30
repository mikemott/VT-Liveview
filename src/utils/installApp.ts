import { trackFeature } from './featureUsage';

/** Installability is controlled by the browser; the map never needs an app store. */
export type InstallPlatform = 'ios' | 'android' | 'desktop';

export function installPlatform(userAgent: string, maxTouchPoints: number): InstallPlatform {
  if (/iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1)) {
    return 'ios';
  }
  return /Android/i.test(userAgent) ? 'android' : 'desktop';
}

interface NativeInstallPrompt extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const VISITED = 'vtl:install:visited';
const SESSION = 'vtl:install:session';
const SUGGESTED = 'vtl:install:suggested';

/** A suggestion may appear on a returning mobile visit, but never every reload. */
export function returningInstallVisit(local: Storage, session: Storage): boolean {
  try {
    if (session.getItem(SESSION)) return false;
    session.setItem(SESSION, '1');
    const returning = local.getItem(VISITED) === '1';
    local.setItem(VISITED, '1');
    return returning && local.getItem(SUGGESTED) !== '1';
  } catch {
    // No reliable storage means no recurring suggestions.
    return false;
  }
}

interface InstallSnapshot {
  installed: boolean;
  platform: InstallPlatform;
  suggestInstall: boolean;
}

let snapshot: InstallSnapshot = { installed: false, platform: 'desktop', suggestInstall: false };
let nativePrompt: NativeInstallPrompt | null = null;
let initialized = false;
const listeners = new Set<() => void>();

function publish(update: Partial<InstallSnapshot>): void {
  snapshot = { ...snapshot, ...update };
  listeners.forEach((listener) => listener());
}

export function subscribeInstall(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function installSnapshot(): InstallSnapshot {
  return snapshot;
}

function inStandaloneMode(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** Called before rendering so early browser install events aren't lost. */
export function initInstallExperience(): void {
  if (initialized) return;
  initialized = true;
  const platform = installPlatform(navigator.userAgent, navigator.maxTouchPoints);
  const installed = inStandaloneMode();
  let suggestInstall = false;
  if (!installed && platform !== 'desktop') {
    try {
      suggestInstall = returningInstallVisit(localStorage, sessionStorage);
    } catch {
      // Storage may be blocked by privacy settings.
    }
  }
  publish({ platform, installed, suggestInstall });
  window.addEventListener('beforeinstallprompt', (event) => {
    const prompt = event as NativeInstallPrompt;
    if (typeof prompt.prompt !== 'function') return;
    // Only show the native prompt in response to an explicit install click.
    event.preventDefault();
    nativePrompt = prompt;
  });
  window.addEventListener('appinstalled', () => {
    trackFeature('install_complete');
    nativePrompt = null;
    publish({ installed: true, suggestInstall: false });
  });
  window.matchMedia?.('(display-mode: standalone)').addEventListener?.('change', () => {
    if (inStandaloneMode()) publish({ installed: true, suggestInstall: false });
  });
}

/** Mark as seen only when the invitation actually becomes visible. */
export function rememberInstallSuggestion(): void {
  try {
    localStorage.setItem(SUGGESTED, '1');
  } catch {
    // Dismissal still works for the current page.
  }
}

export function dismissInstallSuggestion(): void {
  rememberInstallSuggestion();
  publish({ suggestInstall: false });
}

/** Native prompts are single-use; call this directly from a click. */
export async function requestNativeInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const prompt = nativePrompt;
  nativePrompt = null;
  if (!prompt) return 'unavailable';
  try {
    await prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice.outcome === 'accepted') publish({ installed: true, suggestInstall: false });
    return choice.outcome;
  } catch {
    return 'unavailable';
  }
}
