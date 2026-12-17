/** Heights and drag settling for the phone bottom sheet (components/BottomSheet.tsx) */

export type SheetDetent = 'peek' | 'half' | 'full';

export const DETENTS: SheetDetent[] = ['peek', 'half', 'full'];
const ORDER = DETENTS;

/** Share of the screen the sheet takes at "half" */
const HALF_SHARE = 0.55;
/** Map left in view above the sheet at "full", in px */
const FULL_TOP_GAP = 12;
/** A flick faster than this (px/ms) moves one step its way, however short */
const FLICK_SPEED = 0.5;

export interface SheetHeights {
  peek: number;
  half: number;
  full: number;
}

/** Heights in px for a screen `viewport` tall, with a header of `peek` px */
export function sheetHeights(viewport: number, peek: number): SheetHeights {
  const full = Math.max(peek, viewport - FULL_TOP_GAP);
  const half = Math.min(full, Math.max(peek, Math.round(viewport * HALF_SHARE)));
  return { peek, half, full };
}

/**
 * Where a drag lands. A quick flick goes on to the next height its way from
 * where the finger let go; otherwise the nearest height wins. `velocity` is
 * px/ms, positive when the finger moves up.
 */
export function settleDetent(height: number, velocity: number, heights: SheetHeights): SheetDetent {
  if (velocity > FLICK_SPEED) return ORDER.find((d) => heights[d] > height + 1) ?? 'full';
  if (velocity < -FLICK_SPEED) {
    return [...ORDER].reverse().find((d) => heights[d] < height - 1) ?? 'peek';
  }
  let best: SheetDetent = 'peek';
  for (const d of ORDER) {
    if (Math.abs(heights[d] - height) < Math.abs(heights[best] - height)) best = d;
  }
  return best;
}
