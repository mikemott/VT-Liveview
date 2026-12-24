import type { DriveEndpoint } from '../../data/drivePlaces';
import { useForecast } from '../../hooks/useForecast';
import CurrentHere from './CurrentHere';

export default function DestinationWeather({ destination }: { destination: DriveEndpoint }) {
  const { lat, lng, name } = destination;
  const { data, isLoading } = useForecast({ lat, lng, enabled: true });
  const periods = data?.forecast?.slice(0, 2) ?? [];
  return (
    <section className="detail-section" aria-label="Destination weather">
      <h3 className="section-label">Destination weather · {name}</h3>
      <CurrentHere lat={lat} lng={lng} />
      {isLoading ? (
        <p className="detail-note">Loading destination forecast…</p>
      ) : periods.length === 0 ? (
        <p className="detail-note">Destination forecast unavailable right now.</p>
      ) : (
        <ul className="location-forecast">
          {periods.map((period) => (
            <li key={period.startTime}>
              <span className="location-forecast-name">{period.name}</span>
              <span className="location-forecast-temp">
                {period.temperature}°{period.temperatureUnit}
              </span>
              <span className="location-forecast-text">
                {period.shortForecast}
                {period.precipChance !== null && period.precipChance > 0
                  ? ` · ${period.precipChance}% precip.`
                  : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
