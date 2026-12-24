import { describe, expect, it, vi } from 'vitest';
import {
  initInstallExperience,
  installPlatform,
  installSnapshot,
  requestNativeInstall,
  returningInstallVisit,
} from '../installApp';

describe('PWA installation', () => {
  it('detects iPhone, iPad desktop-mode, and Android for manual installation help', () => {
    expect(installPlatform('iPhone Safari', 5)).toBe('ios');
    expect(installPlatform('Macintosh Safari', 5)).toBe('ios');
    expect(installPlatform('Android Chrome', 5)).toBe('android');
    expect(installPlatform('Macintosh Safari', 0)).toBe('desktop');
  });

  it('offers a discovery hint only after a new returning session and not after it was shown', () => {
    localStorage.clear();
    sessionStorage.clear();
    expect(returningInstallVisit(localStorage, sessionStorage)).toBe(false);
    expect(returningInstallVisit(localStorage, sessionStorage)).toBe(false);
    sessionStorage.clear();
    expect(returningInstallVisit(localStorage, sessionStorage)).toBe(true);
    expect(returningInstallVisit(localStorage, sessionStorage)).toBe(false);
    localStorage.setItem('vtl:install:suggested', '1');
    sessionStorage.clear();
    expect(returningInstallVisit(localStorage, sessionStorage)).toBe(false);
    localStorage.clear();
    sessionStorage.clear();
  });

  it('only calls a native prompt when requested and consumes it after one use', async () => {
    initInstallExperience();
    const prompt = vi.fn().mockResolvedValue(undefined);
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt,
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(prompt).not.toHaveBeenCalled();
    expect(await requestNativeInstall()).toBe('accepted');
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(installSnapshot().installed).toBe(true);
    expect(await requestNativeInstall()).toBe('unavailable');
  });
});
