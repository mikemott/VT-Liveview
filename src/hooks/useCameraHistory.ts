/**
 * Rolling snapshot history for a traffic camera (time-lapse frames, oldest → newest).
 * Refreshes every 3 minutes while visible; fails silently to an empty list so the
 * live view never degrades when history hasn't accumulated yet.
 */
import { useEffect, useState } from 'react';
import { fetchCameraHistory, type CameraHistoryFrame } from '../services/cameraApi';
import { useVisibleInterval } from './useVisibleInterval';

const HISTORY_REFRESH_MS = 3 * 60_000;

export function useCameraHistory(cameraId: string): CameraHistoryFrame[] {
  const [frames, setFrames] = useState<CameraHistoryFrame[]>([]);
  const [tick, setTick] = useState(0);

  useVisibleInterval(() => setTick((t) => t + 1), HISTORY_REFRESH_MS);

  useEffect(() => {
    // Tests that mock only fetchCameraImage may not export fetchCameraHistory
    if (typeof fetchCameraHistory !== 'function') return;
    const controller = new AbortController();
    fetchCameraHistory(cameraId, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setFrames(list);
      })
      .catch(() => {
        // Non-critical enhancement: keep existing frames or empty list
      });
    return () => controller.abort();
  }, [cameraId, tick]);

  return frames;
}
