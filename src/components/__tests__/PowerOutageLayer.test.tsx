import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import PowerOutageLayer from '../PowerOutageLayer';
import OutageTownDetail from '../detail-views/OutageTownDetail';
import OutageIncidentDetail from '../detail-views/OutageIncidentDetail';
import { fetchPowerOutages, type PowerOutagesSnapshot } from '../../services/powerOutageApi';
import { FakeMap, liveMarkers, resetMaplibreMock } from '../../test/maplibreMock';

vi.mock('maplibre-gl', async () => (await import('../../test/maplibreMock')).maplibreModule);
vi.mock('../../services/powerOutageApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/powerOutageApi')>()),
  fetchPowerOutages: vi.fn(),
}));
const fetchMock = vi.mocked(fetchPowerOutages);

const SNAPSHOT: PowerOutagesSnapshot = {
  summary: {
    totalCustomersOut: 18,
    affectedTowns: 2,
    activeEvents: 2,
    gmpEnriched: true,
    gmpOutlook: 'Calm, low outages anticipated.',
    updatedAt: new Date(Date.now() - 5 * 60_000).toISOString(),
  },
  utilities: [
    {
      code: 'gmp',
      name: 'GMP',
      customersOut: 12,
      events: 1,
      asOfDate: new Date(Date.now() - 5 * 60_000).toISOString(),
      url: 'https://greenmountainpower.com/outages',
      trending: { h1: 12, h3: 0, h6: 0, h24: 0 },
    },
    {
      code: 'vec',
      name: 'VEC',
      customersOut: 6,
      events: 1,
      asOfDate: new Date(Date.now() - 4 * 60_000).toISOString(),
      url: 'https://vermontelectric.coop/outages',
      trending: { h1: 6, h3: 6, h6: 0, h24: 0 },
    },
  ],
  towns: [
    {
      code: 'danville',
      name: 'Danville',
      customersOut: 12,
      totalCustomers: 1120,
      affectedPercent: 1.1,
      utilities: [
        {
          code: 'gmp',
          name: 'GMP',
          description: 'Green Mountain Power',
          customersOut: 12,
          url: 'https://greenmountainpower.com/outages',
        },
      ],
    },
    {
      code: 'cambridge',
      name: 'Cambridge',
      customersOut: 6,
      totalCustomers: null,
      affectedPercent: null,
      utilities: [
        {
          code: 'vec',
          name: 'VEC',
          description: 'Vermont Electric Cooperative',
          customersOut: 6,
          url: 'https://vermontelectric.coop/outages',
        },
      ],
    },
  ],
  gmpIncidents: [
    {
      id: '1030124',
      town: 'Danville',
      county: 'Caledonia',
      street: 'PEACHAM RD',
      customersAffected: 12,
      lat: 44.4112,
      lng: -72.1382,
      etor: '2026-10-16T18:30:00-04:00',
      ageMinutes: 25,
      status: 'CREW_ASSIGNED',
      trouble: 'NO_POWER',
      boundary: {
        type: 'Polygon',
        coordinates: [
          [
            [-72.16, 44.42],
            [-72.12, 44.42],
            [-72.12, 44.4],
            [-72.16, 44.4],
            [-72.16, 44.42],
          ],
        ],
      },
    },
  ],
  gmpPlanned: [
    {
      id: '117',
      location: 'Danville',
      description: 'Portions of US-2',
      additionalInfo: 'Pole replacement.',
      reason: 'Equipment Maintenance',
      occursAt: '2026-10-16T13:00:00-04:00',
      endsAt: '2026-10-16T17:00:00-04:00',
      duration: '4 Hours',
      status: 'IN_PROGRESS',
      customersByTown: { DANVILLE: 3 },
    },
  ],
};

beforeEach(() => {
  resetMaplibreMock();
  fetchMock.mockResolvedValue(SNAPSHOT);
});
afterEach(() => vi.clearAllMocks());

