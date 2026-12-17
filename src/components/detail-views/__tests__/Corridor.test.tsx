import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import CorridorList from '../CorridorList';
import CorridorDetail from '../CorridorDetail';
import { CORRIDORS } from '../../../data/corridors';
import { buildCorridorReport, type CorridorSources } from '../../../utils/corridors';
import type { RoadWeatherStation } from '../../../services/roadWeatherApi';
import type { HighwaySign } from '../../../services/highwaySignApi';

// Pictures and the snow line have their own tests
vi.mock('../NearbyCameras', () => ({ CameraStrip: () => null }));
vi.mock('../../WinterOutlook', () => ({ default: () => null }));

const vt9 = CORRIDORS.find((c) => c.id === 'vt9-brattleboro-bennington')!;
const searsburg: RoadWeatherStation = {
  id: '151',
  name: 'VT-9 SEARSBURG',
  lat: 42.87,
  lng: -72.93,
  roadway: 'VT-9',
  direction: 'East',
  location: null,
  surface: null,
  pavementTempC: -6.4,
  airTempC: -8,
  dewPointC: -10,
  friction: 0.38,
  precip: null,
  observedAt: new Date().toISOString(),
};
const chainUp: HighwaySign = {
  id: 'I-91 SB MM 12.2',
  name: 'I-91 SB MM 12.2 - Brattleboro',
  lat: 42.86,
  lng: -72.58,
  roadway: 'I-91',
  direction: 'South',
  pages: [
    ['-TRUCKS-', 'VT RT 9', 'WEST'],
    ['CHAIN', 'UP', 'REQUIRED'],
  ],
  postedAt: null,
};
const sources: CorridorSources = {
  alerts: [],
  roadWeather: [searsburg],
  cameras: [],
  signs: [chainUp],
  incidents: [],
};

describe('CorridorList', () => {
  it('groups the roads by kind with their status, and opens one', () => {
    const reports = CORRIDORS.map((c) => buildCorridorReport(c, sources));
    const onOpen = vi.fn();
    render(<CorridorList reports={reports} onOpen={onOpen} isDark={false} />);
    expect(screen.getByRole('region', { name: 'Interstates' })).toBeInTheDocument();
    const passes = screen.getByRole('region', { name: 'Mountain passes' });
    const row = within(passes).getByRole('button', { name: /VT-9 Brattleboro – Bennington/ });
    expect(row).toHaveClass('tone-bad');
    expect(row).toHaveTextContent(
      'Problem reported: Highway message: -TRUCKS- VT RT 9 WEST / CHAIN UP REQUIRED',
    );
    fireEvent.click(row);
    expect(onOpen).toHaveBeenCalledWith({ type: 'corridor', id: 'vt9-brattleboro-bennington' });
  });
});

describe('CorridorDetail', () => {
  it('shows the status, coldest pavement and signs, and opens items', () => {
    const onOpen = vi.fn();
    render(
      <CorridorDetail report={buildCorridorReport(vt9, sources)} onOpen={onOpen} isDark={false} />,
    );
    expect(screen.getByText('VT-9')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Highway message: -TRUCKS- VT RT 9 WEST / CHAIN UP REQUIRED',
    );
    expect(screen.getByText('Pavement at or below freezing at 1 of 1 station')).toBeInTheDocument();
    const rows = screen.getAllByRole('definition').map((d) => d.textContent);
    expect(rows).toContain('20°F -6°C at VT-9 SEARSBURG');
    expect(rows).toContain('0.38 (poor grip) at VT-9 SEARSBURG');
    fireEvent.click(screen.getByRole('button', { name: /I-91 SB MM 12.2 - Brattleboro/ }));
    expect(onOpen).toHaveBeenCalledWith({ type: 'highwaySign', data: chainUp });
    fireEvent.click(screen.getByRole('button', { name: /All roads/ }));
    expect(onOpen).toHaveBeenLastCalledWith({ type: 'corridorList' });
  });

  it('lists a message once, with every sign showing it', () => {
    const second = {
      ...chainUp,
      id: 'VT-9 WB',
      name: 'VT-9 WB - Brattleboro',
      lat: 42.85,
      lng: -72.6,
      roadway: 'VT-9',
    };
    render(
      <CorridorDetail
        report={buildCorridorReport(vt9, { ...sources, signs: [chainUp, second] })}
        isDark={false}
      />,
    );
    const signs = screen.getByRole('region', { name: 'Highway messages' });
    expect(within(signs).getAllByRole('listitem')).toHaveLength(1);
    expect(signs).toHaveTextContent(
      '2 signs: I-91 SB MM 12.2 - Brattleboro, VT-9 WB - Brattleboro',
    );
    expect(screen.getByText('Mountain pass · Molly Stark Trail, Searsburg')).toBeInTheDocument();
  });

  it('says when feeds are missing, and never claims the road is clear', () => {
    const report = buildCorridorReport(vt9, { ...sources, roadWeather: [], signs: [] });
    render(<CorridorDetail report={report} isDark={false} />);
    expect(screen.getByRole('status')).toHaveTextContent('No problems reported right now');
    expect(
      screen.getByText(/Not loaded right now: road temperatures and cameras/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Conditions between them can be worse/)).toBeInTheDocument();
  });
});
