import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { graphql, http, HttpResponse } from 'msw';
import { server } from '../../../test/msw';
import { createQueryWrapper } from '../../../test/helpers/queryWrapper';
import NearMeDetail from '../NearMeDetail';
import { buildNearMe } from '../../../utils/nearMe';
import {
  makeAlertFeature,
  makeRoadWeatherStation,
  makeVT511Incident,
} from '../../../__fixtures__/components/data';

// The camera strip has its own tests (NearbyCameras.test.tsx)
vi.mock('../NearbyCameras', () => ({
  default: ({ label }: { label: string }) => <div>{label}</div>,
}));

const HERE = { lat: 44.2601, lng: -72.5754 };
const box = {
  type: 'Polygon' as const,
  coordinates: [
    [
      [-72.7, 44.2],
      [-72.4, 44.2],
      [-72.4, 44.35],
      [-72.7, 44.35],
      [-72.7, 44.2],
    ],
  ],
};

function useBackend(): void {
  server.use(
    graphql.query('CurrentWeather', () =>
      HttpResponse.json({
        data: {
          currentWeather: {
            temperature: 27,
            temperatureUnit: 'F',
            description: 'Light Snow',
            windSpeed: '9 mph',
            windDirection: 'NW',
            humidity: 85,
            timestamp: '2026-12-21T15:00:00Z',
            stationName: 'Montpelier',
            icon: null,
          },
        },
      }),
    ),
    graphql.query('Forecast', () => HttpResponse.json({ data: { forecast: [] } })),
    http.get('*/api/plow-trucks', () =>
      HttpResponse.json({
        trucks: [
          {
            id: 'p1',
            name: '17917',
            heading: 90,
            lat: 44.27,
            lng: -72.6,
            reportedAt: new Date().toISOString(),
            trail: [],
          },
        ],
      }),
    ),
  );
}

describe('NearMeDetail', () => {
  it('shows the weather, alerts and your roads, and opens them', async () => {
    useBackend();
    const alert = { ...makeAlertFeature(), geometry: box };
    const station = makeRoadWeatherStation();
    const crash = makeVT511Incident({
      id: 'crash',
      type: 'ACCIDENT',
      title: 'Crash on I-89 SB',
      location: { lat: 44.3, lng: -72.6 },
    });
    const context = buildNearMe(HERE.lat, HERE.lng, {
      alerts: [alert],
      roadWeather: [station],
      cameras: [],
      signs: [],
      incidents: [crash],
      plows: [],
    });
    const onOpen = vi.fn();
    const { wrapper } = createQueryWrapper();
    render(<NearMeDetail coordinates={HERE} context={context} onOpen={onOpen} isDark={false} />, {
      wrapper,
    });

    expect(screen.getByText('Near Montpelier')).toBeInTheDocument();
    expect(await screen.findByText('27°F')).toBeInTheDocument();
    expect(screen.getByText(/Light Snow · wind NW 9 mph/)).toBeInTheDocument();
    expect(screen.getByText('Nearest cameras')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: alert.properties.event }));
    expect(onOpen).toHaveBeenCalledWith({ type: 'alert', data: alert });

    fireEvent.click(screen.getByRole('button', { name: /I-89 Burlington – Montpelier/ }));
    expect(onOpen).toHaveBeenCalledWith({ type: 'corridor', id: 'i89-burlington-montpelier' });
    fireEvent.click(screen.getByRole('button', { name: /Pavement 30°F/ }));
    expect(onOpen).toHaveBeenCalledWith({ type: 'roadWeather', data: station });
    // The road's status names the crash too; the report itself is the last match
    fireEvent.click(screen.getAllByRole('button', { name: /Crash on I-89 SB/ }).at(-1)!);
    expect(onOpen).toHaveBeenCalledWith({ type: 'incident', data: crash });

    // Plows load in the card even with their layer off
    expect(
      await screen.findByRole('button', { name: /1 plow working nearby/ }),
    ).toBeInTheDocument();
  });

  it('says so when nothing is reported on the roads around you', async () => {
    useBackend();
    server.use(http.get('*/api/plow-trucks', () => HttpResponse.json({ trucks: [] })));
    const context = buildNearMe(44.9, -71.6, {
      alerts: [],
      roadWeather: [],
      cameras: [],
      signs: [],
      incidents: [],
      plows: [],
    });
    const { wrapper } = createQueryWrapper();
    render(
      <NearMeDetail coordinates={{ lat: 44.9, lng: -71.6 }} context={context} isDark={false} />,
      { wrapper },
    );
    expect(
      await screen.findByText('Nothing reported on the roads around you.'),
    ).toBeInTheDocument();
  });
});
