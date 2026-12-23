import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import AlertDetail from '../AlertDetail';
import IncidentDetail from '../IncidentDetail';
import StationDetail from '../StationDetail';
import LocationDetail from '../LocationDetail';
import { useForecast } from '../../../hooks/useForecast';
import { useAirQuality } from '../../../hooks/useAirQuality';
import type { PointForecastPeriod } from '../../../hooks/useForecast';
import {
  makeAlertFeature,
  makeVT511Incident,
  makeRoadWeatherStation,
  makeStation,
} from '../../../__fixtures__/components/data';
import {
  XSS_PAYLOAD,
  expectNoInjectedMarkup,
  expectPayloadAsText,
} from '../../../__fixtures__/components/xss';

// The camera strip has its own tests (NearbyCameras.test.tsx)
vi.mock('../NearbyCameras', () => ({ default: () => null }));
// Weather now and snow have their own tests (CurrentHere/SnowHere tests)
vi.mock('../CurrentHere', () => ({ default: () => null }));
vi.mock('../SnowHere', () => ({ default: () => null }));

vi.mock('../../../hooks/useForecast', () => ({ useForecast: vi.fn() }));
// The snow/ice line has its own tests (WinterOutlook.test.tsx)
vi.mock('../../../hooks/useWinterOutlook', () => ({
  useWinterOutlook: () => ({ data: undefined }),
}));
vi.mock('../../../hooks/useAirQuality', () => ({
  useAirQuality: vi.fn(() => ({ data: undefined })),
}));

type ForecastResult = ReturnType<typeof useForecast>;
const forecastMock = vi.mocked(useForecast);

function forecastState(state: { data?: unknown; isLoading?: boolean; error?: unknown }): void {
  forecastMock.mockReturnValue({
    data: undefined,
    isLoading: false,
    error: null,
    ...state,
  } as unknown as ForecastResult);
}

function period(n: number, pop: number | null): PointForecastPeriod {
  return {
    name: `Period ${n}`,
    startTime: `2026-10-16T${String(n).padStart(2, '0')}:00:00Z`,
    endTime: '2026-10-17T06:00:00Z',
    isDaytime: n % 2 === 1,
    temperature: 40 + n,
    temperatureUnit: 'F',
    windSpeed: '5 mph',
    windDirection: 'S',
    icon: null,
    shortForecast: `Forecast ${n}`,
    detailedForecast: '',
    precipChance: pop,
  };
}

afterEach(() => {
  delete window.__xss;
});

describe('AlertDetail', () => {
  it('renders the alert fields', () => {
    render(<AlertDetail alert={makeAlertFeature()} isDark />);
    expect(screen.getByText('Severe')).toBeInTheDocument();
    expect(screen.getByText('Winter Storm Warning')).toBeInTheDocument();
    expect(screen.getByText('Winter Storm Warning until 6 PM')).toBeInTheDocument();
    expect(screen.getByText('Washington; Lamoille')).toBeInTheDocument();
    expect(screen.getByText('Heavy snow expected.')).toBeInTheDocument();
    expect(screen.getByText('Avoid travel.')).toBeInTheDocument();
  });

  it('falls back for missing optional fields', () => {
    const alert = makeAlertFeature({ headline: null, instruction: null });
    delete alert.properties.severity;
    delete alert.properties.description;
    delete alert.properties.effective;
    delete alert.properties.expires;
    const { container } = render(<AlertDetail alert={alert} isDark={false} />);
    expect(screen.getByText('Alert')).toBeInTheDocument();
    expect(container.querySelector('.alert-headline')).toBeNull();
    expect(container.querySelector('.alert-description')).toBeNull();
    expect(container.querySelector('.alert-instruction')).toBeNull();
    expect(screen.getAllByText('Unknown')).toHaveLength(2);
  });

  it.each(['Extreme', 'Moderate', 'Minor'])('renders %s severity', (severity) => {
    render(<AlertDetail alert={makeAlertFeature({ severity })} isDark={false} />);
    expect(screen.getByText(severity)).toBeInTheDocument();
  });

  it('renders hostile strings as text', () => {
    const { container } = render(
      <AlertDetail
        alert={makeAlertFeature({
          event: XSS_PAYLOAD,
          headline: XSS_PAYLOAD,
          areaDesc: XSS_PAYLOAD,
          description: XSS_PAYLOAD,
          instruction: XSS_PAYLOAD,
          severity: XSS_PAYLOAD,
        })}
        isDark={false}
      />,
    );
    expectNoInjectedMarkup(container);
    expectPayloadAsText(container);
  });
});

