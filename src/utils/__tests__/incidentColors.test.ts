/**
 * Tests for incident color mapping and severity logic
 */

import { LAYER_STYLES } from '../../config/layers';
import { describe, it, expect } from 'vitest';
import {
  INCIDENT_COLORS,
  getIncidentColor,
  getIncidentSeverity,
  shouldShowIncident,
} from '../incidentColors';
import type { IncidentType } from '@/types';

describe('INCIDENT_COLORS', () => {
  const incidentTypes: IncidentType[] = [
    'ACCIDENT',
    'CONSTRUCTION',
    'CLOSURE',
    'FLOODING',
    'HAZARD',
  ];

  it.each(incidentTypes)('should have valid hex color for %s type', (type) => {
    const color = INCIDENT_COLORS[type];
    expect(color.primary).toMatch(/^#[0-9A-Fa-f]{6}$/);
    expect(color.background).toMatch(/^#[0-9A-Fa-f]{6,8}$/);
    expect(color.name).toBeTruthy();
  });

  it('should have unique primary colors for each type', () => {
    const primaryColors = incidentTypes.map((type) => INCIDENT_COLORS[type].primary);
    const uniqueColors = new Set(primaryColors);
    expect(uniqueColors.size).toBe(incidentTypes.length);
  });
});

describe('getIncidentColor', () => {
  it('should return correct color for ACCIDENT', () => {
    const color = getIncidentColor('ACCIDENT');
    expect(color.primary).toBe(LAYER_STYLES.ACCIDENT.color);
    expect(color.name).toBe('violet');
  });

  it('should return correct color for CONSTRUCTION', () => {
    const color = getIncidentColor('CONSTRUCTION');
    expect(color.primary).toBe(LAYER_STYLES.CONSTRUCTION.color);
    expect(color.name).toBe('orange');
  });

  it('should return correct color for CLOSURE', () => {
    const color = getIncidentColor('CLOSURE');
    expect(color.primary).toBe(LAYER_STYLES.CLOSURE.color);
    expect(color.name).toBe('red');
  });

  it('should return correct color for FLOODING', () => {
    const color = getIncidentColor('FLOODING');
    expect(color.primary).toBe(LAYER_STYLES.FLOODING.color);
    expect(color.name).toBe('teal');
  });

  it('should return correct color for HAZARD', () => {
    const color = getIncidentColor('HAZARD');
    expect(color.primary).toBe(LAYER_STYLES.HAZARD.color);
    expect(color.name).toBe('amber');
  });

  it('should fallback to HAZARD color for unknown types', () => {
    // @ts-expect-error - Testing invalid type handling
    const color = getIncidentColor('UNKNOWN');
    expect(color).toEqual(INCIDENT_COLORS.HAZARD);
  });
});

describe('getIncidentSeverity', () => {
  it('should return CRITICAL for CLOSURE incidents', () => {
    expect(getIncidentSeverity({ type: 'CLOSURE' })).toBe('CRITICAL');
  });

  it('should return MAJOR for ACCIDENT incidents', () => {
    expect(getIncidentSeverity({ type: 'ACCIDENT' })).toBe('MAJOR');
  });

  it('should return MAJOR for FLOODING incidents', () => {
    expect(getIncidentSeverity({ type: 'FLOODING' })).toBe('MAJOR');
  });

  it('should return MODERATE for CONSTRUCTION incidents', () => {
    expect(getIncidentSeverity({ type: 'CONSTRUCTION' })).toBe('MODERATE');
  });

  it('should return MINOR for HAZARD incidents', () => {
    expect(getIncidentSeverity({ type: 'HAZARD' })).toBe('MINOR');
  });
});

describe('shouldShowIncident: road reports by zoom', () => {
  const partial = {
    type: 'CLOSURE' as const,
    title: 'Bridge work',
    description: 'Right lane closed',
    affectedLanes: 'Right lane closed',
  };
  const full = {
    type: 'CLOSURE' as const,
    title: 'VT 100 closed',
    description: 'Road closed',
    affectedLanes: null,
  };

  it('statewide: collisions, flooding and full closures', () => {
    for (const zoom of [6.5, 7.9]) {
      expect(shouldShowIncident({ type: 'ACCIDENT' }, zoom)).toBe(true);
      expect(shouldShowIncident({ type: 'FLOODING' }, zoom)).toBe(true);
      expect(shouldShowIncident(full, zoom)).toBe(true);
      expect(shouldShowIncident(partial, zoom)).toBe(false);
      expect(shouldShowIncident({ type: 'HAZARD' }, zoom)).toBe(false);
      expect(shouldShowIncident({ type: 'CONSTRUCTION' }, zoom)).toBe(false);
    }
  });

  it('regional (8 to 10): hazards and partial closures join in, not routine work', () => {
    for (const zoom of [8, 9.9]) {
      expect(shouldShowIncident(partial, zoom)).toBe(true);
      expect(shouldShowIncident({ type: 'HAZARD' }, zoom)).toBe(true);
      expect(shouldShowIncident({ type: 'CONSTRUCTION' }, zoom)).toBe(false);
    }
  });

  it('zoomed in (10+): everything', () => {
    const types: IncidentType[] = ['CLOSURE', 'ACCIDENT', 'FLOODING', 'CONSTRUCTION', 'HAZARD'];
    for (const type of types) {
      expect(shouldShowIncident({ type }, 10)).toBe(true);
      expect(shouldShowIncident({ type }, 13)).toBe(true);
    }
  });
});
