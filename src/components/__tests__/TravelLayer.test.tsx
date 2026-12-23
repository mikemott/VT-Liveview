import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import TravelLayer from '../TravelLayer';
import { fetchAllIncidents, fetchAllIncidentsWithStatus } from '../../services/travelApi';
import { FakeMap, liveMarkers, openPopups, resetMaplibreMock } from '../../test/maplibreMock';
import { makeVT511Incident } from '../../__fixtures__/components/data';
import { XSS_PAYLOAD, expectNoInjectedMarkup } from '../../__fixtures__/components/xss';
import { INTERVALS } from '../../utils/constants';

vi.mock('maplibre-gl', async () => (await import('../../test/maplibreMock')).maplibreModule);
vi.mock('../../services/travelApi', () => ({
  fetchAllIncidents: vi.fn(),
  fetchAllIncidentsWithStatus: vi.fn(),
}));
// The stargazing panel is covered by its own test; keep it out of this one.
vi.mock('../StargazingLayer', () => ({
  default: () => <div data-testid="stargazing-panel" />,
}));

// Most tests drive fetchMock (incident list); statusMock wraps it and reports
// every source as available unless a test overrides it.
const fetchMock = vi.mocked(fetchAllIncidents);
const statusMock = vi.mocked(fetchAllIncidentsWithStatus);

type Props = ComponentProps<typeof TravelLayer>;

function click(el: HTMLElement): void {
  el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
}

const LINE = {
  type: 'LineString' as const,
  coordinates: [
    [-72.6, 44.3],
    [-72.5, 44.4],
  ] as [number, number][],
};

