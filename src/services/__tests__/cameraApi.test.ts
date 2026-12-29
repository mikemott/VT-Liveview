import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '../../test/msw';
import {
  cameraHistoryFrameUrl,
  cameraSnapshotUrl,
  fetchCameraHistory,
  fetchCameraImage,
  fetchCameraLocation,
  fetchCameras,
} from '../cameraApi';

const BACKEND = 'http://localhost:4000';

describe('cameraApi', () => {
  it('builds encoded snapshot and history frame URLs', () => {
    expect(cameraSnapshotUrl('I-89 SB BERLIN')).toBe(
      `${BACKEND}/api/cameras/I-89%20SB%20BERLIN/snapshot.jpg`,
    );
    expect(cameraSnapshotUrl('I-89 SB BERLIN', 12345)).toBe(
      `${BACKEND}/api/cameras/I-89%20SB%20BERLIN/snapshot.jpg?t=12345`,
    );
    expect(cameraHistoryFrameUrl('I-89 SB BERLIN', '9901')).toBe(
      `${BACKEND}/api/cameras/I-89%20SB%20BERLIN/history/9901.jpg`,
    );
  });

  it('fetches camera lists, locations, and time-lapse history', async () => {
    server.use(
      http.get(`${BACKEND}/api/cameras`, () =>
        HttpResponse.json({
          cameras: [
            {
              id: 'I-89 SB BERLIN',
              name: 'I-89 SB Berlin',
              lat: 44.21,
              lng: -72.58,
              roadway: 'I-89',
              direction: 'South',
              online: true,
            },
          ],
        }),
      ),
      http.get(`${BACKEND}/api/cameras/:id/location`, () =>
        HttpResponse.json({
          location: {
            town: 'Berlin',
            county: 'Washington',
            milepost: 50.1,
            nearestExit: null,
            streetName: null,
            addressBlock: null,
            speedLimitMph: 65,
          },
        }),
      ),
      http.get(`${BACKEND}/api/cameras/:id/history`, () =>
        HttpResponse.json({
          frames: [
            { frameId: '1001', takenAt: '2026-10-24T17:30:00Z' },
            { frameId: '1002', takenAt: '2026-10-24T18:00:00Z' },
          ],
        }),
      ),
    );

    const list = await fetchCameras();
    expect(list).toHaveLength(1);
    expect(list[0]?.id).toBe('I-89 SB BERLIN');

    const loc = await fetchCameraLocation('I-89 SB BERLIN');
    expect(loc.town).toBe('Berlin');

    const frames = await fetchCameraHistory('I-89 SB BERLIN');
    expect(frames).toHaveLength(2);
    expect(frames[0]?.frameId).toBe('1001');
  });

  it('returns an empty history list on non-OK responses and throws on failed list/location fetches', async () => {
    server.use(
      http.get(`${BACKEND}/api/cameras`, () => new HttpResponse(null, { status: 502 })),
      http.get(
        `${BACKEND}/api/cameras/:id/location`,
        () => new HttpResponse(null, { status: 502 }),
      ),
      http.get(`${BACKEND}/api/cameras/:id/history`, () => new HttpResponse(null, { status: 502 })),
    );

    await expect(fetchCameras()).rejects.toThrow('HTTP 502');
    await expect(fetchCameraLocation('I-89 SB BERLIN')).rejects.toThrow('HTTP 502');
    expect(await fetchCameraHistory('I-89 SB BERLIN')).toEqual([]);
  });

  it('fetches camera snapshots with Last-Modified timestamp, returns null on 404, and throws on 502', async () => {
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:cam-1');
    server.use(
      http.get(
        `${BACKEND}/api/cameras/:id/snapshot.jpg`,
        () =>
          new HttpResponse(new Uint8Array([0xff, 0xd8, 0xff]), {
            status: 200,
            headers: {
              'content-type': 'image/jpeg',
              'last-modified': 'Sat, 24 Oct 2026 18:19:36 GMT',
              'X-Camera-Frozen': 'true',
            },
          }),
      ),
    );

    const img = await fetchCameraImage('I-89 SB BERLIN');
    expect(img?.url).toBe('blob:cam-1');
    expect(img?.takenAt?.toISOString()).toBe('2026-10-24T18:19:36.000Z');
    expect(img?.frozen).toBe(true);
    createUrlSpy.mockRestore();

    server.use(
      http.get(
        `${BACKEND}/api/cameras/:id/snapshot.jpg`,
        () => new HttpResponse(null, { status: 404 }),
      ),
    );
    expect(await fetchCameraImage('I-89 SB BERLIN')).toBeNull();

    server.use(
      http.get(
        `${BACKEND}/api/cameras/:id/snapshot.jpg`,
        () => new HttpResponse(null, { status: 502 }),
      ),
    );
    await expect(fetchCameraImage('I-89 SB BERLIN')).rejects.toThrow('HTTP 502');
  });
});
