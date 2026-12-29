import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import DriveDetail from '../DriveDetail';
import { endpointFromPlace, findDrivePlace } from '../../../data/drivePlaces';
import { buildDriveReport } from '../../../utils/driveReport';
import {
  makeAlertFeature,
  makeRoadWeatherStation,
  makeVT511Incident,
} from '../../../__fixtures__/components/data';

vi.mock('../NearbyCameras', () => ({
  CameraStrip: ({ label }: { label: string }) => <section aria-label={label} />,
}));
vi.mock('../../WinterOutlook', () => ({ default: () => null }));
vi.mock('../DestinationWeather', () => ({
  default: ({ destination }: { destination: { name: string } }) => (
    <section aria-label="Destination weather">{destination.name}</section>
  ),
}));

const burlington = endpointFromPlace(findDrivePlace('town:burlington')!);
const stowe = endpointFromPlace(findDrivePlace('ski:stowe')!);

function renderDrive(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('DriveDetail', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('lets users pick From and To via popular chips and swap them', () => {
    const onOpen = vi.fn();
    const { rerender } = renderDrive(<DriveDetail onOpen={onOpen} isDark={false} />);

    // First tap fills starting point
    fireEvent.click(screen.getByRole('button', { name: 'Burlington' }));
    expect(onOpen).toHaveBeenCalledWith({
      type: 'drive',
      from: burlington,
    });

    // Re-render with Burlington selected; swap should move it to destination
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    rerender(
      <QueryClientProvider client={client}>
        <DriveDetail from={burlington} to={stowe} onOpen={onOpen} isDark={false} />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Swap start and destination' }));
    expect(onOpen).toHaveBeenLastCalledWith({ type: 'drive', from: stowe, to: burlington });
  });

  it('filters Vermont places in autocomplete and selects on click', () => {
    const onOpen = vi.fn();
    renderDrive(<DriveDetail from={burlington} onOpen={onOpen} isDark={false} />);

    const toInput = screen.getByRole('combobox', { name: 'Destination' });
    fireEvent.focus(toInput);
    fireEvent.change(toInput, { target: { value: 'jay p' } });

    const option = screen.getByRole('option', { name: /Jay Peak/ });
    fireEvent.mouseDown(option);

    const jayPeak = endpointFromPlace(findDrivePlace('ski:jay-peak')!);
    expect(onOpen).toHaveBeenCalledWith({
      type: 'drive',
      from: burlington,
      to: jayPeak,
    });
  });

  it('displays trip duration, distance, traffic delay badge, and live report status', () => {
    const report = buildDriveReport(
      {
        distanceMi: 36.3,
        durationSec: 2940,
        trafficDelaySec: 360,
        points: [
          [44.4759, -73.2121],
          [44.5303, -72.7817],
        ],
      },
      { alerts: [], roadWeather: [], cameras: [], signs: [], incidents: [], plows: [] },
      new Date('2026-07-15T15:00:00Z'),
    );

    renderDrive(<DriveDetail from={burlington} to={stowe} report={report} isDark={false} />);

    expect(screen.getByText('49 min')).toBeInTheDocument();
    expect(screen.getByText('36.3 mi')).toBeInTheDocument();
    expect(screen.getByText('+6 min')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Traffic delays reported');
  });

  it('puts cameras immediately after the summary and keeps each detailed report accessible', () => {
    const alert = makeAlertFeature();
    const incident = makeVT511Incident({ title: 'Crash near Richmond' });
    const station = makeRoadWeatherStation({ surface: 'Ice' });
    const base = buildDriveReport(
      {
        distanceMi: 36.3,
        durationSec: 2940,
        trafficDelaySec: 0,
        points: [
          [44.4759, -73.2121],
          [44.5303, -72.7817],
        ],
      },
      { alerts: [], roadWeather: [], cameras: [], signs: [], incidents: [], plows: [] },
    );
    const onOpen = vi.fn();
    const report = {
      ...base,
      alerts: [alert],
      incidents: [incident],
      stations: [station],
      coldest: station,
      status: {
        tone: 'bad' as const,
        headline: 'Collision reported: Crash near Richmond',
        reasons: [alert.properties.event, 'Slippery surface reported at ' + station.name],
      },
    };
    renderDrive(
      <DriveDetail from={burlington} to={stowe} report={report} onOpen={onOpen} isDark={false} />,
    );
    const summary = screen.getByRole('status').closest('.drive-summary-card');
    const cameras = screen.getByRole('region', { name: 'Cameras along the way' });
    const reports = screen.getByRole('region', { name: 'Weather alerts and road reports' });
    expect(summary?.nextElementSibling).toBe(cameras);
    expect(cameras.nextElementSibling).toBe(reports);
    expect(reports.nextElementSibling).toBe(
      screen.getByRole('region', { name: 'Destination weather' }),
    );
    expect(screen.getByRole('region', { name: 'Destination weather' })).toHaveTextContent(
      stowe.name,
    );
    expect(screen.getAllByText(alert.properties.event)).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /Winter Storm Warning/ }));
    expect(onOpen).toHaveBeenCalledWith({ type: 'alert', data: alert });
    expect(screen.getByText('1 hazardous surface report')).toBeInTheDocument();
  });

  it('limits longer reports to three priority items until expanded', () => {
    const base = buildDriveReport(
      {
        distanceMi: 36.3,
        durationSec: 2940,
        trafficDelaySec: 0,
        points: [
          [44.4759, -73.2121],
          [44.5303, -72.7817],
        ],
      },
      { alerts: [], roadWeather: [], cameras: [], signs: [], incidents: [], plows: [] },
    );
    const alert = makeAlertFeature({ id: 'severe' });
    const closure = makeVT511Incident({
      id: 'closed',
      title: 'Road closed near Richmond',
      type: 'CLOSURE',
      affectedLanes: 'All lanes closed',
    });
    const crash = makeVT511Incident({ id: 'crash', title: 'Crash near Waterbury' });
    const report = {
      ...base,
      alerts: [
        makeAlertFeature({ id: 'minor1', event: 'Wind Advisory', severity: 'Minor' }),
        makeAlertFeature({ id: 'minor2', event: 'Special Weather Statement', severity: 'Minor' }),
        alert,
      ],
      incidents: [crash, closure],
    };
    const onOpen = vi.fn();
    renderDrive(
      <DriveDetail from={burlington} to={stowe} report={report} onOpen={onOpen} isDark={false} />,
    );
    const reports = screen.getByRole('region', { name: 'Weather alerts and road reports' });
    expect(within(reports).getAllByRole('listitem')).toHaveLength(3);
    expect(within(reports).getAllByRole('listitem')[0]).toHaveTextContent(closure.title);
    expect(within(reports).getByText(alert.properties.event)).toBeInTheDocument();
    expect(within(reports).getByText(crash.title)).toBeInTheDocument();
    expect(within(reports).queryByText('Wind Advisory')).not.toBeInTheDocument();
    expect(reports.nextElementSibling).toBe(
      screen.getByRole('region', { name: 'Destination weather' }),
    );
    fireEvent.click(within(reports).getByRole('button', { name: 'Show all 5 reports' }));
    expect(within(reports).getAllByRole('listitem')).toHaveLength(5);
    fireEvent.click(within(reports).getByRole('button', { name: 'Show fewer reports' }));
    expect(within(reports).getAllByRole('listitem')).toHaveLength(3);
  });

  it('shows the Notch Road sign as information without counting it as a highway warning', () => {
    const report = buildDriveReport(
      {
        distanceMi: 29.8,
        durationSec: 2760,
        trafficDelaySec: 0,
        points: [
          [44.81, -73.08],
          [44.48, -73.21],
        ],
      },
      {
        alerts: [],
        roadWeather: [],
        cameras: [],
        incidents: [],
        plows: [],
        signs: [
          {
            id: 'notch',
            name: 'I-89 SB MM 114.9 - St Albans',
            roadway: 'I-89',
            direction: 'South',
            lat: 44.81,
            lng: -73.08,
            pages: [['VT-108 NOTCH RD CLOSED'], ['FOR THE SEASON']],
            postedAt: null,
          },
        ],
      },
    );
    renderDrive(<DriveDetail from={burlington} to={stowe} report={report} isDark={false} />);
    expect(screen.getByRole('status')).not.toHaveTextContent(/highway warning|NOTCH RD/);
    expect(screen.getByRole('region', { name: 'Highway messages' })).toHaveTextContent(
      'VT-108 NOTCH RD CLOSED',
    );
    expect(screen.getByText(/Informational closure notice/)).toBeInTheDocument();
  });

  it('shows temporary unavailability with retry and roads link when routing is unconfigured', () => {
    renderDrive(
      <DriveDetail
        from={burlington}
        to={stowe}
        routeConfigured={false}
        routeLoading={false}
        isDark={false}
      />,
    );
    expect(screen.getByText(/routing is temporarily unavailable/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /all roads page/i })).toHaveAttribute('href', '/roads');
  });
});
