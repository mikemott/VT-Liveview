import { describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '../../test/msw.js';
import { loadText } from '../../__fixtures__/load.js';
import {
  createHighwaySignService,
  parseDmsData,
  parseMulti,
  parsePostedAt,
} from '../highwaySigns.js';

const C2C = 'https://nec-por.ne-compass.com/NEC.XmlDataPortal/api/c2c';
const dmsXml = loadText('c2c/dmsData.xml');

describe('parseMulti', () => {
  it('splits NTCIP MULTI pages and lines and drops layout tags', () => {
    expect(
      parseMulti('[pt30o0][jl3][jp2]-TRUCKS-[nl]VT RT 9[nl]WEST[np]CHAIN[nl]UP[nl]REQUIRED'),
    ).toEqual([
      ['-TRUCKS-', 'VT RT 9', 'WEST'],
      ['CHAIN', 'UP', 'REQUIRED'],
    ]);
  });
  it('trims padding and accepts line spacing tags like [nl2]', () => {
    expect(parseMulti('[jl3]I-89 SB [nl2]CLOSED[NP][jl3]SEEK [nl]ALT ')).toEqual([
      ['I-89 SB', 'CLOSED'],
      ['SEEK', 'ALT'],
    ]);
  });
  it('treats tags-only and empty pages as blank', () => {
    expect(parseMulti('[pt27o7][jl3]')).toEqual([]);
    expect(parseMulti('')).toEqual([]);
    expect(parseMulti('[jl3]USE CAUTION[np][jl3]')).toEqual([['USE CAUTION']]);
  });
});

describe('parsePostedAt', () => {
  it('reads the digits as Vermont time', () => {
    expect(parsePostedAt('2026-12-16T17:36:44')).toBe('2026-12-16T22:36:44.000Z'); // EST
    expect(parsePostedAt('2026-07-04T09:00:00')).toBe('2026-07-04T13:00:00.000Z'); // EDT
  });
  it('rejects junk', () => {
    expect(parsePostedAt(null)).toBeNull();
    expect(parsePostedAt('soon')).toBeNull();
  });
});

describe('parseDmsData', () => {
  const signs = parseDmsData(dmsXml);

  it('keeps online signs that show a message (no blank or offline signs)', () => {
    expect(signs.map((s) => s.name)).toEqual([
      'I-91 NB MM 0 - Guilford',
      'I-89 NB MM 81.3 - Williston',
      'I-89 SB MM 47.4 - Berlin',
    ]);
  });

  it('converts coordinates, message and time', () => {
    expect(signs[2]).toEqual({
      id: 'I-89 SB MM 47.4 BERLIN - 19638',
      name: 'I-89 SB MM 47.4 - Berlin',
      lat: expect.closeTo(44.2, 1) as number,
      lng: expect.closeTo(-72.6, 1) as number,
      roadway: 'I-89',
      direction: 'South',
      pages: [
        ['I-89 SB', 'CLOSED', 'EXIT 5'],
        ['SEEK', 'ALT', 'ROUTE'],
      ],
      postedAt: '2026-12-16T22:46:48.000Z',
    });
  });
});

describe('createHighwaySignService', () => {
  it('fetches dmsData once per TTL', async () => {
    let calls = 0;
    server.use(
      http.get(C2C, ({ request }) => {
        calls++;
        expect(new URL(request.url).searchParams.get('dataTypes')).toBe('dmsData');
        return HttpResponse.text(dmsXml);
      }),
    );
    const service = createHighwaySignService('test-agent');
    expect(await service.getSigns()).toHaveLength(3);
    expect(await service.getSigns()).toHaveLength(3);
    expect(calls).toBe(1);
  });
});
