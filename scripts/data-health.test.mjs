import test from 'node:test';
import assert from 'node:assert/strict';
import { assessAlerts, assessCameras, assessEvents, assessObservations } from './data-health.mjs';

test('empty traffic and alert feeds are valid; partial or missing feeds are not', () => {
  assert.match(assessEvents({ events: [], unavailable: [] }), /0 events/);
  assert.throws(() => assessEvents({ events: [], unavailable: ['incidents'] }), /Partial outage/);
  assert.match(assessAlerts({ data: { mergedAlerts: [] } }), /0 active alerts/);
  assert.throws(() => assessAlerts({ errors: [{ message: 'failed' }] }));
});

test('individual offline or frozen cameras do not fail the statewide check', () => {
  assert.match(
    assessCameras({ cameras: [{ online: true }, { online: true, frozen: true }] }),
    /1 frozen/,
  );
  assert.throws(() => assessCameras({ cameras: [{ online: true, frozen: true }] }));
  assert.throws(() => assessCameras({ cameras: [] }));
});

test('majority stale or missing observations fail; some stale sensors are tolerated', () => {
  const now = Date.parse('2026-12-30T12:00:00Z');
  const current = { observedAt: '2026-12-30T11:00:00Z' };
  assert.match(assessObservations([current, { observedAt: null }], now, 7_200_000, 'road'), /1\/2/);
  assert.throws(() =>
    assessObservations([{ observedAt: '2026-12-29T12:00:00Z' }], now, 7_200_000, 'road'),
  );
});
