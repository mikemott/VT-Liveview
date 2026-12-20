/**
 * Mirrors src/services/__tests__/vt511Api.test.ts: the server parser must give
 * the search pages exactly what the browser parser gives the map.
 */
import { describe, expect, it, vi } from 'vitest';
import { loadText } from '../../__fixtures__/load.js';
import { parseIncidentData, parseLaneClosureData, type Vt511Event } from '../vt511Events.js';

const incidents = parseIncidentData(loadText('vt511/incidents.xml'));
const closures = parseLaneClosureData(loadText('vt511/closures.xml'));
const byId = (list: Vt511Event[], id: string): Vt511Event => {
  const found = list.find((e) => e.id === id);
  if (!found) throw new Error(`no ${id}`);
  return found;
};

describe('parseIncidentData', () => {
  it('parses every <incident> element', () => {
    expect(incidents.map((i) => i.id)).toEqual([
      'vt511-incident-1001',
      'vt511-incident-1002',
      'vt511-incident-1003',
      'vt511-incident-1004',
    ]);
    incidents.forEach((i) => expect(i.source).toBe('VT 511'));
  });

  it('maps a fully populated incident', () => {
    const crash = byId(incidents, 'vt511-incident-1001');
    expect(crash).toMatchObject({
      type: 'ACCIDENT',
      title: 'Crash on I-89 northbound',
      description: 'Crash on I-89 northbound. Right lane blocked.',
      severity: 'MAJOR',
      startTime: '2026-10-16T12:00:00-04:00',
      endTime: null,
      roadName: 'I-89 in Montpelier',
      affectedLanes: 'Right lane',
      roadRestrictions: { weight: '10 tons', width: '12 ft' },
    });
    expect(crash.location.lat).toBeCloseTo(44.2601, 6);
    expect(crash.location.lng).toBeCloseTo(-72.5754, 6);
  });

  it('builds a LineString of start, midpoints sorted by <order>, then end', () => {
    const coords = byId(incidents, 'vt511-incident-1001').geometry?.coordinates ?? [];
    expect(coords.map(([lng, lat]) => [+lng.toFixed(2), +lat.toFixed(2)])).toEqual([
      [-72.58, 44.26],
      [-72.54, 44.28],
      [-72.52, 44.29],
      [-72.5, 44.3],
    ]);
  });

  it('maps type attributes and severities, with HAZARD/MINOR fallbacks', () => {
    const paving = byId(incidents, 'vt511-incident-1002');
    expect(paving).toMatchObject({
      type: 'CONSTRUCTION',
      severity: 'MODERATE',
      title: 'Paving operations',
      geometry: null,
      startTime: null,
    });
    const bridge = byId(incidents, 'vt511-incident-1003');
    expect(bridge).toMatchObject({
      type: 'CLOSURE',
      severity: 'MINOR',
      roadName: 'Unknown Road in Unknown City',
    });
  });

  it('gives an incident with no description a default title and zero location', () => {
    expect(byId(incidents, 'vt511-incident-1004')).toMatchObject({
      type: 'HAZARD',
      title: 'Traffic Incident',
      description: '',
      location: { lat: 0, lng: 0 },
      roadRestrictions: { weight: null, width: null },
    });
  });

  it('defaults to HAZARD with no <type> and reads junk coordinates as 0', () => {
    vi.spyOn(Date, 'now').mockReturnValueOnce(1234);
    const [ice] = parseIncidentData(
      '<incidents><incident><desc>Ice</desc><startLocation><lat>abc</lat><lon>-72000000</lon></startLocation></incident></incidents>',
    );
    expect(ice).toMatchObject({
      id: 'vt511-incident-1234',
      type: 'HAZARD',
      location: { lat: 0, lng: -72 },
    });
  });

  it('drops a route whose endpoints lack coordinates', () => {
    const [incident] = parseIncidentData(
      '<incidents><incident id="9"><startLocation><roadway>VT-15</roadway></startLocation><endLocation/></incident></incidents>',
    );
    expect(incident?.geometry).toBeNull();
  });

  it('unescapes text and returns [] for an empty feed', () => {
    const [e] = parseIncidentData(
      '<incidents><incident id="5"><desc>Rock &amp; ice on VT-108</desc></incident></incidents>',
    );
    expect(e?.description).toBe('Rock & ice on VT-108');
    expect(parseIncidentData('<incidents/>')).toEqual([]);
  });
});

describe('parseLaneClosureData', () => {
  it('parses lane closures as CONSTRUCTION', () => {
    expect(closures).toHaveLength(2);
    const repair = byId(closures, 'vt511-closure-2001');
    expect(repair).toMatchObject({
      type: 'CONSTRUCTION',
      title: 'Lane closure for bridge joint repair 7:00 AM to 3:00 PM',
      severity: 'MINOR',
      roadName: 'US-4 in Rutland',
      affectedLanes: 'Left lane',
      hasSchedule: true,
      startTime: '2026-10-15T07:00:00-04:00',
    });
    expect(repair.geometry?.coordinates).toHaveLength(2);
  });

  it('truncates titles longer than 100 characters and detects no schedule', () => {
    const shoulder = byId(closures, 'vt511-closure-2002');
    expect(shoulder.title).toHaveLength(100);
    expect(shoulder.title.endsWith('...')).toBe(true);
    expect(shoulder.hasSchedule).toBe(false);
    expect(shoulder.geometry).toBeNull();
  });

  it('uses a default title when the description is empty', () => {
    const [closure] = parseLaneClosureData(
      '<laneClosures><laneClosure id="3"><desc/></laneClosure></laneClosures>',
    );
    expect(closure?.title).toBe('Construction');
  });
});
