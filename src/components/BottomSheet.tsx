/**
 * Phone layout: one panel that stays at the bottom of the screen over the map
 * and rests at three heights. At "peek" only its header shows (search and the
 * layers that are on); "half" leaves the top of the map in view; "full" is for
 * reading. Drag the handle, tap it, or use the arrow keys on it to move between
 * them. No library: pointer events plus a CSS height transition.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode, PointerEvent as ReactPointerEvent, KeyboardEvent } from 'react';
import { DETENTS, settleDetent, sheetHeights, type SheetDetent } from '../utils/bottomSheet';
import './BottomSheet.css';

export type { SheetDetent };

const ORDER = DETENTS;
/** Below this a press on the handle is a tap, not a drag, in px */
const TAP_SLOP = 6;

interface BottomSheetProps {
  detent: SheetDetent;
  onDetentChange: (detent: SheetDetent) => void;
  /** Always visible: search and the row of layers that are on */
  header: ReactNode;
  /** Shown once the sheet is raised */
  children: ReactNode;
  isDark: boolean;
  /** Reports the peek height, so map controls can sit just above the sheet */
  onPeekHeight?: (px: number) => void;
  /** Accessible name; the handle reads "Expand …" / "Collapse …" */
  label?: string;
  className?: string;
}

interface Drag {
  pointerId: number;
  startY: number;
  startHeight: number;
  lastY: number;
  lastTime: number;
  velocity: number;
  moved: boolean;
}

export default function BottomSheet({
  detent,
  onDetentChange,
  header,
  children,
  isDark,
  onPeekHeight,
  label = 'Map controls',
  className = '',
}: BottomSheetProps) {
  const headerRef = useRef<HTMLDivElement>(null);
  const [peek, setPeek] = useState(140);
  const [viewport, setViewport] = useState(() => window.innerHeight);
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);

  // The handle and header decide "peek"; it changes with font size and wrapping
  useLayoutEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const measure = (): void => setPeek(Math.ceil(el.getBoundingClientRect().height));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    onPeekHeight?.(peek);
  }, [peek, onPeekHeight]);

  useEffect(() => {
    const update = (): void => setViewport(window.innerHeight);
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const heights = sheetHeights(viewport, peek);
  const height = dragHeight ?? heights[detent];

  const step = useCallback(
    (direction: 1 | -1): void => {
      const i = ORDER.indexOf(detent) + direction;
      const next = ORDER[Math.min(Math.max(i, 0), ORDER.length - 1)];
      if (next && next !== detent) onDetentChange(next);
    },
    [detent, onDetentChange],
  );

  // A tap on the handle goes up a step, or back down to peek from the top
  const tap = (): void =>
    onDetentChange(detent === 'full' ? 'peek' : (ORDER[ORDER.indexOf(detent) + 1] ?? 'peek'));

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return;
    drag.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startHeight: heights[detent],
      lastY: e.clientY,
      lastTime: e.timeStamp,
      velocity: 0,
      moved: false,
    };
    // Keep the drag when the finger leaves the thin grab zone
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    if (!d.moved && Math.abs(e.clientY - d.startY) < TAP_SLOP) return;
    d.moved = true;
    const dt = e.timeStamp - d.lastTime;
    if (dt > 0) d.velocity = (d.lastY - e.clientY) / dt;
    d.lastY = e.clientY;
    d.lastTime = e.timeStamp;
    const next = d.startHeight + (d.startY - e.clientY);
    setDragHeight(Math.min(Math.max(next, heights.peek), heights.full));
  };

  const endDrag = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drag.current = null;
    // Pointer capture can keep the click from reaching the handle, so a tap is
    // handled here, and the click that may follow is ignored
    suppressClick.current = true;
    window.setTimeout(() => {
      suppressClick.current = false;
    }, 0);
    if (!d.moved) {
      if (e.type === 'pointerup') tap();
      return;
    }
    // A finger that stopped before letting go isn't flicking
    const velocity = e.timeStamp - d.lastTime > 100 ? 0 : d.velocity;
    const landed = settleDetent(dragHeight ?? d.startHeight, velocity, heights);
    setDragHeight(null);
    if (landed !== detent) onDetentChange(landed);
  };

  // Keyboard (Enter, Space) and assistive tech; pointer taps are handled in endDrag
  const onHandleClick = (): void => {
    if (suppressClick.current) return;
    tap();
  };

  const onHandleKeyDown = (e: KeyboardEvent<HTMLButtonElement>): void => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      step(1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      step(-1);
    }
  };

  const raised = detent !== 'peek';

  return (
    <section
      className={`bottom-sheet ${detent} ${dragHeight !== null ? 'dragging' : ''} ${isDark ? 'dark' : ''} ${className}`}
      style={{ height }}
      aria-label={label}
    >
      <div ref={headerRef} className="bottom-sheet-top">
        <div
          className="bottom-sheet-grab"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <button
            type="button"
            className="bottom-sheet-handle"
            onClick={onHandleClick}
            onKeyDown={onHandleKeyDown}
            aria-expanded={raised}
            aria-label={`${detent === 'full' ? 'Collapse' : 'Expand'} ${label.toLowerCase()}`}
          >
            <span aria-hidden="true" />
          </button>
        </div>
        <div className="bottom-sheet-header">{header}</div>
      </div>
      <div className="bottom-sheet-body" inert={!raised}>
        {children}
      </div>
    </section>
  );
}