describe('IncidentDetail', () => {
  it('shows the layer badge, road, details and source (VTL-64)', () => {
    const { container } = render(
      <IncidentDetail
        incident={makeVT511Incident({
          type: 'CLOSURE',
          title: 'Bridge out on VT-100',
          description: 'Detour via VT-17',
          roadName: 'VT-100',
          affectedLanes: 'All lanes closed',
          roadRestrictions: { weight: '72000', width: null },
        })}
        isDark={false}
      />,
    );
    const badge = container.querySelector('.layer-badge') as HTMLElement;
    expect(badge).toHaveTextContent('Road closure');
    expect(badge.style.getPropertyValue('--layer-color')).toBe('#b91c1c');
    expect(screen.getByText('Bridge out on VT-100')).toBeInTheDocument();
    expect(screen.getByText('VT-100')).toBeInTheDocument();
    expect(screen.getByText('Detour via VT-17')).toBeInTheDocument();
    expect(screen.getByText('All lanes closed')).toBeInTheDocument();
    expect(screen.getByText('72,000 lbs')).toBeInTheDocument();
    expect(screen.queryByText('Width limit')).toBeNull();
    expect(screen.getByRole('link', { name: 'New England 511' })).toHaveAttribute(
      'href',
      'https://newengland511.org/',
    );
  });

  it('skips a description that only repeats the title', () => {
    const { container } = render(
      <IncidentDetail
        incident={makeVT511Incident({ title: 'Crash', description: 'Crash' })}
        isDark
      />,
    );
    expect(container.querySelector('.incident-description')).toBeNull();
  });

  it('renders hostile strings as text', () => {
    const { container } = render(
      <IncidentDetail
        incident={makeVT511Incident({
          title: XSS_PAYLOAD,
          description: `${XSS_PAYLOAD} more`,
          roadName: XSS_PAYLOAD,
        })}
        isDark={false}
      />,
    );
    expectNoInjectedMarkup(container);
    expectPayloadAsText(container);
  });
});

describe('StationDetail', () => {
  it('warns when the reading is old (VTL-50)', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-16T15:00:00Z'));
    render(<StationDetail station={makeStation()} isDark={false} />);
    expect(screen.getByRole('note')).toHaveTextContent(
      /^This reading is from 3 hr ago \(as of .+\) and may not reflect current conditions\.$/,
    );
    vi.useRealTimers();
  });

  it('renders all available readings', () => {
    render(<StationDetail station={makeStation()} isDark={false} />);
    expect(screen.getByText('Barre-Montpelier Airport')).toBeInTheDocument();
    expect(screen.getByText('44.2000°N, 72.5600°W')).toBeInTheDocument();
    expect(screen.getByText('Elevation: 1,165 ft')).toBeInTheDocument();
    expect(screen.getByText('45°F')).toBeInTheDocument();
    expect(screen.getByText('10 mph NW')).toBeInTheDocument();
    expect(screen.getByText('70%')).toBeInTheDocument();
    expect(screen.getByText('36°F')).toBeInTheDocument();
    expect(screen.getByText('Cloudy')).toBeInTheDocument();
  });

  it('omits missing readings', () => {
    const base = makeStation();
    const { container } = render(
      <StationDetail
        station={makeStation({
          location: { lat: -10, lng: 20 },
          elevation: null,
          weather: {
            ...base.weather,
            windSpeed: null,
            humidity: null,
            dewpoint: null,
            pressure: null,
          },
        })}
        isDark
      />,
    );
    expect(screen.getByText('10.0000°S, 20.0000°E')).toBeInTheDocument();
    expect(container.querySelector('.station-elevation')).toBeNull();
    expect(container.querySelectorAll('.condition-card')).toHaveLength(1);
  });

  it('renders hostile strings as text', () => {
    const base = makeStation();
    const { container } = render(
      <StationDetail
        station={makeStation({
          name: XSS_PAYLOAD,
          weather: {
            ...base.weather,
            description: XSS_PAYLOAD,
            windSpeed: XSS_PAYLOAD,
            windDirection: XSS_PAYLOAD,
          },
        })}
        isDark={false}
      />,
    );
    expectNoInjectedMarkup(container);
    expectPayloadAsText(container);
  });
});

