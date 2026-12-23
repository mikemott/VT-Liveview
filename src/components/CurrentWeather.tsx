import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  fetchCurrentWeather,
  fetchForecast,
  fetchHourlyForecast,
  type CurrentWeatherData,
  type ForecastPeriodData,
  type HourlyPeriodData,
} from '../services/graphqlClient';
import { Wind, Droplets, ChevronDown, ChevronLeft } from 'lucide-react';
import WeatherIcon from './WeatherIcon';
import WinterOutlook from './WinterOutlook';
import { getWeatherIconName, getWeatherIconFromNOAAUrl } from '../utils/weatherIconMapping';
import { isCurrentlyDaytime } from '../utils/time';
import { useAirQuality } from '../hooks/useAirQuality';
import { aqiShortName, aqiToneVars, pollutantLabel } from '../utils/aqi';
import { useClimateToday } from '../hooks/useClimateToday';
import { compareWithNormal } from '../utils/climate';
import { hourLabel, hoursInPeriod } from '../utils/hourlyForecast';
import { loadLastWeather, roundWeatherCoord, saveLastWeather } from '../utils/lastWeather';
import '../styles/aqi.css';
import { bothUnits } from '../utils/temperature';
import './CurrentWeather.css';

// Default location: Montpelier, VT
const DEFAULT_LAT = 44.2601;
const DEFAULT_LON = -72.5754;

interface CurrentWeatherProps {
  lat?: number;
  lon?: number;
  isDark?: boolean;
  isMobile?: boolean;
  /** Reports the card's bottom edge (offsetTop + height) so alerts below it never overlap */
  onBottomChange?: (bottomPx: number) => void;
}

