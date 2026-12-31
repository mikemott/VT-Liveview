import type { CorridorReport } from './corridors';
import type { DriveReport } from './driveReport';
import { formatDistance, formatDuration } from './driveReport';
import { LIVEVIEW_STATE } from './constants';

export interface ShareContent {
  url: string;
  text: string;
  summary?: string;
}

export function conditionsSummary(
  name: string,
  report: DriveReport | CorridorReport,
  now = new Date(),
): string {
  const checked = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(now);
  const route = 'route' in report ? report.route : null;
  const lines = [
    `${name} — ${LIVEVIEW_STATE} LiveView`,
    `Checked ${checked}`,
    ...(route
      ? [
          `${formatDistance(route.distanceMi)} · Estimated drive ${formatDuration(route.durationSec)}`,
        ]
      : []),
    `Reported conditions: ${report.status.headline}`,
    ...report.status.reasons.filter((reason) => reason !== report.status.headline).slice(0, 2),
    `${report.incidents.length} traffic reports · ${report.alerts.length} weather alerts · ${report.cameras.length} camera sites in report`,
    ...(report.unavailable.length
      ? [`Some data unavailable: ${report.unavailable.join(', ')}`]
      : []),
    'Conditions can change quickly. Check the live report before traveling.',
  ];
  return lines.join('\n');
}