describe('LocationDetail', () => {
  const coords = { lat: 44.2601, lng: -72.5754 };

  it('names the nearest town and requests the forecast for the point', () => {
    forecastState({ isLoading: true });
    render(<LocationDetail coordinates={coords} isDark={false} />);
    expect(forecastMock).toHaveBeenCalledWith({ lat: coords.lat, lng: coords.lng, enabled: true });
    expect(screen.getByText('Near Montpelier')).toBeInTheDocument();
    expect(screen.getByText('Washington County · 44.2601°N, 72.5754°W')).toBeInTheDocument();
    expect(screen.getByText('Loading forecast…')).toBeInTheDocument();
  });

  it('falls back to coordinates outside Vermont', () => {
    forecastState({ data: { forecast: [] } });
    render(<LocationDetail coordinates={{ lat: 42.36, lng: -71.06 }} isDark={false} />);
    expect(screen.getByText('This spot')).toBeInTheDocument();
    expect(screen.getByText('42.3600°N, 71.0600°W')).toBeInTheDocument();
  });

  it('says when the forecast fails', () => {
    forecastState({ error: new Error('down') });
    render(<LocationDetail coordinates={coords} isDark={false} />);
    expect(screen.getByText(/Couldn't load the forecast/)).toBeInTheDocument();
  });

  it('shows the next four periods with precipitation chances', () => {
    forecastState({
      data: { forecast: Array.from({ length: 8 }, (_, i) => period(i + 1, i === 0 ? 60 : null)) },
    });
    const { container } = render(<LocationDetail coordinates={coords} isDark />);
    expect(container.querySelectorAll('.location-forecast li')).toHaveLength(4);
    expect(screen.getByText('Forecast 1 · 60%')).toBeInTheDocument();
    expect(screen.getByText('Forecast 2')).toBeInTheDocument();
    expect(screen.queryByText('Period 5')).toBeNull();
  });

  it('lists covering alerts and nearby items, and opens them', () => {
    forecastState({ data: { forecast: [] } });
    const onOpen = vi.fn();
    const alert = makeAlertFeature();
    const station = makeRoadWeatherStation();
    render(
      <LocationDetail
        coordinates={coords}
        context={{
          alerts: [alert],
          nearby: [{ kind: 'roadWeather', distanceMi: 0.42, data: station }],
        }}
        onOpen={onOpen}
        isDark={false}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: alert.properties.event }));
    expect(onOpen).toHaveBeenCalledWith({ type: 'alert', data: alert });
    const near = screen.getByRole('button', { name: /Pavement 30°F/ });
    expect(near).toHaveTextContent('0.4 mi');
    fireEvent.click(near);
    expect(onOpen).toHaveBeenCalledWith({ type: 'roadWeather', data: station });
  });

  it('drops the astronomy section for one sunrise/sunset line', () => {
    forecastState({ data: { forecast: [] } });
    const { container } = render(<LocationDetail coordinates={coords} isDark={false} />);
    expect(container.querySelector('.location-sun')?.textContent).toMatch(/AM.*PM/);
    expect(screen.queryByText('Moon Phase')).toBeNull();
  });

  it('renders hostile forecast strings as text', () => {
    forecastState({
      data: { forecast: [{ ...period(1, null), name: XSS_PAYLOAD, shortForecast: XSS_PAYLOAD }] },
    });
    const { container } = render(<LocationDetail coordinates={coords} isDark={false} />);
    expectNoInjectedMarkup(container);
    expectPayloadAsText(container);
  });
});

describe('LocationDetail air quality (VTL-75)', () => {
  const airMock = vi.mocked(useAirQuality);
  const ymd = (offsetDays: number): string =>
    new Date(Date.now() + offsetDays * 86400000).toLocaleDateString('en-CA', {
      timeZone: 'America/New_York',
    });

  it('shows the nearest monitor, guidance when unhealthy, and the next days', () => {
    forecastMock.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: null,
    } as ForecastResult);
    airMock.mockReturnValue({
      data: {
        current: {
          id: 'x',
          name: 'Underhill',
          agency: null,
          lat: 44.53,
          lng: -72.87,
          aqi: 112,
          category: 3,
          pollutant: 'PM2.5',
          readings: [],
          observedAt: '2026-10-26T14:00:00Z',
          distanceMi: 14.6,
        },
        forecast: [
          {
            date: ymd(-1),
            aqi: 30,
            category: 1,
            pollutant: 'OZONE',
            reportingArea: 'N VT',
            actionDay: false,
          },
          {
            date: ymd(0),
            aqi: 105,
            category: 3,
            pollutant: 'PM2.5',
            reportingArea: 'N VT',
            actionDay: true,
          },
          {
            date: ymd(1),
            aqi: null,
            category: 2,
            pollutant: 'PM2.5',
            reportingArea: 'N VT',
            actionDay: false,
          },
        ],
      },
    } as unknown as ReturnType<typeof useAirQuality>);
    render(<LocationDetail coordinates={{ lat: 44.48, lng: -73.21 }} isDark={false} />);

    expect(screen.getByText('Air quality')).toBeInTheDocument();
    expect(screen.getByText('AQI 112')).toBeInTheDocument();
    expect(screen.getByText(/Underhill monitor, 15 mi away/)).toBeInTheDocument();
    expect(screen.getByText(/older adults and children should limit/)).toBeInTheDocument();
    const days = screen.getByRole('list', { name: 'Air quality forecast' });
    // Yesterday's forecast is dropped; a category-only day shows its name
    expect(
      within(days)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([expect.stringMatching(/^TodayAQI 105.*action day$/), 'TomorrowModerate']);
    expect(screen.getByRole('link', { name: 'EPA AirNow' })).toBeInTheDocument();
  });

  it('shows no air quality section when there is none', () => {
    forecastMock.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: null,
    } as ForecastResult);
    airMock.mockReturnValue({ data: undefined } as ReturnType<typeof useAirQuality>);
    render(<LocationDetail coordinates={{ lat: 44.48, lng: -73.21 }} isDark={false} />);
    expect(screen.queryByText('Air quality')).toBeNull();
  });
});
