/**
 * Next 24 hours of snow, ice, wind chill and gusts at a point (NWS gridpoint
 * forecast). Rounded to ~1 km like the weather card, so small pans share a
 * request. A failure just hides the line.
 */
import { useQuery } from '@tanstack/react-query';
import { fetchWinterOutlook, type WinterOutlookData } from '../services/graphqlClient';
import { roundWeatherCoord } from '../utils/lastWeather';

const FIFTEEN_MIN = 15 * 60 * 1000;

export function useWinterOutlook(lat: number, lng: number, enabled = true) {
  const qLat = roundWeatherCoord(lat);
  const qLng = roundWeatherCoord(lng);
  return useQuery<WinterOutlookData>({
    queryKey: ['weather', 'winterOutlook', qLat, qLng],
    queryFn: () => fetchWinterOutlook(qLat, qLng),
    enabled,
    staleTime: FIFTEEN_MIN,
    refetchInterval: FIFTEEN_MIN,
    retry: 1,
    placeholderData: (previous) => previous,
  });
}
