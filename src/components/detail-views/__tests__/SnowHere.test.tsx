import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { graphql, http, HttpResponse } from 'msw';
import { server } from '../../../test/msw';
import { createQueryWrapper } from '../../../test/helpers/queryWrapper';
import SnowHere from '../SnowHere';
import CurrentHere from '../CurrentHere';

const HERE = { lat: 44.53, lng: -73.1 };
const today = new Date();
today.setHours(8, 42, 0, 0);

describe('SnowHere', () => {
  it('says no snow is coming, how much is on the ground, and what was measured nearby', async () => {
    server.use(
      http.get('*/api/snow/depth', () =>
        HttpResponse.json({ depthIn: 6.7, validTime: today.toISOString() }),
      ),
      http.get('*/api/snow/reports', () =>
        HttpResponse.json({
          reports: [
            {
              place: '',
              county: 'Chittenden',
              state: 'VT',
              lat: 44.627,
              lng: -73.041,
              amount: 3.6,
              kind: 'storm',
              source: 'NWS Employee',
              observedAt: today.toISOString(),
            },
          ],
        }),
      ),
    );
    const { wrapper } = createQueryWrapper();
    render(<SnowHere {...HERE} />, { wrapper });
    expect(await screen.findByText('No snow expected')).toBeInTheDocument();
    expect(await screen.findByText('About 7″')).toBeInTheDocument();
    expect(await screen.findByText('3.6″')).toBeInTheDocument();
    expect(screen.getByText('Westford')).toBeInTheDocument();
    expect(screen.getByText(/storm total/)).toBeInTheDocument();
  });

  it('leaves the no-snow line to the snow forecast when snow is coming', async () => {
    server.use(
      graphql.query('WinterOutlook', () =>
        HttpResponse.json({
          data: {
            winterOutlook: {
              hours: 24,
              snowIn: 3,
              iceIn: 0,
              snowStart: null,
              snowEnd: null,
              heaviestStart: null,
              heaviestEnd: null,
              minWindChillF: 20,
              maxGustMph: 10,
              updatedAt: null,
            },
          },
        }),
      ),
    );
    const { wrapper } = createQueryWrapper();
    render(<SnowHere {...HERE} />, { wrapper });
    expect(await screen.findByText('About 3″ of snow')).toBeInTheDocument();
    expect(screen.queryByText('No snow expected')).toBeNull();
  });
});

describe('CurrentHere', () => {
  it('shows the latest observation in one line', async () => {
    server.use(
      graphql.query('CurrentWeather', () =>
        HttpResponse.json({
          data: {
            currentWeather: {
              temperature: -5,
              temperatureUnit: 'C',
              description: 'Light Snow',
              windSpeed: '9 mph',
              windDirection: 'NW',
              humidity: 85,
              timestamp: new Date().toISOString(),
              stationName: 'Burlington Airport',
              icon: null,
            },
          },
        }),
      ),
    );
    const { wrapper } = createQueryWrapper();
    render(<CurrentHere {...HERE} />, { wrapper });
    expect(await screen.findByText('23°F')).toBeInTheDocument();
    expect(screen.getByText(/Light Snow · wind NW 9 mph/)).toBeInTheDocument();
    expect(screen.getByText(/Burlington Airport/)).toBeInTheDocument();
  });
});
