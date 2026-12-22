/**
 * Fetch and cache a traffic-aware driving route between two endpoints.
 */
import { useQuery } from '@tanstack/react-query';
import { fetchDriveRoute, type DriveRouteResponse, type RouteLatLng } from '../services/routeApi';

export function useDriveRoute(from: RouteLatLng | null, to: RouteLatLng | null) {
  const enabled = Boolean(from && to && Math.hypot(from[0] - to[0], from[1] - to[1]) >= 0.0005);
  const fKey = from ? `${from[0].toFixed(4)},${from[1].toFixed(4)}` : '';
  const tKey = to ? `${to[0].toFixed(4)},${to[1].toFixed(4)}` : '';

  return useQuery<DriveRouteResponse>({
    queryKey: ['driveRoute', fKey, tKey],
    queryFn: ({ signal }) => fetchDriveRoute(from!, to!, signal),
    enabled,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
}
