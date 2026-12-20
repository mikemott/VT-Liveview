/**
 * VT 511 incidents and lane closures as JSON, parsed on the server.
 *
 * The map parses the same XML in the browser (src/services/vt511Api.ts), with
 * DOMParser. Cloudflare's runtime has no XML parser, so the search pages
 * (functions/) read this instead. The output matches the browser parser field
 * for field (VT511ParsedIncident), so both feed the same utils.
 */
import { decodeXml, tag } from './c2c.js';

export type EventType = 'ACCIDENT' | 'CONSTRUCTION' | 'CLOSURE' | 'FLOODING' | 'HAZARD';
export type EventSeverity = 'MINOR' | 'MODERATE' | 'MAJOR' | 'CRITICAL';

export interface Vt511Event {
  id: string;
  type: EventType;
  title: string;
  description: string;
  location: { lat: number; lng: number };
  geometry: { type: 'LineString'; coordinates: [number, number][] } | null;
  severity: EventSeverity;
  startTime: string | null;
  endTime: null;
  source: 'VT 511';
  roadName: string;
  affectedLanes: string | null;
  roadRestrictions?: { weight: string | null; width: string | null };
  hasSchedule?: boolean;
}

/** The first <name>…</name> (or <name/>) block, with its attributes */
function block(xml: string, name: string): { attrs: string; body: string } | null {
  const m = new RegExp(`<${name}(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</${name}>)`).exec(xml);
  return m ? { attrs: m[1] ?? '', body: m[2] ?? '' } : null;
}

function blocks(xml: string, name: string): { attrs: string; body: string }[] {
  const re = new RegExp(`<${name}(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</${name}>)`, 'g');
  return [...xml.matchAll(re)].map((m) => ({ attrs: m[1] ?? '', body: m[2] ?? '' }));
}

function attr(attrs: string, name: string): string | null {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(attrs);
  return m?.[1] !== undefined ? decodeXml(m[1]) : null;
}

/** Microdegrees to degrees; like parseFloat, junk reads as 0 */
function degrees(value: string | null): number {
  const n = value === null ? NaN : parseFloat(value);
  return Number.isNaN(n) ? 0 : n / 1e6;
}

function routeGeometry(body: string): Vt511Event['geometry'] {
  const start = block(body, 'startLocation');
  const end = block(body, 'endLocation');
  if (!start || !end) return null;
  const coords: [number, number][] = [];
  const push = (b: string): void => {
    const lat = tag(b, 'lat');
    const lon = tag(b, 'lon');
    if (lat && lon) coords.push([degrees(lon), degrees(lat)]);
  };
  push(start.body);
  const mids = block(body, 'midpoints');
  if (mids) {
    blocks(mids.body, 'point')
      .map((p) => ({ p, order: parseInt(tag(p.body, 'order') ?? '0', 10) || 0 }))
      .sort((a, b) => a.order - b.order)
      .forEach(({ p }) => push(p.body));
  }
  push(end.body);
  return coords.length < 2 ? null : { type: 'LineString', coordinates: coords };
}

function eventType(body: string): EventType {
  const t = block(body, 'type');
  if (!t) return 'HAZARD';
  const names = [...t.attrs.matchAll(/\s([A-Za-z]+)=/g)].map((m) => m[1]);
  for (const n of names) {
    if (n === 'Construction' || n === 'RoadWork') return 'CONSTRUCTION';
    if (n === 'BridgeOut' || n === 'BridgeMaintenance') return 'CLOSURE';
    if (n === 'Accident') return 'ACCIDENT';
  }
  return 'HAZARD';
}

const SEVERITY: Record<string, EventSeverity> = { Low: 'MINOR', Medium: 'MODERATE', High: 'MAJOR' };
const severity = (value: string | null): EventSeverity => (value && SEVERITY[value]) || 'MINOR';

function roadName(body: string): string {
  const start = block(body, 'startLocation')?.body ?? '';
  return `${tag(start, 'roadway') ?? 'Unknown Road'} in ${tag(start, 'city') ?? 'Unknown City'}`;
}

function location(body: string): { lat: number; lng: number } {
  const start = block(body, 'startLocation')?.body ?? '';
  return { lat: degrees(tag(start, 'lat')), lng: degrees(tag(start, 'lon')) };
}

export function parseIncidentData(xml: string): Vt511Event[] {
  return blocks(xml, 'incident').map(({ attrs, body }) => {
    const desc = tag(body, 'desc') ?? '';
    const restrictions = block(body, 'roadRestrictions')?.body ?? '';
    return {
      id: `vt511-incident-${attr(attrs, 'id') ?? Date.now()}`,
      type: eventType(body),
      title: desc.split('.')[0] || 'Traffic Incident',
      description: desc,
      location: location(body),
      geometry: routeGeometry(body),
      severity: severity(tag(body, 'severity')),
      startTime: tag(body, 'createdTimestamp'),
      endTime: null,
      source: 'VT 511',
      roadName: roadName(body),
      affectedLanes: tag(body, 'affectedLanesDescription'),
      roadRestrictions: { weight: tag(restrictions, 'weight'), width: tag(restrictions, 'width') },
    };
  });
}

export function parseLaneClosureData(xml: string): Vt511Event[] {
  return blocks(xml, 'laneClosure').map(({ attrs, body }) => {
    const desc = tag(body, 'desc') ?? '';
    let title = desc.split('.')[0] || 'Construction';
    if (title.length > 100) title = `${title.substring(0, 97)}...`;
    return {
      id: `vt511-closure-${attr(attrs, 'id') ?? Date.now()}`,
      type: 'CONSTRUCTION',
      title,
      description: desc,
      location: location(body),
      geometry: routeGeometry(body),
      severity: severity(tag(body, 'severity')),
      startTime: tag(body, 'createdTimestamp'),
      endTime: null,
      source: 'VT 511',
      roadName: roadName(body),
      affectedLanes: tag(body, 'affectedLanesDescription'),
      hasSchedule: desc.includes('AM') || desc.includes('PM'),
    };
  });
}
