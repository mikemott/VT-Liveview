/**
 * The latest snapshot from a traffic camera, reloaded every `refreshMs` while
 * the page is visible. A failed reload keeps the last good picture. Object
 * URLs are revoked when replaced and on unmount.
 */
import { useEffect, useRef, useState } from 'react';
import { fetchCameraImage, type CameraImage } from '../services/cameraApi';
import { useVisibleInterval } from './useVisibleInterval';

export type CameraImageState =
  | { status: 'loading' }
  | { status: 'ready'; image: CameraImage }
  | { status: 'none' }
  | { status: 'error' };

export function useCameraImage(cameraId: string, refreshMs: number): CameraImageState {
  const [state, setState] = useState<CameraImageState>({ status: 'loading' });
  const [tick, setTick] = useState(0);

  // Reload while the page is visible; catches up on return
  useVisibleInterval(() => setTick((t) => t + 1), refreshMs);

  // The object URL currently shown; revoked when replaced or on unmount
  const shownUrl = useRef<string | null>(null);
  useEffect(
    () => () => {
      if (shownUrl.current) URL.revokeObjectURL(shownUrl.current);
      shownUrl.current = null;
    },
    [],
  );

  useEffect(() => {
    const show = (next: CameraImageState): void => {
      const nextUrl = next.status === 'ready' ? next.image.url : null;
      if (shownUrl.current && shownUrl.current !== nextUrl) URL.revokeObjectURL(shownUrl.current);
      shownUrl.current = nextUrl;
      setState(next);
    };
    const controller = new AbortController();
    fetchCameraImage(cameraId, controller.signal)
      .then((image) => {
        if (controller.signal.aborted) {
          if (image) URL.revokeObjectURL(image.url);
          return;
        }
        show(image ? { status: 'ready', image } : { status: 'none' });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (import.meta.env.DEV) console.error('Camera image failed:', error);
        // Keep showing the last good picture on a failed refresh
        if (!shownUrl.current) show({ status: 'error' });
      });
    return () => controller.abort();
  }, [cameraId, tick]);

  return state;
}
