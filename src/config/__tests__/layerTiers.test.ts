import { describe, expect, it } from 'vitest';
import { LAYER_TIERS, byTier, layerTier } from '../layerTiers';
import { LAYER_STYLES, type LayerStyleKey } from '../layers';

describe('layer tiers', () => {
  it('ranks every layer in the registry', () => {
    for (const key of Object.keys(LAYER_STYLES) as LayerStyleKey[]) {
      expect(LAYER_TIERS[key], key).toBeDefined();
    }
  });

  it('puts weather and road safety first and places last', () => {
    expect(layerTier('weatherStations', 7)).toBe(1);
    expect(layerTier('ACCIDENT', 7)).toBe(1);
    expect(layerTier('trafficCameras', 7)).toBe(2);
    expect(layerTier('riverGauges', 7)).toBe(3);
    expect(layerTier('stargazing', 7)).toBe(4);
  });

  it('moves a place up one tier in its season', () => {
    expect(layerTier('skiResorts', 12)).toBe(3);
    expect(layerTier('skiResorts', 7)).toBe(4);
    expect(layerTier('beachSites', 7)).toBe(3);
    // Only places move: fire danger stays a condition in season
    expect(layerTier('fireDanger', 7)).toBe(3);
  });

  it('sorts by tier and keeps the order within a tier', () => {
    const items = ['c3', 'a1', 'd4', 'b1', 'e3'];
    expect(byTier(items, (s) => Number(s[1]))).toEqual(['a1', 'b1', 'c3', 'e3', 'd4']);
  });
});
