import { describe, expect, it } from 'vitest';
import type { RiverGauge } from '../../services/riverApi';
import type { AirQualityMonitor } from '../../services/airQualityApi';
import type { FireDanger } from '../../services/fireDangerApi';
import type { HighwaySign } from '../../services/highwaySignApi';
import { rightNowItems, type RightNowSources } from '../rightNow';

const NOW = new Date('2026-12-17T17:00:00Z');

const river = (id: string, category: string, forecastCategory: string | null = null) =>
  ({ id, name: `Gauge ${id}`, category, forecastCategory }) as unknown as RiverGauge;

const sources = (over: Partial<RightNowSources> = {}): RightNowSources => ({
  rivers: [],
  air: [],
  fire: null,
  roadWeather: [],
  signs: [],
  ...over,
});

const allOff = (): boolean => false;

describe('rightNowItems', () => {
  it('lists serious things, most serious first, with what and where', () => {
    const items = rightNowItems(
      sources({
        rivers: [river('a', 'action'), river('b', 'minor'), river('c', 'no_flooding', 'moderate')],
        signs: [
          {
            id: 's1',
            name: 'VT 9 Wilmington',
            roadway: 'VT 9',
            direction: 'East',
            pages: [['CHAINS REQUIRED']],
          } as unknown as HighwaySign,
        ],
      }),
      allOff,
      NOW,
    );
    expect(items.map((i) => i.key)).toEqual(['river:c', 'sign:s1', 'river:b']);
    expect(items[0]).toMatchObject({ title: 'Gauge c', detail: 'Moderate flooding forecast' });
    expect(items[1]).toMatchObject({
      title: 'VT 9 · Eastbound',
      detail: 'Highway message: CHAINS REQUIRED',
    });
    expect(items[2]?.detail).toBe('Minor flooding');
  });

  it('leaves out layers that are on: they already show it on the map', () => {
    const items = rightNowItems(
      sources({ rivers: [river('b', 'major')] }),
      (layer) => layer === 'riverGauges',
      NOW,
    );
    expect(items).toEqual([]);
  });

  it('includes unhealthy air and very high fire danger, not lesser levels', () => {
    const items = rightNowItems(
      sources({
        air: [
          { id: 'm1', name: 'Burlington', category: 4, observedAt: '2026-12-17T16:00:00Z' },
          { id: 'm2', name: 'Rutland', category: 3, observedAt: '2026-12-17T16:00:00Z' },
        ] as unknown as AirQualityMonitor[],
        fire: {
          updatedAt: '2026-12-17T12:00:00Z',
          areas: [
            { id: '1', name: 'Champlain Valley', rating: 4 },
            { id: '2', name: 'Northeast Kingdom', rating: 3 },
          ],
        } as unknown as FireDanger,
      }),
      allOff,
      NOW,
    );
    expect(items.map((i) => [i.title, i.detail])).toEqual([
      ['Burlington', 'Air quality: unhealthy'],
      ['Champlain Valley', 'Very High fire danger'],
    ]);
  });

  it('groups repeated highway messages across multiple signs into one entry', () => {
    const makeSign = (id: string, roadway: string, direction: string) =>
      ({
        id,
        name: `${roadway} ${id}`,
        roadway,
        direction,
        pages: [['VT-108 NOTCH RD'], ['CLOSED FOR SEASON']],
      }) as unknown as HighwaySign;
    const items = rightNowItems(
      sources({
        signs: [
          makeSign('s1', 'I-89', 'North'),
          makeSign('s2', 'I-89', 'South'),
          makeSign('s3', 'VT-108', 'North'),
        ],
      }),
      allOff,
      NOW,
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      key: 'sign:s1',
      title: 'I-89, VT-108 · 3 signs',
      detail: 'Highway message: VT-108 NOTCH RD / CLOSED FOR SEASON',
    });
  });
});
