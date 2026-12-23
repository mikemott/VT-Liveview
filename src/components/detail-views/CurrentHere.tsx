/**
 * CurrentHere - the latest NWS observation near a point, as one line:
 * "23°F Light Snow · wind S 3 mph". Shared by "What's here?" and
 * "Conditions near me".
 */
import { useQuery } from '@tanstack/react-query';
import { fetchCurrentWeather } from '../../services/graphqlClient';
import { roundWeatherCoord } from '../../utils/lastWeather';
import { bothUnits } from '../../utils/temperature';
import { getObservationAge } from '../../utils/observationAge';

export default function CurrentHere({ lat, lng }: { lat: number; lng: number }) {
  const qLat = roundWeatherCoord(lat);
  const qLng = roundWeatherCoord(lng);
  const { data: now, isLoading } = useQuery({
    queryKey: ['currentWeather', qLat, qLng],
    queryFn: () => fetchCurrentWeather(qLat, qLng),
    staleTime: 5 * 60 * 1000,
  });
  if (isLoading) return <p className="detail-note">Loading the latest observation…</p>;
  if (!now || now.temperature === null) return null;
  const temp = bothUnits(now.temperature, now.temperatureUnit).f;
  const wind =
    now.windSpeed && !/^0\b/.test(now.windSpeed)
      ? ` · wind ${[now.windDirection, now.windSpeed].filter(Boolean).join(' ')}`
      : '';
  const age = getObservationAge(now.timestamp).ago;
  return (
    <p className="near-me-weather">
      <span className="near-me-temp">{temp}°F</span> {now.description}
      {wind}
      {(now.stationName || age) && (
        <span className="snow-here-note">
          {' '}
          ({[now.stationName, age].filter(Boolean).join(', ')})
        </span>
      )}
    </p>
  );
}
