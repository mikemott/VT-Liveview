import { afterEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import sharp from 'sharp';
import { server } from '../../test/msw.js';
import { loadText } from '../../__fixtures__/load.js';
import {
  createTrafficCameraService,
  parseCameraList,
  parseSnapshotTime,
  parseSnapshots,
} from '../trafficCameras.js';

const C2C = 'https://nec-por.ne-compass.com/NEC.XmlDataPortal/api/c2c';
const statusXml = loadText('c2c/cctvStatus.xml');
const snapshotXml = loadText('c2c/cctvSnapshot.xml');

describe('parseCameraList', () => {
  it('reads cameras, decodes entities, converts microdegrees and drops bad coordinates', () => {
    expect(parseCameraList(statusXml)).toEqual([
      {
        id: 'I-89 SB BERLIN',
        name: 'I-89 SB Berlin',
        lat: 44.21232,
        lng: -72.58338,
        roadway: 'I-89',
        direction: 'South',
        online: true,
      },
      {
        id: 'VT-108 SMUGGLERS & NOTCH',
        name: 'VT-108 Smugglers & Notch',
        lat: 44.558,
        lng: -72.794,
        roadway: 'VT-108',
        direction: 'North',
        online: false,
      },
    ]);
  });
});

describe('parseSnapshots', () => {
  it('keeps only real JPEGs, keyed by camera id, with a UTC timestamp', () => {
    const snaps = parseSnapshots(snapshotXml);
    expect([...snaps.keys()]).toEqual(['I-89 SB BERLIN']);
    const snap = snaps.get('I-89 SB BERLIN')!;
    expect(snap.jpeg.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
    expect(snap.jpeg.length).toBe(3222);
    // 14:19 Eastern (EDT, UTC-4)
    expect(snap.takenAt).toBe('2026-10-24T18:19:36.000Z');
  });

  it('reads the timestamp as Eastern time, across daylight saving', () => {
    expect(parseSnapshotTime('2026:07:04:12:00:00')).toBe('2026-07-04T16:00:00.000Z'); // EDT
    expect(parseSnapshotTime('2026:01:02:03:04:05')).toBe('2026-01-02T08:04:05.000Z'); // EST
    // DST ended 2026-11-01 at 2:00 EDT → 1:00 EST
    expect(parseSnapshotTime('2026:11:01:03:30:00')).toBe('2026-11-01T08:30:00.000Z');
    expect(parseSnapshotTime('yesterday')).toBeNull();
    expect(parseSnapshotTime(null)).toBeNull();
  });
});

describe('createTrafficCameraService', () => {
  afterEach(() => vi.useRealTimers());

  it('fetches snapshots lazily, once for concurrent requests, and caches them', async () => {
    let snapshotCalls = 0;
    server.use(
      http.get(C2C, ({ request }) => {
        const type = new URL(request.url).searchParams.get('dataTypes');
        if (type === 'cctvSnapshotData') snapshotCalls++;
        return HttpResponse.text(type === 'cctvStatusData' ? statusXml : snapshotXml);
      }),
    );
    const service = createTrafficCameraService('test-agent');

    expect(await service.getCameras()).toHaveLength(2);
    expect(snapshotCalls).toBe(0); // listing cameras never pulls the 17 MB feed

    const [a, b] = await Promise.all([
      service.getSnapshot('I-89 SB BERLIN'),
      service.getSnapshot('VT-108 SMUGGLERS & NOTCH'),
    ]);
    expect(a?.jpeg.length).toBe(3222);
    expect(b).toBeNull();
    expect(snapshotCalls).toBe(1);

    await service.getSnapshot('I-89 SB BERLIN');
    expect(snapshotCalls).toBe(1); // cached
  });

  it('serves the last good snapshot when a refresh fails, then backs off', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    let fail = false;
    let calls = 0;
    server.use(
      http.get(C2C, () => {
        calls++;
        return fail ? new HttpResponse(null, { status: 503 }) : HttpResponse.text(snapshotXml);
      }),
    );
    const service = createTrafficCameraService('test-agent');
    expect(await service.getSnapshot('I-89 SB BERLIN')).not.toBeNull();

    fail = true;
    vi.setSystemTime(Date.now() + 5 * 60 * 1000); // past the 2-minute TTL
    expect(await service.getSnapshot('I-89 SB BERLIN')).not.toBeNull();
    expect(calls).toBe(2);

    // Within the 30 s back-off: stale value, no new upstream attempt
    vi.setSystemTime(Date.now() + 10_000);
    expect(await service.getSnapshot('I-89 SB BERLIN')).not.toBeNull();
    expect(calls).toBe(2);

    // After it: retried
    vi.setSystemTime(Date.now() + 30_000);
    expect(await service.getSnapshot('I-89 SB BERLIN')).not.toBeNull();
    expect(calls).toBe(3);
  });

  it('detects frozen road scenes despite new timestamp overlays, then recovers', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const baseMs = Date.parse('2026-10-24T18:00:00Z');
    vi.setSystemTime(baseMs);
    const makeSnapshot = async (
      time: string,
      overlay: number,
      changed = false,
    ): Promise<string> => {
      const width = 192;
      const height = 160;
      const data = Buffer.alloc(width * height * 4);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const shade =
            y < 16 || y >= height - 16
              ? overlay
              : changed && x > 60 && x < 110 && y > 50 && y < 90
                ? 240
                : (x * 13 + y * 7) % 160;
          const i = (y * width + x) * 4;
          data.set([shade, shade, shade, 255], i);
        }
      }
      const image = await sharp(data, { raw: { width, height, channels: 4 } })
        .jpeg({ quality: 85 })
        .toBuffer();
      return `<root><cctvSnapshot id="I-89 SB BERLIN"><fileType>JPG</fileType><timestamp>${time}</timestamp><snippet>${image.toString('base64')}</snippet></cctvSnapshot></root>`;
    };

    let current = await makeSnapshot('2026:10:24:14:00:00', 10);
    server.use(
      http.get(C2C, ({ request }) =>
        HttpResponse.text(
          new URL(request.url).searchParams.get('dataTypes') === 'cctvStatusData'
            ? statusXml
            : current,
        ),
      ),
    );
    const service = createTrafficCameraService('test-agent');
    const id = 'I-89 SB BERLIN';
    expect((await service.getSnapshot(id))?.frozen).toBe(false);
    vi.setSystemTime(baseMs + 10 * 60_000);
    current = await makeSnapshot('2026:10:24:14:10:00', 200);
    expect((await service.getSnapshot(id))?.frozen).toBe(false);
    vi.setSystemTime(baseMs + 15 * 60_000);
    current = await makeSnapshot('2026:10:24:14:15:00', 80);
    expect((await service.getSnapshot(id))?.frozen).toBe(true);
    expect((await service.getCameras())[0]?.frozen).toBe(true);
    expect(await service.getHistory(id)).toHaveLength(1);

    vi.setSystemTime(baseMs + 18 * 60_000);
    current = await makeSnapshot('2026:10:24:14:18:00', 30, true);
    expect((await service.getSnapshot(id))?.frozen).toBe(false);
    expect((await service.getCameras())[0]?.frozen).not.toBe(true);
    expect(await service.getHistory(id)).toHaveLength(2);
  });

  it('rejects when the first fetch fails', async () => {
    server.use(http.get(C2C, () => new HttpResponse(null, { status: 502 })));
    await expect(createTrafficCameraService('t').getCameras()).rejects.toThrow('HTTP 502');
  });

  it('records rolling snapshot history spaced by minGapMs, deduplicates identical JPEGs, and enforces maxFrames & maxBytes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const baseMs = Date.parse('2026-10-24T18:00:00Z');
    vi.setSystemTime(baseMs);

    // Helper to build a valid JPEG buffer of a given length with distinct byte content
    const makeSnapshotXml = (ts: string, fillByte: number, extraBytes = 0): string => {
      const buf = Buffer.alloc(1200 + extraBytes, fillByte);
      buf[0] = 0xff;
      buf[1] = 0xd8;
      return `<?xml version="1.0"?><root><cctvSnapshot id="CAM1"><fileType>JPG</fileType><timestamp>${ts}</timestamp><snippet>${buf.toString('base64')}</snippet></cctvSnapshot></root>`;
    };

    let currentXml = makeSnapshotXml('2026:10:24:14:00:00', 0x11);
    server.use(http.get(C2C, () => HttpResponse.text(currentXml)));

    const service = createTrafficCameraService('test-agent', () => Date.now(), {
      maxFrames: 3,
      minGapMs: 10 * 60 * 1000,
      maxBytes: 2500, // fits at most 2 frames of 1200 bytes
    });

    // Frame 1 at 14:00 EDT
    await service.captureHistoryNow();
    expect(await service.getHistory('CAM1')).toHaveLength(1);

    // 5 minutes later (under minGapMs): ignored
    vi.setSystemTime(baseMs + 5 * 60 * 1000);
    currentXml = makeSnapshotXml('2026:10:24:14:05:00', 0x22);
    await service.captureHistoryNow();
    expect(await service.getHistory('CAM1')).toHaveLength(1);

    // 15 minutes later with IDENTICAL JPEG bytes: ignored (frozen camera)
    vi.setSystemTime(baseMs + 15 * 60 * 1000);
    currentXml = makeSnapshotXml('2026:10:24:14:15:00', 0x11);
    await service.captureHistoryNow();
    expect(await service.getHistory('CAM1')).toHaveLength(1);

    // 15 minutes later with NEW JPEG bytes: recorded (2 frames, 2400 bytes <= 2500)
    vi.setSystemTime(baseMs + 18 * 60 * 1000);
    currentXml = makeSnapshotXml('2026:10:24:14:18:00', 0x33);
    await service.captureHistoryNow();
    const two = await service.getHistory('CAM1');
    expect(two).toHaveLength(2);
    expect(service.getHistoryFrame('CAM1', two[0]!.frameId)?.jpeg[10]).toBe(0x11);
    expect(service.getHistoryFrame('CAM1', two[1]!.frameId)?.jpeg[10]).toBe(0x33);

    // 35 minutes later with 3rd frame: exceeds maxBytes (2500), so oldest frame is evicted
    vi.setSystemTime(baseMs + 35 * 60 * 1000);
    currentXml = makeSnapshotXml('2026:10:24:14:35:00', 0x44);
    await service.captureHistoryNow();
    const afterEvict = await service.getHistory('CAM1');
    expect(afterEvict).toHaveLength(2);
    expect(service.historyStats().bytes).toBeLessThanOrEqual(2500);
    expect(service.getHistoryFrame('CAM1', two[0]!.frameId)).toBeNull();
    expect(service.getHistoryFrame('CAM1', afterEvict[1]!.frameId)?.jpeg[10]).toBe(0x44);
  });
});