export default function CurrentWeather({
  lat = DEFAULT_LAT,
  lon = DEFAULT_LON,
  isDark = false,
  isMobile = false,
  onBottomChange,
}: CurrentWeatherProps) {
  // Default to collapsed for better map visibility
  const [isExpanded, setIsExpanded] = useState(false);
  const detailsId = useId();
  // The forecast card showing its hours, by start time: the periods shift as the forecast refreshes
  const [hourlyStart, setHourlyStart] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const summaryRef = useRef<HTMLButtonElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const dayRefs = useRef(new Map<string, HTMLButtonElement>());
  const pendingFocus = useRef<{ day: string } | 'back' | null>(null);

  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el || !onBottomChange) return;
    const report = (): void => {
      onBottomChange(Math.ceil(el.offsetTop + el.offsetHeight));
    };
    report();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(report);
    observer.observe(el);
    return () => observer.disconnect();
  }, [onBottomChange, isExpanded, isMobile]);

  // Switching views removes the activating button. Move focus to the new control
  // and restore it to the originating period when returning to the day cards.
  useLayoutEffect(() => {
    const target = pendingFocus.current;
    pendingFocus.current = null;
    if (!isExpanded || !target) return;
    const button = target === 'back' ? backRef.current : dayRefs.current.get(target.day);
    (button ?? summaryRef.current)?.focus();
  }, [hourlyStart, isExpanded]);

  // About 1 km: a small pan doesn't refetch, and the backend's per-point cache gets hits (VTL-86)
  const qLat = roundWeatherCoord(lat);
  const qLon = roundWeatherCoord(lon);
  // Last good reading for this spot, shown at once on a refresh while the live one loads
  const savedHere = useMemo(() => loadLastWeather(qLat, qLon), [qLat, qLon]);

  const { data, isLoading } = useQuery<CurrentWeatherData | null>({
    queryKey: ['currentWeather', qLat, qLon],
    queryFn: async () => {
      const reading = await fetchCurrentWeather(qLat, qLon);
      if (reading) saveLastWeather(qLat, qLon, reading);
      return reading;
    },
    initialData: () => savedHere?.data,
    initialDataUpdatedAt: () => savedHere?.savedAt,
    staleTime: 5 * 60 * 1000, // 5 minutes
    refetchInterval: 5 * 60 * 1000, // Refetch every 5 minutes
    retry: 2,
    placeholderData: (previousData) => previousData, // Keep previous data during refetch to prevent flashing
  });

  const { data: forecastData } = useQuery<ForecastPeriodData[] | null>({
    queryKey: ['forecast', qLat, qLon],
    queryFn: () => fetchForecast(qLat, qLon),
    staleTime: 15 * 60 * 1000, // 15 minutes (forecast changes less often)
    refetchInterval: 15 * 60 * 1000,
    retry: 2,
    placeholderData: (previousData) => previousData, // Keep previous data during refetch
  });

  // Fetched the first time a forecast card is opened
  const hourlyQuery = useQuery<HourlyPeriodData[]>({
    queryKey: ['forecast', 'hourly', qLat, qLon],
    queryFn: () => fetchHourlyForecast(qLat, qLon),
    enabled: isExpanded && hourlyStart !== null,
    staleTime: 15 * 60 * 1000,
    retry: 1,
  });

  // Air quality is a bonus line: if it fails or isn't configured, it just doesn't show
  const { data: air } = useAirQuality(qLat, qLon);
  const aqNow = air?.current ?? null;

  // Normals and records (VTL-81): also a bonus, hidden if unavailable
  const { data: climate } = useClimateToday(qLat, qLon);

  if (isLoading) {
    return (
      <div ref={cardRef} className={`current-weather loading ${isDark ? 'dark' : ''}`}>
        <div className="weather-skeleton">
          <div className="skeleton-line large" />
          <div className="skeleton-line medium" />
          <div className="skeleton-line small" />
        </div>
      </div>
    );
  }

  // Never present made-up readings as live conditions: if the request failed
  // or returned nothing, say so.
  if (!data) {
    return (
      <div ref={cardRef} className={`current-weather error ${isDark ? 'dark' : ''}`} role="status">
        Weather unavailable right now
      </div>
    );
  }
  const weatherData = data;

  // 3-day forecast = 6 periods (day/night). Omitted entirely if unavailable.
  const forecast = forecastData?.slice(0, 6) ?? [];
  const vsNormal = compareWithNormal(forecast[0], climate);
  const hourlyPeriod = forecast.find((p) => p.startTime === hourlyStart) ?? null;
  const hours = hourlyPeriod ? hoursInPeriod(hourlyQuery.data ?? [], hourlyPeriod) : [];
  const hasNormals =
    climate &&
    (climate.normalHighF !== null ||
      climate.normalLowF !== null ||
      climate.recordHigh !== null ||
      climate.recordLow !== null);
  // "54° / 38°", or whichever half the station has
  const normalText = !climate
    ? null
    : climate.normalHighF !== null && climate.normalLowF !== null
      ? `${climate.normalHighF}° / ${climate.normalLowF}°`
      : climate.normalHighF !== null
        ? `High ${climate.normalHighF}°`
        : climate.normalLowF !== null
          ? `Low ${climate.normalLowF}°`
          : null;

  // Mobile collapsed: ultra-minimal view (just temp + icon)
  const showMinimalView = isMobile && !isExpanded;

  return (
    <div
      ref={cardRef}
      className={`current-weather ${isDark ? 'dark' : ''} ${isExpanded ? 'expanded' : 'collapsed'} ${isMobile ? 'mobile' : ''}`}
    >
      <button
        type="button"
        ref={summaryRef}
        className="weather-summary"
        aria-expanded={isExpanded}
        aria-controls={detailsId}
        onClick={() => {
          if (isExpanded) setHourlyStart(null);
          setIsExpanded(!isExpanded);
        }}
      >
        <span className="sr-only">Weather forecast: </span>
        <span className="weather-main">
          <span className="weather-icon">
            <WeatherIcon
              name={getWeatherIconName(weatherData.description, !isCurrentlyDaytime(lat, lon))}
              size={48}
            />
          </span>
          <span className="weather-info">
            <span className="temperature">
              <span className="temp-value">{weatherData.temperature ?? '--'}</span>
              <span className="temp-unit">°{weatherData.temperatureUnit}</span>
              {/* °C only once the card is opened, so the collapsed card stays clean (VTL-98) */}
              {isExpanded && typeof weatherData.temperature === 'number' && (
                <span className="temp-celsius">
                  {bothUnits(weatherData.temperature, weatherData.temperatureUnit).c}°C
                </span>
              )}
            </span>
            {!showMinimalView && (
              <span className="weather-description">{weatherData.description}</span>
            )}
          </span>
          {!showMinimalView && (
            <span className={`expand-indicator ${isExpanded ? 'expanded' : ''}`} aria-hidden="true">
              <ChevronDown size={18} />
            </span>
          )}
        </span>

        {!showMinimalView && (
          <span className="weather-brief">
            {forecast[0] && !(isExpanded && vsNormal) && (
              <span className="weather-high-low">
                {forecast[0].isDaytime ? 'High' : 'Low tonight'}{' '}
                {Math.round(forecast[0].temperature)}°
              </span>
            )}
            <span className="weather-metrics">
              {weatherData.windSpeed && (
                <>
                  <Wind size={14} aria-hidden="true" />
                  <span>
                    {weatherData.windSpeed} {weatherData.windDirection}
                  </span>
                </>
              )}
              {isExpanded &&
                weatherData.humidity !== null &&
                weatherData.humidity !== undefined && (
                  <>
                    {weatherData.windSpeed && <span className="metric-separator">•</span>}
                    <Droplets size={14} aria-hidden="true" />
                    <span>{Math.round(weatherData.humidity)}%</span>
                  </>
                )}
            </span>
          </span>
        )}

        {/* Snow, ice, wind chill and gusts in the next 24 hours, when there are any */}
        {!showMinimalView && (
          <WinterOutlook
            lat={qLat}
            lng={qLon}
            className="in-weather-card"
            as="span"
            compact={!isExpanded}
          />
        )}

        {/* Today's forecast high (or tonight's low) against the normal (VTL-81) */}
        {isExpanded && vsNormal && (
          <span
            className="weather-normal"
            title={`Normal ${vsNormal.kind} for today: ${vsNormal.normalF}° (${climate?.station.name}, 1991–2020)`}
          >
            {vsNormal.kind === 'high' ? 'High' : 'Low tonight'} {vsNormal.forecastF}°,{' '}
            <span
              className={`weather-normal-diff ${
                vsNormal.text === 'near normal' ? '' : vsNormal.diffF > 0 ? 'warm' : 'cold'
              }`}
            >
              {vsNormal.text}
            </span>
          </span>
        )}

        {/* Air quality (VTL-75): nearest AirNow monitor, last so it doesn't crowd the conditions */}
        {!showMinimalView && aqNow && (isExpanded || aqNow.category >= 3) && (
          <span
            className="weather-aqi"
            title={`${pollutantLabel(aqNow.pollutant)} at the ${aqNow.name} monitor, ${Math.round(aqNow.distanceMi)} mi away (EPA AirNow)`}
          >
            <span className="weather-aqi-badge aqi-tone" style={aqiToneVars(aqNow.category)}>
              AQI {aqNow.aqi}
            </span>
            <span className="weather-aqi-label">{aqiShortName(aqNow.category)}</span>
          </span>
        )}
        {showMinimalView && (
          <span className="expand-indicator" aria-hidden="true">
            <ChevronDown size={20} />
          </span>
        )}
      </button>

      <div id={detailsId} hidden={!isExpanded}>
        {isExpanded && (
          <>
            {/* One period's hours, opened from its card */}
            {hourlyPeriod && (
              <div className="forecast-section">
                <div className="forecast-hourly-header">
                  <button
                    type="button"
                    ref={backRef}
                    className="forecast-back"
                    onClick={() => {
                      pendingFocus.current = { day: hourlyPeriod.startTime };
                      setHourlyStart(null);
                    }}
                    aria-label="Back to the 3-day forecast"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <div className="forecast-title">{hourlyPeriod.name}, hour by hour</div>
                </div>
                {hourlyQuery.isPending ? (
                  <p className="forecast-note">Loading the hourly forecast…</p>
                ) : hours.length === 0 ? (
                  <p className="forecast-note">Hourly forecast unavailable right now</p>
                ) : (
                  <ol className="forecast-hours">
                    {hours.map((hour) => (
                      <li key={hour.startTime} className="forecast-card" title={hour.shortForecast}>
                        <div className="forecast-period-label">{hourLabel(hour.startTime)}</div>
                        <div className="forecast-icon">
                          <WeatherIcon name={getWeatherIconFromNOAAUrl(hour.icon)} size={28} />
                        </div>
                        <div className="forecast-temperature">{Math.round(hour.temperature)}°</div>
                        {/* NOAA rounds small chances to 0–5%: not worth a number */}
                        {hour.precipChance !== null && hour.precipChance >= 10 && (
                          <div
                            className="forecast-precip"
                            aria-label={`${hour.precipChance}% chance of precipitation`}
                          >
                            <Droplets size={10} aria-hidden />
                            {hour.precipChance}%
                          </div>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}

            {/* 3-Day Forecast: each card opens its hours */}
            {!hourlyPeriod && forecast.length > 0 && (
              <div className="forecast-section">
                <div className="forecast-title">Next 3 days</div>
                <div className="forecast-cards">
                  {forecast.map((period) => (
                    <button
                      type="button"
                      key={period.startTime}
                      className="forecast-card"
                      ref={(node) => {
                        if (node) dayRefs.current.set(period.startTime, node);
                        else dayRefs.current.delete(period.startTime);
                      }}
                      onClick={() => {
                        pendingFocus.current = 'back';
                        setHourlyStart(period.startTime);
                      }}
                      aria-label={`${period.name}: ${Math.round(period.temperature)}°, ${period.shortForecast}. Show hour by hour`}
                    >
                      <span className="forecast-period-label">{period.name}</span>
                      <span className="forecast-icon">
                        <WeatherIcon name={getWeatherIconFromNOAAUrl(period.icon)} size={48} />
                      </span>
                      <span className="forecast-temperature">
                        {Math.round(period.temperature)}°
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {hasNormals && (
              <div className="climate-section">
                <div className="climate-header">
                  <div className="forecast-title">Today in {climate.station.name}</div>
                  <div className="climate-subtitle">1991–2020 climate normals</div>
                </div>
                <dl className="climate-rows">
                  {normalText && (
                    <div>
                      <dt>Normal</dt>
                      <dd>{normalText}</dd>
                    </div>
                  )}
                  {climate.recordHigh && (
                    <div>
                      <dt>Record high</dt>
                      <dd>
                        {climate.recordHigh.tempF}° ({climate.recordHigh.year})
                      </dd>
                    </div>
                  )}
                  {climate.recordLow && (
                    <div>
                      <dt>Record low</dt>
                      <dd>
                        {climate.recordLow.tempF}° ({climate.recordLow.year})
                      </dd>
                    </div>
                  )}
                </dl>
              </div>
            )}

            {data?.stationName && <div className="station-name">{data.stationName}</div>}
          </>
        )}
      </div>
    </div>
  );
}
