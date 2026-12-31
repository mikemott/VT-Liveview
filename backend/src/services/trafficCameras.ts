/**
 * VTrans traffic cameras from the NE Compass C2C portal (VTL-56), plus a
 * bounded in-memory rolling snapshot history for camera time-lapse playback.
 *
 * - cctvStatusData (~40 KB): camera list with location, road and status
 * - cctvSnapshotData (~17 MB!): one base64 JPEG per camera
 *
 * The snapshot feed is large, so it is fetched lazily (or every 15 min by the
 * history recorder in production), cached briefly, and concurrent requests
 * share one fetch. Parsing is a single regex scan rather than an XML DOM.
 *
 * History is capped both per camera (up to 8 frames, ~2 hours) and globally
 * (60 MB total JPEG bytes) so the 512 MB Fly.io machine stays well within RAM.
 */

import {
  createCameraFreshnessTracker,
  sameScene,
  type SceneFingerprint,
} from './cameraFreshness.js';
import {
  cachedLoader,
  compassBounds,
  decodeXml,
  easternWallTimeToIso,
  fetchC2C,
  inCompassBounds,
  micro,
  tag,
  type CompassNetwork,
} from './c2c.js';

const LIST_TTL_MS = 10 * 60 * 1000;
const SNAPSHOT_TTL_MS = 2 * 60 * 1000;

export const HISTORY_MAX_FRAMES = 8;
export const HISTORY_MIN_GAP_MS = 10 * 60 * 1000;
export const HISTORY_MAX_AGE_MS = 3 * 60 * 60 * 1000;
export const HISTORY_MAX_BYTES = 60 * 1024 * 1024;
export const HISTORY_POLL_INTERVAL_MS = 15 * 60 * 1000;
export const FRAME_ID_PATTERN = /^[0-9]{1,20}$/;

export interface TrafficCamera {
  id: string;
  name: string;
  lat: number;
  lng: number;
  roadway: string | null;
  direction: string | null;
  online: boolean;
  /** The visual scene has not changed across at least 15 minutes of successful collections. */
  frozen?: boolean;
}

export interface CameraSnapshot {
  jpeg: Buffer;
  /** ISO timestamp the image was taken (UTC), or null if not parseable. */
  takenAt: string | null;
  frozen?: boolean;
}

export interface CameraHistoryFrameMeta {
  frameId: string;
  takenAt: string;
}

interface StoredFrame {
  frameId: string;
  takenAt: string;
  capturedAtMs: number;
  jpeg: Buffer;
  scene: SceneFingerprint;
}

export interface CameraHistoryOptions {
  maxFrames?: number;
  minGapMs?: number;
  maxAgeMs?: number;
  maxBytes?: number;
}

// ---------------------------------------------------------------------------
// Parsing (exported for tests)
// ---------------------------------------------------------------------------

export function parseCameraList(xml: string, network: CompassNetwork = 'Vermont'): TrafficCamera[] {
  compassBounds(network);
  const cameras: TrafficCamera[] = [];
  for (const m of xml.matchAll(/<cctvStatus id="([^"]+)"[^>]*>([\s\S]*?)<\/cctvStatus>/g)) {
    const [, rawId, body] = m;
    if (!rawId || body === undefined) continue;
    const lat = micro(tag(body, 'lat'));
    const lng = micro(tag(body, 'lon'));
    if (lat === null || lng === null || !inCompassBounds(lat, lng, network)) continue;
    cameras.push({
      id: decodeXml(rawId),
      name: tag(body, 'name') ?? decodeXml(rawId),
      lat,
      lng,
      roadway: tag(body, 'roadway'),
      direction: tag(body, 'direction'),
      online: tag(body, 'status') === 'Device Online',
    });
  }
  return cameras;
}

/**
 * "2026:10:24:14:19:36" → ISO string. The feed's wall-clock time is Eastern
 * (verified: images stamped 14:19 were fetched at 18:20 UTC during EDT).
 */
export function parseSnapshotTime(value: string | null): string | null {
  const m = value ? /^(\d{4}):(\d{2}):(\d{2}):(\d{2}):(\d{2}):(\d{2})$/.exec(value) : null;
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m;
  return easternWallTimeToIso(+y!, +mo!, +d!, +h!, +mi!, +s!);
}

export function parseSnapshots(xml: string): Map<string, CameraSnapshot> {
  const out = new Map<string, CameraSnapshot>();
  for (const m of xml.matchAll(/<cctvSnapshot id="([^"]+)"[^>]*>([\s\S]*?)<\/cctvSnapshot>/g)) {
    const [, rawId, body] = m;
    if (!rawId || body === undefined) continue;
    if ((tag(body, 'fileType') ?? '').toUpperCase() !== 'JPG') continue;
    const b64 = /<snippet>([A-Za-z0-9+/=\s]+)<\/snippet>/.exec(body)?.[1];
    if (!b64) continue;
    const jpeg = Buffer.from(b64, 'base64');
    // Must actually be a JPEG (FF D8); offline cameras send empty or junk payloads
    if (jpeg.length < 1024 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) continue;
    out.set(decodeXml(rawId), { jpeg, takenAt: parseSnapshotTime(tag(body, 'timestamp')) });
  }
  return out;
}