describe('PowerOutageLayer', () => {
  it('renders town choropleth, GMP incident polygons, and deduplicated markers', async () => {
    const fake = new FakeMap();
    const onLoaded = vi.fn();
    const onSelectTown = vi.fn();
    const onSelectIncident = vi.fn();

    render(
      <PowerOutageLayer
        map={fake.asMap()}
        visible
        onSelectTown={onSelectTown}
        onSelectIncident={onSelectIncident}
        onLoaded={onLoaded}
      />,
    );

    // 1 GMP incident marker (Danville) + 1 non-GMP town marker (Cambridge) = 2 markers
    await waitFor(() => expect(liveMarkers()).toHaveLength(2));
    expect(onLoaded).toHaveBeenCalledWith(SNAPSHOT);
    expect(fake.layers.has('power-outage-towns-fill')).toBe(true);
    expect(fake.layers.has('power-outage-gmp-areas-fill')).toBe(true);

    const els = liveMarkers().map((m) => m.getElement());
    expect(els[0]!.textContent?.trim()).toBe('12 out');
    expect(els[1]!.textContent?.trim()).toBe('6 out');

    els[0]!.click();
    expect(onSelectIncident).toHaveBeenCalledWith(
      expect.objectContaining({ id: '1030124', incident: SNAPSHOT.gmpIncidents[0] }),
    );
    els[1]!.click();
    expect(onSelectTown).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'cambridge', town: SNAPSHOT.towns[1] }),
    );
  });

  it('cleans up polygon layers and markers when hidden', async () => {
    const fake = new FakeMap();
    const { rerender } = render(
      <PowerOutageLayer
        map={fake.asMap()}
        visible
        onSelectTown={vi.fn()}
        onSelectIncident={vi.fn()}
      />,
    );
    await waitFor(() => expect(fake.layers.has('power-outage-towns-fill')).toBe(true));

    rerender(
      <PowerOutageLayer
        map={fake.asMap()}
        visible={false}
        onSelectTown={vi.fn()}
        onSelectIncident={vi.fn()}
      />,
    );
    expect(fake.layers.has('power-outage-towns-fill')).toBe(false);
    expect(fake.layers.has('power-outage-gmp-areas-fill')).toBe(false);
    expect(fake.sources.has('power-outage-towns')).toBe(false);
    expect(liveMarkers()).toHaveLength(0);
  });
});

describe('Power outage detail views', () => {
  it('renders OutageTownDetail with utility breakdown, GMP incidents, and planned outages', () => {
    const onNavigate = vi.fn();
    render(
      <OutageTownDetail
        view={{
          id: 'danville',
          name: 'Danville',
          county: 'Caledonia',
          lat: 44.41,
          lng: -72.14,
          town: SNAPSHOT.towns[0]!,
          snapshot: SNAPSHOT,
        }}
        onNavigate={onNavigate}
        isDark={false}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('12 customers');
    expect(screen.getByText(/1.1% of 1,120 tracked GMP customers/)).toBeInTheDocument();
    expect(screen.getByText(/Equipment Maintenance/)).toBeInTheDocument();
    expect(screen.getByText(/Calm, low outages anticipated/)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Vermont Electric Utilities (vtoutages.org)' }),
    ).toHaveAttribute('href', 'https://vtoutages.org/');
  });

  it('renders OutageIncidentDetail with crew status, duration, and ETR', () => {
    render(
      <OutageIncidentDetail
        view={{
          id: '1030124',
          name: 'Danville power outage',
          lat: 44.4112,
          lng: -72.1382,
          incident: SNAPSHOT.gmpIncidents[0]!,
          snapshot: SNAPSHOT,
        }}
        onNavigate={vi.fn()}
        isDark={false}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Crew assigned');
    expect(screen.getByRole('status')).toHaveTextContent('12 customers');
    expect(screen.getByText('25 min')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Green Mountain Power Outage Center/ }),
    ).toHaveAttribute('href', 'https://greenmountainpower.com/outages');
  });
});