describe('TravelLayer', () => {
  let fake: FakeMap;
  let props: Props;

  beforeEach(() => {
    // Chip placement follows the month; pin it to mid-December
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-17T12:00:00'));
    statusMock.mockImplementation(async () => ({
      incidents: await fetchMock(),
      unavailableSources: [],
    }));
    fake = new FakeMap({ zoom: 10 });
    fetchMock.mockResolvedValue([
      makeVT511Incident(),
      makeVT511Incident({ id: 'vt511-2', title: 'Crash on US-7', geometry: LINE }),
      makeVT511Incident({
        id: 'vt511-3',
        type: 'CONSTRUCTION',
        title: 'Paving',
        severity: 'MODERATE',
      }),
    ]);
    const noop = vi.fn();
    props = {
      map: fake.asMap(),
      visible: true,
      // Regional: crashes show, routine construction waits for zoom 10
      currentZoom: 9,
      isDark: false,
      showWeatherStations: false,
      onToggleWeatherStations: noop,
      showSkiResorts: false,
      onToggleSkiResorts: noop,
      showCreemeeStands: false,
      onToggleCreemeeStands: noop,
      showCampingSites: false,
      onToggleCampingSites: noop,
      showCampgrounds: false,
      onToggleCampgrounds: noop,
      showBackcountrySites: false,
      onToggleBackcountrySites: noop,
      campgroundCount: 0,
      backcountryCount: 0,
      showBeachSites: false,
      onToggleBeachSites: noop,
      showStargazing: false,
      onToggleStargazing: noop,
      showTrafficFlow: false,
      onToggleTrafficFlow: noop,
      onIncidentClick: vi.fn(),
      mapStyleVersion: 0,
    };
  });

  afterEach(() => {
    resetMaplibreMock();
    vi.useRealTimers();
    vi.clearAllMocks();
    delete window.__xss;
  });

  it('adds markers for active incident types and removes everything on unmount', async () => {
    const { unmount } = render(<TravelLayer {...props} />);
    // At regional zoom: the two crashes, not the paving
    await waitFor(() => expect(liveMarkers()).toHaveLength(2));
    // No popups and no map-level click listener any more (side panel, VTL-64)
    expect(fake.listenerCount('click')).toBe(0);

    // Select the route incident so highlight layers exist
    fireEvent.click(screen.getByText('Crash on US-7'));
    expect(fake.layerIds()).toEqual(['incident-highlight-outline', 'incident-highlight']);

    unmount();
    expect(liveMarkers()).toHaveLength(0);
    expect(openPopups()).toHaveLength(0);
    expect(fake.listenerCount()).toBe(0);
    expect(fake.layerIds()).toEqual([]);
    expect(fake.sourceIds()).toEqual([]);
    expect(fake.errors).toEqual([]);
  });

  it('removes markers when hidden, and renders no panel', async () => {
    const { rerender, container } = render(<TravelLayer {...props} />);
    await waitFor(() => expect(liveMarkers()).toHaveLength(2));

    rerender(<TravelLayer {...props} visible={false} />);
    expect(liveMarkers()).toHaveLength(0);
    expect(fake.listenerCount()).toBe(0);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows a loading skeleton, then the incident list', async () => {
    let resolve: (v: Awaited<ReturnType<typeof fetchAllIncidents>>) => void = () => {};
    fetchMock.mockReturnValue(new Promise((r) => (resolve = r)));
    const { container } = render(<TravelLayer {...props} />);
    expect(container.querySelector('.incidents-skeleton')).not.toBeNull();

    await act(async () => {
      resolve([makeVT511Incident()]);
      await Promise.resolve();
    });
    expect(container.querySelector('.incidents-skeleton')).toBeNull();
    expect(screen.getByText('Crash on I-89')).toBeInTheDocument();
    expect(screen.getByText(/^Updated/)).toBeInTheDocument();
  });

  it('shows fast sources before the slowest one loads, and keeps the list during a refresh (VTL-89)', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const onIncidentsLoaded = vi.fn();
    const pending: (() => void)[] = [];
    statusMock.mockImplementation(async (onSource) => {
      onSource?.('VT 511 incidents', [makeVT511Incident()]);
      // The river gauges are still loading
      await new Promise<void>((r) => pending.push(r));
      return { incidents: [makeVT511Incident()], unavailableSources: [] };
    });
    const { container } = render(<TravelLayer {...props} onIncidentsLoaded={onIncidentsLoaded} />);

    await waitFor(() => expect(screen.getByText('Crash on I-89')).toBeInTheDocument());
    expect(container.querySelector('.incidents-skeleton')).toBeNull();
    expect(onIncidentsLoaded).toHaveBeenCalledWith([expect.objectContaining({ id: 'vt511-1' })]);
    await act(async () => {
      pending.shift()?.();
      await Promise.resolve();
    });

    // A refresh: the list stays up instead of flashing back to the skeleton
    act(() => {
      vi.advanceTimersByTime(INTERVALS.INCIDENTS_REFRESH);
    });
    await waitFor(() => expect(statusMock).toHaveBeenCalledTimes(2));
    expect(container.querySelector('.incidents-skeleton')).toBeNull();
    expect(screen.getByText('Crash on I-89')).toBeInTheDocument();
    await act(async () => {
      pending.shift()?.();
      await Promise.resolve();
    });
  });

  it('shows the empty state when nothing matches', async () => {
    fetchMock.mockResolvedValue([]);
    render(<TravelLayer {...props} />);
    expect(await screen.findByText('No travel incidents reported')).toBeInTheDocument();
  });

  // VTL-57: an outage must never read as "no incidents"
  it('does not show the empty state alongside an error', async () => {
    fetchMock.mockRejectedValue(new Error('VT 511 unavailable'));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<TravelLayer {...props} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load incidents');
    expect(screen.queryByText('No travel incidents reported')).toBeNull();
    spy.mockRestore();
  });

  it('does not claim "no incidents" when loaded reports only show closer in', async () => {
    // Construction only, at regional zoom: it waits for zoom 10
    fetchMock.mockResolvedValue([makeVT511Incident({ type: 'CONSTRUCTION', title: 'Paving' })]);
    render(<TravelLayer {...props} />);
    expect(
      await screen.findByText(
        'Nothing serious reported. Zoom in for construction and lane closures.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('No travel incidents reported')).toBeNull();
    expect(screen.getByText('Zoom in to see 1 more report')).toBeInTheDocument();
  });

  it('flags a partial outage and avoids claiming the roads are clear', async () => {
    statusMock.mockResolvedValue({ incidents: [], unavailableSources: ['VT 511 incidents'] });
    render(<TravelLayer {...props} />);
    expect(
      await screen.findByText(/VT 511 incidents unavailable right now\. Showing what loaded\./),
    ).toBeInTheDocument();
    expect(screen.getByText('No incidents in the data that loaded')).toBeInTheDocument();
    expect(screen.queryByText('No travel incidents reported')).toBeNull();
  });

  it('shows the error state and retries', async () => {
    fetchMock.mockRejectedValueOnce(new Error('VT 511 unavailable'));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<TravelLayer {...props} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('VT 511 unavailable');

    fireEvent.click(screen.getByRole('button', { name: 'Retry loading incidents' }));
    await waitFor(() => expect(liveMarkers()).toHaveLength(2));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });

  it('refreshes incidents on the polling interval and stops on unmount', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { unmount } = render(<TravelLayer {...props} />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    act(() => {
      vi.advanceTimersByTime(INTERVALS.INCIDENTS_REFRESH);
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    unmount();
    vi.advanceTimersByTime(INTERVALS.INCIDENTS_REFRESH * 3);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('shows more reports as you zoom in, with no type filters', async () => {
    const { rerender } = render(<TravelLayer {...props} currentZoom={7} />);
    await waitFor(() => expect(liveMarkers()).toHaveLength(2));
    expect(screen.queryByRole('group', { name: 'Report types' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Construction/ })).toBeNull();
    expect(screen.getByText('Zoom in to see 1 more report')).toBeInTheDocument();
    expect(screen.queryByText('Paving')).not.toBeInTheDocument();

    // Zoomed in: routine work too, and no more hint
    rerender(<TravelLayer {...props} currentZoom={10} />);
    await waitFor(() => expect(liveMarkers()).toHaveLength(3));
    expect(screen.getByText('Paving')).toBeInTheDocument();
    expect(screen.queryByText(/Zoom in to see/)).toBeNull();
  });

  it('highlights a route incident and toggles the highlight off again', async () => {
    render(<TravelLayer {...props} />);
    await waitFor(() => expect(liveMarkers()).toHaveLength(2));
    fireEvent.click(screen.getByText('Crash on US-7'));
    expect(fake.sourceIds()).toEqual(['incident-highlight']);
    expect(fake.fitBounds).toHaveBeenCalledTimes(1);
    // Selecting from the list also opens it in the side panel
    expect(props.onIncidentClick).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Crash on US-7' }),
    );

    fireEvent.click(screen.getByText('Crash on US-7'));
    expect(fake.sourceIds()).toEqual([]);
    expect(fake.layerIds()).toEqual([]);
  });

  it('clears the highlight when zooming out hides its report (VTL-77)', async () => {
    fetchMock.mockResolvedValue([
      makeVT511Incident({ id: 'w', type: 'CONSTRUCTION', title: 'Paving', geometry: LINE }),
    ]);
    const { rerender } = render(<TravelLayer {...props} currentZoom={10} />);
    await waitFor(() => expect(liveMarkers()).toHaveLength(1));
    fireEvent.click(screen.getByText('Paving'));
    expect(fake.sourceIds()).toEqual(['incident-highlight']);

    rerender(<TravelLayer {...props} currentZoom={8} />);
    expect(fake.sourceIds()).toEqual([]);
    expect(fake.layerIds()).toEqual([]);
  });

  it('keeps the highlight when the panel closes or shows something else (VTL-79)', async () => {
    const { rerender } = render(<TravelLayer {...props} />);
    await waitFor(() => expect(liveMarkers()).toHaveLength(2));
    const route = liveMarkers().find((m) =>
      m.getElement().getAttribute('aria-label')?.includes('US-7'),
    )!;
    click(route.getElement());
    expect(fake.sourceIds()).toEqual(['incident-highlight']);

    // The side panel closes or moves on: WeatherMap re-renders the layer, and
    // the highlight stays
    rerender(<TravelLayer {...props} onIncidentClick={vi.fn()} />);
    expect(fake.sourceIds()).toEqual(['incident-highlight']);
    expect(fake.layerIds()).not.toEqual([]);

    // Only turning road reports off clears it
    fireEvent.click(screen.getByRole('button', { name: /Road reports/ }));
    expect(fake.sourceIds()).toEqual([]);
    expect(fake.layerIds()).toEqual([]);
  });

  it('flies to point incidents and replaces a previous highlight', async () => {
    render(<TravelLayer {...props} />);
    await waitFor(() => expect(liveMarkers()).toHaveLength(2));
    fireEvent.click(screen.getByText('Crash on US-7'));
    fireEvent.click(screen.getByText('Crash on I-89'));
    expect(fake.sourceIds()).toEqual([]);
    expect(fake.flyTo).toHaveBeenCalledWith(
      expect.objectContaining({ center: [-72.6, 44.3], zoom: 13 }),
    );
  });

  it('opens a marker in the side panel and highlights it without moving the map', async () => {
    render(<TravelLayer {...props} />);
    await waitFor(() => expect(liveMarkers()).toHaveLength(2));
    const route = liveMarkers().find((m) =>
      m.getElement().getAttribute('aria-label')?.includes('US-7'),
    )!;
    click(route.getElement());
    expect(props.onIncidentClick).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Crash on US-7' }),
    );
    expect(fake.sourceIds()).toEqual(['incident-highlight']);
    expect(fake.fitBounds).not.toHaveBeenCalled();
    expect(openPopups()).toHaveLength(0);
  });

  it('gives incident markers the layer color and a keyboard name', async () => {
    render(<TravelLayer {...props} />);
    await waitFor(() => expect(liveMarkers()).toHaveLength(2));
    const el = liveMarkers()[0]!.getElement();
    expect(el.getAttribute('role')).toBe('button');
    expect(el.tabIndex).toBe(0);
    expect(el.getAttribute('aria-label')).toMatch(/^Collision: Crash on/);
    expect(el.style.getPropertyValue('--layer-color')).toBe('#5b21b6');
  });

  it('collapses the panel and forwards the layer chip toggles', async () => {
    const onToggleSkiResorts = vi.fn();
    const onToggleTrafficFlow = vi.fn();
    render(
      <TravelLayer
        {...props}
        onToggleSkiResorts={onToggleSkiResorts}
        onToggleTrafficFlow={onToggleTrafficFlow}
      />,
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: /Ski areas/ }));
    fireEvent.click(screen.getByRole('button', { name: /Traffic/ }));
    expect(onToggleSkiResorts).toHaveBeenCalledTimes(1);
    expect(onToggleTrafficFlow).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Collapse map features' }));
    expect(screen.queryByText('Places')).toBeNull();
  });

  it('swaps the incident list for the camping and stargazing panels', async () => {
    const { rerender } = render(<TravelLayer {...props} showCampingSites />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.getByText('Camping & outdoor recreation')).toBeInTheDocument();
    expect(screen.queryByText('No travel incidents reported')).toBeNull();

    rerender(<TravelLayer {...props} showStargazing />);
    expect(screen.getByTestId('stargazing-panel')).toBeInTheDocument();
  });

  it('groups the chips into Roads, Weather and Places, in that order', async () => {
    render(<TravelLayer {...props} onToggleRivers={vi.fn()} onToggleCameras={vi.fn()} />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const chipTypes = (name: string): (string | null)[] =>
      Array.from(
        screen.getByRole('group', { name }).querySelectorAll('.filter-chips > button'),
      ).map((el) => el.getAttribute('data-chip-type'));
    expect(chipTypes('Weather')).toEqual(['weather', 'rivers']);
    // Most important first: traffic and road reports (tier 1) before cameras (tier 2)
    expect(chipTypes('Roads')).toEqual(['traffic', 'reports', 'cameras']);
    expect(chipTypes('Places')).toEqual(['ski', 'stargazing']);
    const groups = screen.getAllByRole('group').map((g) => g.getAttribute('aria-label'));
    expect(groups.slice(0, 3)).toEqual(['Roads', 'Weather', 'Places']);
  });

  it('promotes an off layer without toggling it, and clears the hint when enabled', async () => {
    const toggle = vi.fn();
    const { rerender, container } = render(
      <TravelLayer
        {...props}
        compact
        showRoadWeather={false}
        onToggleRoadWeather={toggle}
        suggestions={{ roadWeather: 'Freezing pavement reported' }}
      />,
    );
    const group = screen.getByRole('group', { name: 'Travel' });
    const header = within(group).getByRole('button', { name: /Travel/ });
    expect(header).toHaveTextContent('1 suggested');
    expect(header).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(header);
    const chip = container.querySelector<HTMLButtonElement>('[data-chip-type="roadwx"]')!;
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    expect(chip).toHaveClass('suggested');
    expect(chip).toHaveAttribute('aria-description', 'Freezing pavement reported');
    expect(within(group).getByText('Freezing pavement reported')).toBeVisible();
    expect(toggle).not.toHaveBeenCalled();
    fireEvent.click(chip);
    expect(toggle).toHaveBeenCalledTimes(1);
    rerender(
      <TravelLayer
        {...props}
        compact
        showRoadWeather
        onToggleRoadWeather={toggle}
        suggestions={{ roadWeather: 'Freezing pavement reported' }}
      />,
    );
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    expect(chip).not.toHaveClass('suggested');
    expect(header).not.toHaveTextContent('suggested');
    await waitFor(() => expect(statusMock).toHaveBeenCalled());
  });

  it('keeps desktop groups collapsed while preserving layer controls on expansion', async () => {
    render(<TravelLayer {...props} compact />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const travel = screen.getByRole('button', { name: /^Travel/ });
    expect(travel).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: /^Traffic$/ })).toBeNull();
    fireEvent.click(travel);
    expect(screen.getByRole('button', { name: /^Traffic$/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Road reports/ })).toBeInTheDocument();
    fireEvent.click(travel);
    expect(screen.queryByRole('button', { name: /^Traffic$/ })).toBeNull();
  });

  it('one Road reports chip turns every report off and on', async () => {
    render(<TravelLayer {...props} />);
    await waitFor(() => expect(liveMarkers()).toHaveLength(2));
    const reports = screen.getByRole('button', { name: /Road reports/ });
    expect(reports).toHaveAttribute('aria-pressed', 'true');
    // Counts what's on the map at this zoom: the two crashes
    expect(reports).toHaveTextContent('2');

    fireEvent.click(reports);
    expect(reports).toHaveAttribute('aria-pressed', 'false');
    await waitFor(() => expect(liveMarkers()).toHaveLength(0));
    expect(screen.queryByText('Crash on US-7')).toBeNull();

    fireEvent.click(reports);
    await waitFor(() => expect(liveMarkers()).toHaveLength(2));
  });

  it('clears the highlight when road reports are turned off', async () => {
    render(<TravelLayer {...props} />);
    await waitFor(() => expect(liveMarkers()).toHaveLength(2));
    fireEvent.click(screen.getByText('Crash on US-7'));
    expect(fake.sourceIds()).toEqual(['incident-highlight']);
    fireEvent.click(screen.getByRole('button', { name: /Road reports/ }));
    expect(fake.sourceIds()).toEqual([]);
  });

  it('tucks off chips that are out of season into a collapsed group', async () => {
    render(<TravelLayer {...props} onToggleFireDanger={vi.fn()} />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    // December: creemee, camping, beaches and fire danger wait; ski stays out
    expect(screen.getByRole('button', { name: /Ski areas/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Creemee/ })).toBeNull();
    const toggle = screen.getByRole('button', { name: 'Out of season (4)' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    for (const name of [/Fire danger/, /Creemee/, /Camping/, /Beaches/]) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
  });

  it('keeps an out-of-season chip in its group while it is on', async () => {
    render(<TravelLayer {...props} showBeachSites />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const places = screen.getByRole('group', { name: 'Places' });
    expect(places).toContainElement(screen.getByRole('button', { name: /Beaches/ }));
    expect(screen.getByRole('button', { name: 'Out of season (2)' })).toBeInTheDocument();
  });

  it('moves the ski chip out of the way in summer', async () => {
    vi.setSystemTime(new Date('2026-07-04T12:00:00'));
    render(<TravelLayer {...props} />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: /Ski areas/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Creemee/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Out of season (1)' })).toBeInTheDocument();
  });

  it('phone bar: cameras and traffic first, with stable toggles and All layers', async () => {
    const strip = document.createElement('div');
    document.body.appendChild(strip);
    const onOpenAllLayers = vi.fn();
    const onToggleRivers = vi.fn();
    const { rerender } = render(
      <TravelLayer
        {...props}
        chipStripContainer={strip}
        onOpenAllLayers={onOpenAllLayers}
        showRivers
        onToggleRivers={onToggleRivers}
        onToggleCameras={vi.fn()}
        onToggleAirQuality={vi.fn()}
      />,
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const types = (): (string | null)[] =>
      Array.from(strip.querySelectorAll('button[data-chip-type]')).map((el) =>
        el.getAttribute('data-chip-type'),
      );
    // On: road reports (tier 1), rivers (3). Off but important: stations and
    // traffic (1), cameras (2), ski in December. Air quality (3) waits for All layers
    expect(types()).toEqual(['cameras', 'traffic', 'reports', 'rivers', 'weather', 'ski']);

    // Turning rivers off keeps its place in the row
    rerender(
      <TravelLayer
        {...props}
        chipStripContainer={strip}
        onOpenAllLayers={onOpenAllLayers}
        showRivers={false}
        onToggleRivers={onToggleRivers}
        onToggleCameras={vi.fn()}
        onToggleAirQuality={vi.fn()}
      />,
    );
    expect(types()).toEqual(['cameras', 'traffic', 'reports', 'rivers', 'weather', 'ski']);
    expect(strip.querySelector('[data-chip-type="rivers"]')).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    fireEvent.click(within(strip).getByRole('button', { name: 'All layers' }));
    expect(onOpenAllLayers).toHaveBeenCalled();
    strip.remove();
  });

  it('promotes plows behind cameras as snow reports arrive without enabling the layer', async () => {
    const strip = document.createElement('div');
    document.body.appendChild(strip);
    const mobileProps = {
      ...props,
      chipStripContainer: strip,
      onToggleCameras: vi.fn(),
      onTogglePlows: vi.fn(),
    };
    const { rerender } = render(<TravelLayer {...mobileProps} />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    rerender(<TravelLayer {...mobileProps} suggestions={{ plowTrucks: 'Snow reported' }} />);
    const chips = strip.querySelectorAll('button[data-chip-type]');
    expect(chips[0]).toHaveAttribute('data-chip-type', 'cameras');
    expect(chips[1]).toHaveAttribute('data-chip-type', 'plows');
    expect(chips[1]).toHaveAttribute('aria-pressed', 'false');
    rerender(
      <TravelLayer {...mobileProps} showPlows suggestions={{ plowTrucks: 'Snow reported' }} />,
    );
    expect(strip.querySelectorAll('button[data-chip-type]')[1]).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    strip.remove();
  });

  it.todo('keeps incident markers when zoom changes within a threshold bucket (FINDINGS C2)');
  it.todo('incident list items and section header are keyboard accessible (FINDINGS H15)');

  it('puts hostile upstream strings into marker names as text, never markup', async () => {
    fetchMock.mockResolvedValue([
      makeVT511Incident({
        title: XSS_PAYLOAD,
        description: XSS_PAYLOAD,
        roadName: XSS_PAYLOAD,
        source: XSS_PAYLOAD as 'VT 511',
        startTime: XSS_PAYLOAD,
      }),
    ]);
    render(<TravelLayer {...props} />);
    await waitFor(() => expect(liveMarkers()).toHaveLength(1));
    const el = liveMarkers()[0]!.getElement();
    expectNoInjectedMarkup(el.outerHTML);
    expect(el.getAttribute('aria-label')).toContain(XSS_PAYLOAD);
  });
});
