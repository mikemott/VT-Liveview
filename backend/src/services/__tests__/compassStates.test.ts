import { describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '../../test/msw.js';
import { loadText } from '../../__fixtures__/load.js';
import { fetchC2C, type CompassNetwork } from '../c2c.js';
import { createTrafficCameraService, parseCameraList } from '../trafficCameras.js';
import { createRoadWeatherService, parseEssData, parseNhEssTime } from '../roadWeather.js';
import { createHighwaySignService, parseDmsData } from '../highwaySigns.js';

const C2C = 'https://nec-por.ne-compass.com/NEC.XmlDataPortal/api/c2c';
const at = Date.parse('2026-12-30T15:05:00Z');
const nhCamera =
  '<root><cctvStatus id="shared"><name>Portsmouth</name><lat>43071800</lat><lon>-70762600</lon><status>Device Online</status></cctvStatus></root>';
const vtCamera =
  '<root><cctvStatus id="shared"><name>Berlin VT</name><lat>44212320</lat><lon>-72583380</lon><status>Device Online</status></cctvStatus></root>';
const nhStation =
  '<root><ess id="nh"><name>Portsmouth</name><lat>43071800</lat><lon>-70762600</lon><status>Device Online</status><timestamp>2026-12-30T14:59:00-05:00</timestamp></ess></root>';
const nhSign =
  '<root><dms id="nh"><name>Portsmouth</name><lat>43071800</lat><lon>-70762600</lon><status>Device Online</status><message>USE CAUTION</message><lastMessageTimestamp>2026-12-30T10:00:00</lastMessageTimestamp></dms></root>';

describe('Compass state isolation', () => {
  it('defaults to Vermont and rejects unsupported networks before making a request', async () => {
    let calls = 0;
    server.use(
      http.get(C2C, ({ request }) => {
        calls++;
        expect(new URL(request.url).searchParams.get('networks')).toBe('Vermont');
        return HttpResponse.text('<root/>');
      }),
    );
    await fetchC2C('essData', 'test');
    await expect(fetchC2C('essData', 'test', 'Unknown' as CompassNetwork)).rejects.toThrow(
      'Unsupported Compass network',
    );
    expect(calls).toBe(1);
    expect(() => createRoadWeatherService('test', 'Unknown' as CompassNetwork)).toThrow(
      'Unsupported Compass network',
    );
  });

  it('keeps eastern NH cameras, sensors and signs only when explicitly configured', () => {
    expect(parseCameraList(nhCamera)).toEqual([]);
    expect(parseCameraList(nhCamera, 'NewHampshire')[0]?.name).toBe('Portsmouth');
    expect(parseEssData(nhStation, at)).toEqual([]);
    expect(parseEssData(nhStation, at, 'NewHampshire')[0]?.observedAt).toBeNull();
    expect(parseDmsData(nhSign)).toEqual([]);
    expect(parseDmsData(nhSign, 'NewHampshire')[0]?.postedAt).toBeNull();
  });

  it('rejects impossible coordinates and avoids guessing ambiguous NH observation times', () => {
    const bad = nhCamera.replace('43071800', '0').replace('-70762600', '0');
    expect(parseCameraList(bad, 'NewHampshire')).toEqual([]);
    expect(parseNhEssTime('2026-12-30T14:59:00-05:00', at)).toBeNull();
    expect(parseNhEssTime('2026-12-30T14:59:00', at)).toBeNull();
    expect(parseNhEssTime('2026-12-30T14:59:00Z', at)).toBe('2026-12-30T14:59:00.000Z');
  });

  it('keeps per-state camera service caches independent even when IDs collide', async () => {
    const calls: string[] = [];
    server.use(
      http.get(C2C, ({ request }) => {
        const network = new URL(request.url).searchParams.get('networks')!;
        calls.push(network);
        return HttpResponse.text(network === 'Vermont' ? vtCamera : nhCamera);
      }),
    );
    const vt = createTrafficCameraService('test');
    const nh = createTrafficCameraService('test', Date.now, {}, 'NewHampshire');
    expect((await vt.getCameras())[0]?.name).toBe('Berlin VT');
    expect((await nh.getCameras())[0]?.name).toBe('Portsmouth');
    await Promise.all([vt.getCameras(), nh.getCameras()]);
    expect(calls).toEqual(['Vermont', 'NewHampshire']);
  });

  it('does not collect NH camera history while retaining current snapshots', async () => {
    let calls = 0;
    server.use(
      http.get(C2C, ({ request }) => {
        calls++;
        expect(new URL(request.url).searchParams.get('networks')).toBe('NewHampshire');
        return HttpResponse.text(loadText('c2c/cctvSnapshot.xml'));
      }),
    );
    const nh = createTrafficCameraService('test', Date.now, {}, 'NewHampshire');
    expect(await nh.captureHistoryNow()).toBe(0);
    expect(await nh.getHistory('I-89 SB BERLIN')).toEqual([]);
    expect(calls).toBe(0);
    expect(await nh.getSnapshot('I-89 SB BERLIN')).not.toBeNull();
    expect(nh.historyStats()).toEqual({ cameras: 0, frames: 0, bytes: 0 });
    expect(nh.getHistoryFrame('I-89 SB BERLIN', '1')).toBeNull();
  });

  it('requests NH road weather and signs from the NH network', async () => {
    const types: string[] = [];
    server.use(
      http.get(C2C, ({ request }) => {
        const url = new URL(request.url);
        expect(url.searchParams.get('networks')).toBe('NewHampshire');
        const type = url.searchParams.get('dataTypes')!;
        types.push(type);
        return HttpResponse.text(type === 'essData' ? nhStation : nhSign);
      }),
    );
    expect(await createRoadWeatherService('test', 'NewHampshire').getStations()).toHaveLength(1);
    expect(await createHighwaySignService('test', 'NewHampshire').getSigns()).toHaveLength(1);
    expect(types).toEqual(['essData', 'dmsData']);
  });
});
