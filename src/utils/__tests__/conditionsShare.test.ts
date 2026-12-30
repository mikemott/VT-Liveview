import { describe, expect, it } from 'vitest';
import { conditionsSummary } from '../conditionsShare';
import type { DriveReport } from '../driveReport';
import { shareTargets } from '../sharePreview';

describe('road conditions sharing', () => {
  it('includes snapshot time, caution, and missing feeds', () => {
    const report = {
      route: { distanceMi: 25, durationSec: 1800 },
      incidents: [],
      alerts: [],
      cameras: [],
      status: { headline: 'No problems reported right now', reasons: [] },
      unavailable: ['cameras'],
    } as unknown as DriveReport;
    const summary = conditionsSummary(
      'Burlington to Stowe',
      report,
      new Date('2026-12-30T12:00:00Z'),
    );
    expect(summary).toContain('Burlington to Stowe');
    expect(summary).toContain('7:00 AM');
    expect(summary).toContain('Some data unavailable: cameras');
    expect(summary).toContain('Check the live report before traveling');
    const targets = shareTargets('https://vtliveview.com/', 'Burlington to Stowe', {
      sms: true,
      summary,
    });
    expect(decodeURIComponent(targets.find((target) => target.id === 'email')!.href)).toContain(
      summary,
    );
    expect(decodeURIComponent(targets.find((target) => target.id === 'sms')!.href)).toContain(
      summary,
    );
    expect(decodeURIComponent(targets.find((target) => target.id === 'x')!.href)).not.toContain(
      summary,
    );
  });
});
