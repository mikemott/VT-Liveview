import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '../../test/msw.js';
import { loadJson } from '../../__fixtures__/load.js';
import { PLOW_URL, createPlowTruckService, parseFixTime, parseVehicles } from '../plowTrucks.js';

const fixture = (): unknown => loadJson<unknown>('vtrans/plow-vehicles.json');

describe('parseFixTime', () => {
  it('reads Vermont wall-clock time in either season', () => {
    expect(parseFixTime('12/17/2026 5:09:11 PM')).toBe('2026-12-17T22:09:11.000Z');
    expect(parseFixTime('10/16/2026 11:58:10 AM')).toBe('2026-10-16T15:58:10.000Z');
    expect(parseFixTime('1/2/2027 12:05:00 AM')).toBe('2027-01-02T05:05:00.000Z');
    expect(parseFixTime('1/2/2027 12:05:00 PM')).toBe('2027-01-02T17:05:00.000Z');
  });

  it('rejects anything else', () => {
    expect(parseFixTime('garbage')).toBeNull();
    expect(parseFixTime(42)).toBeNull();
  });
});

describe('parseVehicles', () => {
  const trucks = parseVehicles(fixture());

  it('keeps trucks with a usable fix, at their newest one', () => {
    expect(trucks.map((t) => t.id)).toEqual(['bE0', 'b6D', 'bXX']);
    expect(trucks[0]).toMatchObject({
      name: '17917',
      heading: 277,
      lat: 44.2602,
      lng: -72.5651,
      reportedAt: '2026-10-16T15:58:10.000Z',
    });
  });

  it('draws the last hour as a trail, oldest first, ending at the truck, without bad fixes', () => {
    const trail = trucks[0]!.trail;
    expect(trail).toHaveLength(6);
    expect(trail[0]).toEqual([-72.5338, 44.257]);
    expect(trail.at(-1)).toEqual([-72.5651, 44.2602]);
  });

  it('falls back to the id for a missing name and to null for a missing heading', () => {
    expect(trucks[2]).toMatchObject({ name: 'bXX', heading: null, trail: [[-72.9726, 43.6105]] });
  });

  it('throws on a body that is not a list', () => {
    expect(() => parseVehicles({ error: 'nope' })).toThrow('not a list');
  });
});

describe('createPlowTruckService', () => {
  let service: ReturnType<typeof createPlowTruckService>;
  beforeEach(() => {
    service = createPlowTruckService('test-agent');
  });
  afterEach(() => service.reset());

  it('fetches at most once a minute', async () => {
    let calls = 0;
    server.use(
      http.get(PLOW_URL, () => {
        calls++;
        return HttpResponse.json(fixture() as never);
      }),
    );
    expect(await service.getTrucks()).toHaveLength(3);
    expect(await service.getTrucks()).toHaveLength(3);
    expect(calls).toBe(1);
  });

  it('throws when VTrans is down and there is nothing cached', async () => {
    server.use(http.get(PLOW_URL, () => new HttpResponse(null, { status: 503 })));
    await expect(service.getTrucks()).rejects.toThrow('HTTP 503');
  });
});
