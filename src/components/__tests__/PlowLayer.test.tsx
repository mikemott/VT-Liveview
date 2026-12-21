import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import PlowLayer from '../PlowLayer';
import PlowDetail from '../detail-views/PlowDetail';
import DetailPanel from '../DetailPanel';
import { fetchPlowTrucks, type PlowTruck } from '../../services/plowApi';
import { FakeMap, liveMarkers, resetMaplibreMock } from '../../test/maplibreMock';

vi.mock('maplibre-gl', async () => (await import('../../test/maplibreMock')).maplibreModule);
vi.mock('../../services/plowApi', () => ({ fetchPlowTrucks: vi.fn() }));
const fetchMock = vi.mocked(fetchPlowTrucks);

const NOW = new Date('2026-12-17T22:15:00Z');
const minutesAgo = (m: number): string => new Date(NOW.getTime() - m * 60_000).toISOString();

const TRUCKS: PlowTruck[] = [
  {
    id: 'bE0',
    name: '17917',
    heading: 277,
    lat: 44.1547,
    lng: -72.4309,
    reportedAt: minutesAgo(2),
    trail: [
      [-72.3, 44.14],
      [-72.36, 44.142],
      [-72.4309, 44.1547],
    ],
  },
  {
    id: 'b6D',
    name: '<b>16255</b>',
    heading: 162,
    lat: 44.48,
    lng: -73.15,
    reportedAt: minutesAgo(45),
    trail: [[-73.15, 44.48]],
  },
  // Silent for four hours: its shift is over
  { id: 'old', name: '1', heading: 0, lat: 44, lng: -72, reportedAt: minutesAgo(240), trail: [] },
];

beforeEach(() => {
  resetMaplibreMock();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  fetchMock.mockResolvedValue(TRUCKS);
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('PlowLayer', () => {
  it('loads only while shown, and leaves trucks off the map after their shift', async () => {
    const fake = new FakeMap();
    const onLoaded = vi.fn();
    const { rerender } = render(
      <PlowLayer
        map={fake.asMap()}
        visible={false}
        isDark={false}
        onSelect={vi.fn()}
        onLoaded={onLoaded}
      />,
    );
    expect(fetchMock).not.toHaveBeenCalled();

    rerender(
      <PlowLayer
        map={fake.asMap()}
        visible
        isDark={false}
        onSelect={vi.fn()}
        onLoaded={onLoaded}
      />,
    );
    await waitFor(() => expect(liveMarkers()).toHaveLength(2));
    expect(onLoaded).toHaveBeenCalledWith(TRUCKS);
    const [moving, quiet] = liveMarkers().map((m) => m.getElement());
    expect(moving!.getAttribute('aria-label')).toBe('Plow 17917, heading west, reported 2 min ago');
    expect(moving).not.toHaveClass('map-marker--dimmed');
    // Quiet for 45 minutes: faded; the name is text, never markup
    expect(quiet).toHaveClass('map-marker--dimmed');
    expect(quiet!.querySelector('b')).toBeNull();
  });

  it("draws each truck's last hour as a fading line, and removes it when hidden", async () => {
    const fake = new FakeMap();
    const { rerender } = render(
      <PlowLayer map={fake.asMap()} visible isDark={false} onSelect={vi.fn()} />,
    );
    await waitFor(() => expect(liveMarkers()).toHaveLength(2));
    await waitFor(() => expect(fake.layerIds()).toEqual(['plow-trails-line']));
    const source = fake.getSource<{ data: { features: { properties: { id: string } }[] } }>(
      'plow-trails',
    )!;
    // A single point isn't a line
    expect(source.data.features.map((f) => f.properties.id)).toEqual(['bE0']);
    // Faint at the old end, solid at the truck
    expect(fake.getPaintProperty('plow-trails-line', 'line-gradient')).toEqual([
      'interpolate',
      ['linear'],
      ['line-progress'],
      0,
      'rgba(102, 102, 0, 0.1)',
      1,
      'rgba(102, 102, 0, 0.85)',
    ]);

    rerender(<PlowLayer map={fake.asMap()} visible={false} isDark={false} onSelect={vi.fn()} />);
    expect(fake.layerIds()).toEqual([]);
    expect(fake.sourceIds()).toEqual([]);
    expect(liveMarkers()).toHaveLength(0);
  });
});

describe('PlowDetail', () => {
  it('says where it is heading, when it reported and how far it went', () => {
    render(<PlowDetail truck={TRUCKS[0]!} isDark={false} />);
    expect(screen.getByText('Truck 17917')).toBeInTheDocument();
    expect(screen.getByText('West')).toBeInTheDocument();
    expect(screen.getByText(/^2 min ago/)).toBeInTheDocument();
    expect(screen.getByText(/miles driven$/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /VTrans Plow Finder/ })).toHaveAttribute(
      'href',
      'https://plowtrucks.vtrans.vermont.gov/',
    );
  });

  it('flags a truck that has gone quiet, without a heading', () => {
    render(<PlowDetail truck={TRUCKS[1]!} isDark={false} />);
    expect(screen.getByRole('status')).toHaveTextContent(/parked, between runs or out of signal/);
    expect(screen.queryByText('Heading')).toBeNull();
    expect(screen.getByText('Truck <b>16255</b>')).toBeInTheDocument();
  });
});

describe('plow card', () => {
  it('has no share button: the truck will have moved by the time a link is opened', async () => {
    render(
      <DetailPanel
        content={{ type: 'plow', data: TRUCKS[0]! }}
        onClose={vi.fn()}
        isDark={false}
        getShare={() => ({ url: 'https://example.test', text: 'x' })}
      />,
    );
    expect(await screen.findByText('Plow truck')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Share/ })).toBeNull();
  });
});
