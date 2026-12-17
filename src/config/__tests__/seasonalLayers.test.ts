/**
 * Sanity checks for the seasonal layer configuration.
 */
import { describe, it, expect } from 'vitest';
import { CHIP_SEASONS, SEASONAL_LAYERS, isChipInSeason } from '../seasonalLayers';

describe('SEASONAL_LAYERS', () => {
  it('has unique ids', () => {
    const ids = SEASONAL_LAYERS.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('defines ski (Nov–Mar) and creemee (Apr–Sep) seasons', () => {
    const byId = Object.fromEntries(SEASONAL_LAYERS.map((l) => [l.id, l]));
    expect(byId.skiResorts?.season?.months).toEqual([11, 12, 1, 2, 3]);
    expect(byId.creemeeStands?.season?.months).toEqual([4, 5, 6, 7, 8, 9]);
  });

  it('uses valid, non-duplicated months 1–12 and a label for every season', () => {
    for (const layer of SEASONAL_LAYERS) {
      expect(layer.label).not.toBe('');
      expect(layer.icon).toBeTruthy();
      if (!layer.season) continue;
      expect(layer.season.label).not.toBe('');
      expect(new Set(layer.season.months).size).toBe(layer.season.months.length);
      layer.season.months.forEach((m) => {
        expect(Number.isInteger(m)).toBe(true);
        expect(m).toBeGreaterThanOrEqual(1);
        expect(m).toBeLessThanOrEqual(12);
      });
    }
  });
});

describe('chip seasons', () => {
  it('uses the seasonal layer months for ski and creemee', () => {
    expect(CHIP_SEASONS.skiResorts).toEqual([11, 12, 1, 2, 3]);
    expect(CHIP_SEASONS.creemeeStands).toEqual([4, 5, 6, 7, 8, 9]);
  });

  it('uses valid months 1–12', () => {
    for (const months of Object.values(CHIP_SEASONS)) {
      expect(months.length).toBeGreaterThan(0);
      for (const m of months) expect(m >= 1 && m <= 12 && Number.isInteger(m)).toBe(true);
    }
  });

  it('keeps layers without a season in season all year', () => {
    for (let month = 1; month <= 12; month++) {
      expect(isChipInSeason('weatherStations', month)).toBe(true);
    }
  });

  it('puts ski in season in winter, beaches in summer', () => {
    expect(isChipInSeason('skiResorts', 12)).toBe(true);
    expect(isChipInSeason('skiResorts', 7)).toBe(false);
    expect(isChipInSeason('beachSites', 7)).toBe(true);
    expect(isChipInSeason('beachSites', 12)).toBe(false);
  });
});
