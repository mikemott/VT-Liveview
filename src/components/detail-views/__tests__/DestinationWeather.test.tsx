import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import DestinationWeather from '../DestinationWeather';

const { forecast } = vi.hoisted(() => ({ forecast: vi.fn() }));
vi.mock('../../../hooks/useForecast', () => ({ useForecast: forecast }));
vi.mock('../CurrentHere', () => ({
  default: () => <p>Current observation</p>,
}));

const destination = { id: 'town:montpelier', name: 'Montpelier', lat: 44.26, lng: -72.58 };

describe('destination weather', () => {
  it('queries the destination and labels the next two forecast periods', () => {
    forecast.mockReturnValue({
      data: {
        forecast: [
          {
            startTime: '2026-12-23T12:00:00Z',
            name: 'Today',
            temperature: 28,
            temperatureUnit: 'F',
            shortForecast: 'Light Snow',
            precipChance: 70,
          },
          {
            startTime: '2026-12-24T00:00:00Z',
            name: 'Tonight',
            temperature: 17,
            temperatureUnit: 'F',
            shortForecast: 'Cloudy',
            precipChance: 0,
          },
        ],
      },
      isLoading: false,
    });
    render(<DestinationWeather destination={destination} />);
    expect(forecast).toHaveBeenCalledWith({
      lat: destination.lat,
      lng: destination.lng,
      enabled: true,
    });
    expect(screen.getByRole('heading')).toHaveTextContent('Destination weather · Montpelier');
    expect(screen.getByText('28°F')).toBeInTheDocument();
    expect(screen.getByText('Light Snow · 70% precip.')).toBeInTheDocument();
    expect(screen.getByText('Tonight')).toBeInTheDocument();
  });

  it('reports unavailable forecast without hiding the current observation', () => {
    forecast.mockReturnValue({ data: undefined, isLoading: false });
    render(<DestinationWeather destination={destination} />);
    expect(screen.getByText('Destination forecast unavailable right now.')).toBeInTheDocument();
    expect(screen.getByText('Current observation')).toBeInTheDocument();
  });
});
