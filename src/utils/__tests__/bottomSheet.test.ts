import { describe, expect, it } from 'vitest';
import { settleDetent, sheetHeights } from '../bottomSheet';

describe('sheetHeights', () => {
  it('rests at the header height, a bit over half the screen, and near the top', () => {
    expect(sheetHeights(800, 140)).toEqual({ peek: 140, half: 440, full: 788 });
  });

  it('never goes below the header on a short screen', () => {
    const h = sheetHeights(300, 200);
    expect(h.half).toBeGreaterThanOrEqual(200);
    expect(h.full).toBeGreaterThanOrEqual(h.half);
  });
});

describe('settleDetent', () => {
  const heights = sheetHeights(800, 140);

  it('lands on the nearest height after a slow drag', () => {
    expect(settleDetent(200, 0, heights)).toBe('peek');
    expect(settleDetent(400, 0, heights)).toBe('half');
    expect(settleDetent(700, 0, heights)).toBe('full');
  });

  it('a flick goes on to the next height its way, however short', () => {
    expect(settleDetent(160, 1.2, heights)).toBe('half');
    expect(settleDetent(430, -1.2, heights)).toBe('peek');
    // Past half when let go: a flick up goes to the top, not back to half
    expect(settleDetent(500, 1.2, heights)).toBe('full');
    expect(settleDetent(780, 1.2, heights)).toBe('full');
    expect(settleDetent(150, -1.2, heights)).toBe('peek');
  });
});
