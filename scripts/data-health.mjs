import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const BASE = 'https://vt-liveview-api.fly.dev';
const HOUR = 3_600_000;

function array(value, name, allowEmpty = false) {
  if (!Array.isArray(value) || (!allowEmpty && value.length === 0)) {
    throw new Error(`${name}: missing or empty feed`);
  }
  return value;
}

export function assessObservations(rows, now, maxAge, name) {
  array(rows, name);
  const fresh = rows.filter((row) => {
    const age = now - Date.parse(row.observedAt);
    return Number.isFinite(age) && age >= -5 * 60_000 && age <= maxAge;
  }).length;
  if (fresh / rows.length < 0.5) throw new Error(`${fresh}/${rows.length} observations current`);
  return `${fresh}/${rows.length} observations current`;
}

export function assessCameras(body) {
  const list = array(body.cameras, 'cameras');
  const online = list.filter((camera) => camera.online === true).length;
  const frozen = list.filter((camera) => camera.frozen === true).length;
  const usable = list.filter((camera) => camera.online === true && camera.frozen !== true).length;
  const detail = `${list.length} cameras; ${online} online; ${frozen} frozen; ${usable} available`;
  if (usable / list.length < 0.5) throw new Error(detail);
  return detail;
}

export function assessEvents(body) {
  const events = array(body.events, 'traffic events', true);
  const unavailable = array(body.unavailable, 'unavailable sources', true);
  if (unavailable.length) throw new Error(`Partial outage: ${unavailable.join(', ')}`);
  return `${events.length} events (zero is valid)`;
}

export function assessAlerts(body) {
  if (body.errors?.length) throw new Error('GraphQL returned alert errors');
  const alerts = array(body.data?.mergedAlerts, 'weather alerts', true);
  return `${alerts.length} active alerts (zero is valid)`;
}

export async function runHealthChecks(base = BASE, now = Date.now()) {
  const query = new URLSearchParams({
    query: 'query { mergedAlerts(state: "VT") { id expires } }',
  });
  const checks = [
    [
      'Backend',
      '/health',
      (body) => {
        if (body.status !== 'ok') throw new Error('Backend status not ok');
        return 'Healthy';
      },
    ],
    ['Traffic cameras', '/api/cameras', assessCameras],
    [
      'Road weather',
      '/api/road-weather',
      (body) => assessObservations(body.stations, now, 2 * HOUR, 'road weather'),
    ],
    ['VT 511 reports', '/api/vt511/events', assessEvents],
    [
      'River gauges',
      '/api/rivers',
      (body) => assessObservations(body.gauges, now, 6 * HOUR, 'river gauges'),
    ],
    ['Weather alerts', '/graphql?' + query, assessAlerts],
    [
      'Power outages',
      '/api/power-outages',
      (body) => {
        const utilities = array(body.utilities, 'utilities');
        array(body.towns, 'outage towns', true);
        if (!Number.isFinite(body.summary?.totalCustomersOut))
          throw new Error('Missing outage total');
        const age = now - Date.parse(body.summary.updatedAt);
        if (!Number.isFinite(age) || age > 6 * HOUR) throw new Error('Outage update is stale');
        return `${utilities.length} utilities; ${body.summary.totalCustomersOut} customers reported out`;
      },
    ],
  ];
  return Promise.all(
    checks.map(async ([name, path, assess]) => {
      try {
        const response = await fetch(base + path, {
          signal: AbortSignal.timeout(25_000),
          headers: { 'apollo-require-preflight': 'true' },
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return { name, ok: true, detail: assess(await response.json()) };
      } catch (error) {
        return { name, ok: false, detail: error instanceof Error ? error.message : String(error) };
      }
    }),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const results = await runHealthChecks();
  const lines = [
    '## Production data health',
    '',
    ...results.map(({ name, ok, detail }) => `- ${ok ? 'PASS' : 'FAIL'} — ${name}: ${detail}`),
  ];
  console.log(lines.join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
  if (results.some((result) => !result.ok)) process.exitCode = 1;
}
