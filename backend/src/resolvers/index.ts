/**
 * GraphQL Resolvers
 * Maps GraphQL queries to service functions.
 */

import {
  getCurrentWeather,
  getForecast,
  getHourlyForecast,
  getWinterOutlook,
  getAlerts,
  getMergedAlerts,
  getObservationStations,
} from '../services/noaa.js';
import { getRadarInfo } from '../services/radar.js';
import type { WinterOutlook } from '../services/winterOutlook.js';
import { getHistoricalWeather } from '../services/noaaCDO.js';
import { historicalResolvers } from './historical.js';
import { fetchSkiConditions } from '../services/skiConditions.js';
import {
  fetchCreemeeStands,
  fetchFeaturedStands,
  getCreemeeStandById,
  getCreemeeStandsByTown,
} from '../services/creemee.js';
import { fetchRecreationSites } from '../services/recreationSites.js';
import { fetchBackcountrySites } from '../services/backcountrySites.js';
import { getCampingAreas } from '../services/campingAreas.js';
import { fetchBeachWaterQuality } from '../services/beachWaterQuality.js';
import type {
  WeatherConditions,
  ForecastPeriod,
  Alert,
  MergedAlert,
  RadarInfo,
  ObservationStation,
} from '../types/index.js';

/**
 * GraphQL resolver arguments
 */
interface CurrentWeatherArgs {
  lat: number;
  lon: number;
}

interface ForecastArgs {
  lat: number;
  lon: number;
}

interface AlertsArgs {
  state: string;
}

interface HistoricalDataArgs {
  lat: number;
  lng: number;
}

/**
 * GraphQL resolvers matching schema.graphql
 */
export const resolvers = {
  Query: {
    currentWeather: async (
      _parent: unknown,
      { lat, lon }: CurrentWeatherArgs,
    ): Promise<WeatherConditions> => {
      return await getCurrentWeather(lat, lon);
    },

    forecast: async (_parent: unknown, { lat, lon }: ForecastArgs): Promise<ForecastPeriod[]> => {
      return await getForecast(lat, lon);
    },

    hourlyForecast: async (
      _parent: unknown,
      { lat, lon }: ForecastArgs,
    ): Promise<ForecastPeriod[]> => {
      return await getHourlyForecast(lat, lon);
    },

    winterOutlook: async (_parent: unknown, { lat, lon }: ForecastArgs): Promise<WinterOutlook> => {
      return await getWinterOutlook(lat, lon);
    },

    alerts: async (_parent: unknown, { state }: AlertsArgs): Promise<Alert[]> => {
      return await getAlerts(state);
    },

    mergedAlerts: async (_parent: unknown, { state }: AlertsArgs): Promise<MergedAlert[]> => {
      return await getMergedAlerts(state);
    },

    radarInfo: async (): Promise<RadarInfo> => {
      return await getRadarInfo();
    },

    observationStations: async (): Promise<ObservationStation[]> => {
      return await getObservationStations();
    },

    historicalData: async (_parent: unknown, { lat, lng }: HistoricalDataArgs) => {
      return await getHistoricalWeather(lat, lng);
    },

    skiResorts: async () => {
      return await fetchSkiConditions();
    },

    // Creemee stands queries
    creemeeStands: async () => {
      return await fetchCreemeeStands();
    },

    featuredCreemeeStands: async () => {
      return await fetchFeaturedStands();
    },

    creemeeStandById: async (_parent: unknown, { id }: { id: string }) => {
      return await getCreemeeStandById(id);
    },

    creemeeStandsByTown: async (_parent: unknown, { town }: { town: string }) => {
      return await getCreemeeStandsByTown(town);
    },

    // Beaches query
    beaches: async () => {
      try {
        return await fetchBeachWaterQuality();
      } catch (error) {
        if (process.env.NODE_ENV !== 'production') {
          console.error('GraphQL resolver error (beaches):', error);
        }
        throw new Error('Failed to fetch beach water quality data');
      }
    },

    // Recreation sites query
    recreationSites: async () => {
      try {
        return await fetchRecreationSites();
      } catch (error) {
        if (process.env.NODE_ENV !== 'production') {
          console.error('GraphQL resolver error (recreationSites):', error);
        }
        throw new Error('Failed to fetch recreation sites');
      }
    },

    // Backcountry sites query
    backcountrySites: async () => {
      try {
        return await fetchBackcountrySites();
      } catch (error) {
        if (process.env.NODE_ENV !== 'production') {
          console.error('GraphQL resolver error (backcountrySites):', error);
        }
        throw new Error('Failed to fetch backcountry sites');
      }
    },

    // Camping areas query (grouped sites)
    campingAreas: async (_parent: unknown, args: { minSites?: number; types?: string[] }) => {
      try {
        return await getCampingAreas(args);
      } catch (error) {
        if (process.env.NODE_ENV !== 'production') {
          console.error('GraphQL resolver error (campingAreas):', error);
        }
        throw new Error('Failed to fetch camping areas');
      }
    },

    // Historical database queries
    ...historicalResolvers.Query,
  },
};