export function createTrafficCameraService(
  userAgent: string,
  now: () => number = Date.now,
  historyOptions: CameraHistoryOptions = {},
  network: CompassNetwork = 'Vermont',
) {
  compassBounds(network);
  // NH history remains disabled pending clarification of retention expectations.
  const historyEnabled = network === 'Vermont';
  const maxFrames = historyOptions.maxFrames ?? HISTORY_MAX_FRAMES;
  const minGapMs = historyOptions.minGapMs ?? HISTORY_MIN_GAP_MS;
  const maxAgeMs = historyOptions.maxAgeMs ?? HISTORY_MAX_AGE_MS;
  const maxBytes = historyOptions.maxBytes ?? HISTORY_MAX_BYTES;

  // Per-camera chronological frame ring buffer + global byte counter
  const history = new Map<string, StoredFrame[]>();
  let totalBytes = 0;
  const freshness = createCameraFreshnessTracker();

  function pruneExpired(nowMs: number): void {
    const cutoff = nowMs - maxAgeMs;
    for (const [id, frames] of history) {
      while (frames.length > 0 && frames[0]!.capturedAtMs < cutoff) {
        const dropped = frames.shift()!;
        totalBytes -= dropped.jpeg.length;
      }
      if (frames.length === 0) history.delete(id);
    }
  }

  function evictToBudget(): void {
    while (totalBytes > maxBytes) {
      // Find the camera holding the oldest frame globally (prefer cameras with >1 frame
      // first so as many cameras as possible keep at least their latest frame)
      let oldestMultiId: string | null = null;
      let oldestMultiMs = Infinity;
      let oldestAnyId: string | null = null;
      let oldestAnyMs = Infinity;

      for (const [id, frames] of history) {
        const first = frames[0];
        if (!first) continue;
        if (frames.length > 1 && first.capturedAtMs < oldestMultiMs) {
          oldestMultiMs = first.capturedAtMs;
          oldestMultiId = id;
        }
        if (first.capturedAtMs < oldestAnyMs) {
          oldestAnyMs = first.capturedAtMs;
          oldestAnyId = id;
        }
      }

      const victimId = oldestMultiId ?? oldestAnyId;
      if (!victimId) break;
      const frames = history.get(victimId);
      if (!frames || frames.length === 0) break;
      const dropped = frames.shift()!;
      totalBytes -= dropped.jpeg.length;
      if (frames.length === 0) history.delete(victimId);
    }
  }

  async function recordHistory(map: Map<string, CameraSnapshot>, nowMs: number): Promise<number> {
    pruneExpired(nowMs);
    let added = 0;
    freshness.prune(new Set(map.keys()));
    for (const [id, snap] of map) {
      const scene = await freshness.observe(id, snap.jpeg, nowMs);
      snap.frozen = freshness.isFrozen(id);
      if (snap.frozen) continue;
      const takenAt = snap.takenAt ?? new Date(nowMs).toISOString();
      const parsedTakenMs = Date.parse(takenAt);
      const capturedAtMs = Number.isFinite(parsedTakenMs) ? parsedTakenMs : nowMs;
      const frames = history.get(id) ?? [];
      const last = frames[frames.length - 1];

      if (last) {
        // Skip duplicate timestamps, identical frozen JPEGs, or frames too close together
        if (last.takenAt === takenAt) continue;
        if (capturedAtMs - last.capturedAtMs < minGapMs) continue;
        if (sameScene(last.scene, scene)) continue;
      }

      const frameId = String(capturedAtMs > (last?.capturedAtMs ?? 0) ? capturedAtMs : nowMs);
      frames.push({ frameId, takenAt, capturedAtMs, jpeg: snap.jpeg, scene });
      totalBytes += snap.jpeg.length;

      while (frames.length > maxFrames) {
        const dropped = frames.shift()!;
        totalBytes -= dropped.jpeg.length;
      }
      history.set(id, frames);
      added++;
    }
    evictToBudget();
    return added;
  }

  const list = cachedLoader(
    LIST_TTL_MS,
    async () => parseCameraList(await fetchC2C('cctvStatusData', userAgent, network), network),
    network === 'Vermont',
  );
  const snapshots = cachedLoader(
    SNAPSHOT_TTL_MS,
    async () => {
      const parsed = parseSnapshots(await fetchC2C('cctvSnapshotData', userAgent, network));
      if (network === 'NewHampshire') {
        for (const snapshot of parsed.values()) snapshot.takenAt = null;
      }
      if (historyEnabled) await recordHistory(parsed, now());
      return parsed;
    },
    network === 'Vermont',
  );

  return {
    async getCameras(): Promise<TrafficCamera[]> {
      return (await list.get()).map((camera) =>
        freshness.isFrozen(camera.id) ? { ...camera, frozen: true } : camera,
      );
    },
    async getSnapshot(id: string): Promise<CameraSnapshot | null> {
      return (await snapshots.get()).get(id) ?? null;
    },
    /** Chronological (oldest → newest) historical frames for one camera. */
    async getHistory(id: string): Promise<CameraHistoryFrameMeta[]> {
      if (!historyEnabled) return [];
      pruneExpired(now());
      if (!history.has(id)) {
        // Populate at least the current live frame lazily on first request
        await snapshots.get();
      }
      const frames = history.get(id) ?? [];
      return frames.map(({ frameId, takenAt }) => ({ frameId, takenAt }));
    },
    getHistoryFrame(id: string, frameId: string): CameraSnapshot | null {
      const frame = history.get(id)?.find((f) => f.frameId === frameId);
      return frame ? { jpeg: frame.jpeg, takenAt: frame.takenAt } : null;
    },
    /** Background tick: pull the latest snapshot feed and append to the rolling history. */
    async captureHistoryNow(): Promise<number> {
      if (!historyEnabled) return 0;
      const map = await snapshots.get();
      return map.size;
    },
    /** Current memory stats (for monitoring & tests). */
    historyStats(): { cameras: number; frames: number; bytes: number } {
      let frames = 0;
      for (const listFrames of history.values()) frames += listFrames.length;
      return { cameras: history.size, frames, bytes: totalBytes };
    },
    /** For tests. */
    reset(): void {
      list.reset();
      snapshots.reset();
      history.clear();
      freshness.reset();
      totalBytes = 0;
    },
  };
}
