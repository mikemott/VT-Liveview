/** Detect repeated road imagery even when the provider changes a timestamp banner. */
import { createHash } from 'node:crypto';
import sharp from 'sharp';

// Only one image is decoded at a time. Avoid retaining libvips pixel buffers.
sharp.cache(false);
sharp.concurrency(1);

export const FROZEN_AFTER_MS = 15 * 60 * 1000;
// Don't infer uninterrupted freezing across a missed collection or restart.
const MAX_OBSERVATION_GAP_MS = 35 * 60 * 1000;
const COLS = 64;
const ROWS = 36;

export interface SceneFingerprint {
  digest: string;
  pixels: Uint8Array | null;
  width: number;
  height: number;
}

export async function fingerprint(
  jpg: Buffer,
  previous?: SceneFingerprint,
): Promise<SceneFingerprint> {
  const digest = createHash('sha256').update(jpg).digest('hex');
  if (previous?.digest === digest) return previous;
  try {
    // Native asynchronous decoding keeps the API responsive; bound the input size
    // and retain only a tiny downsampled signature.
    const image = sharp(jpg, { limitInputPixels: 4_000_000 });
    const { width, height } = await image.metadata();
    if (!width || !height) throw new Error('Missing JPEG dimensions');
    const margin = Math.floor(height * 0.12);
    // Ignore top/bottom clock and timestamp banners. Downsampling suppresses
    // small JPEG recompression artifacts in the remaining road scene.
    const pixels = await image
      .extract({ left: 0, top: margin, width, height: height - 2 * margin })
      .resize(COLS, ROWS, { fit: 'fill' })
      .removeAlpha()
      .toColourspace('srgb')
      .raw()
      .toBuffer();
    return { digest, pixels, width, height };
  } catch {
    // Unrecognized/corrupt JPEGs: only byte-identical repeats count.
    return { digest, pixels: null, width: 0, height: 0 };
  }
}

export function sameScene(a: SceneFingerprint, b: SceneFingerprint): boolean {
  if (a.digest === b.digest) return true;
  if (!a.pixels || !b.pixels || a.width !== b.width || a.height !== b.height) return false;
  let changed = 0;
  let total = 0;
  for (let i = 0; i < a.pixels.length; i += 3) {
    const diff = Math.max(
      Math.abs(a.pixels[i]! - b.pixels[i]!),
      Math.abs(a.pixels[i + 1]! - b.pixels[i + 1]!),
      Math.abs(a.pixels[i + 2]! - b.pixels[i + 2]!),
    );
    total += diff;
    if (diff > 5) changed++;
    // A small localized change (e.g. a passing vehicle) is enough to recover.
    if (changed > 2) return false;
  }
  return total / (COLS * ROWS) <= 0.5;
}

interface Observation {
  anchor: SceneFingerprint;
  latest: SceneFingerprint;
  unchangedSince: number;
  observedAt: number;
}

export function createCameraFreshnessTracker() {
  const observations = new Map<string, Observation>();
  return {
    async observe(id: string, jpg: Buffer, now: number): Promise<SceneFingerprint> {
      const prev = observations.get(id);
      const latest = await fingerprint(jpg, prev?.latest);
      const unchanged =
        prev &&
        now >= prev.observedAt &&
        now - prev.observedAt <= MAX_OBSERVATION_GAP_MS &&
        sameScene(prev.anchor, latest);
      observations.set(id, {
        anchor: unchanged ? prev.anchor : latest,
        latest,
        unchangedSince: unchanged ? prev.unchangedSince : now,
        observedAt: now,
      });
      return latest;
    },
    isFrozen(id: string): boolean {
      const observation = observations.get(id);
      return (
        !!observation && observation.observedAt - observation.unchangedSince >= FROZEN_AFTER_MS
      );
    },
    prune(ids: ReadonlySet<string>): void {
      for (const id of observations.keys()) {
        if (!ids.has(id)) observations.delete(id);
      }
    },
    reset(): void {
      observations.clear();
    },
  };
}
