/**
 * SnowHere - snow at a point: what's coming in the next 24 hours, what's on
 * the ground (NOHRSC estimate), and what's been measured nearby in this storm
 * (NWS snowfall reports). Shared by "What's here?" and "Conditions near me".
 */
import { useQuery } from '@tanstack/react-query';
import WinterOutlook from '../WinterOutlook';
import { useWinterOutlook } from '../../hooks/useWinterOutlook';
import { fetchSnowDepth, fetchSnowReports } from '../../services/snowApi';
import { describeDepth, nearestSnowReports } from '../../utils/snowHere';
import { formatMiles } from '../../utils/locationContext';
import { formatDateTime } from '../../utils/formatDateTime';

const vermontTime = (iso: string): string =>
  new Date(iso).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/New_York',
  });

/** Today's reports show the time; older ones the day too */
function whenMeasured(iso: string, now: Date = new Date()): string {
  const day = (d: Date): string => d.toLocaleDateString('en-US', { timeZone: 'America/New_York' });
  return day(new Date(iso)) === day(now) ? vermontTime(iso) : (formatDateTime(iso) ?? '');
}

export default function SnowHere({ lat, lng }: { lat: number; lng: number }) {
  const { data: outlook } = useWinterOutlook(lat, lng);
  const { data: depth } = useQuery({
    queryKey: ['snow', 'depth', lat.toFixed(2), lng.toFixed(2)],
    queryFn: () => fetchSnowDepth(lat, lng),
    staleTime: 30 * 60 * 1000,
    retry: 1,
  });
  const { data: reports } = useQuery({
    queryKey: ['snow', 'reports'],
    queryFn: fetchSnowReports,
    staleTime: 5 * 60 * 1000,
    refetchInterval: 15 * 60 * 1000,
    retry: 1,
  });
  const near = nearestSnowReports(reports ?? [], lat, lng);
  // The snow line above covers expected snow; say so when none is
  const noSnow = outlook && outlook.snowIn < 0.1;
  if (!outlook && !depth && near.length === 0) return null;

  return (
    <div className="detail-section snow-here">
      <div className="section-label">Snow</div>
      <WinterOutlook lat={lat} lng={lng} className="location-winter-outlook" />
      <dl className="detail-rows">
        {noSnow && (
          <div className="detail-row">
            <dt>Next {outlook.hours} hours</dt>
            <dd>No snow expected</dd>
          </div>
        )}
        {depth && depth.depthIn !== null && (
          <div
            className="detail-row"
            title="NOHRSC snow analysis: a model estimate, not a measurement"
          >
            <dt>On the ground</dt>
            <dd>
              {describeDepth(depth.depthIn)}
              {depth.validTime && (
                <span className="snow-here-note"> (estimate, {whenMeasured(depth.validTime)})</span>
              )}
            </dd>
          </div>
        )}
      </dl>
      {near.length > 0 && (
        <>
          <div className="snow-here-subhead">Measured nearby</div>
          <ul className="snow-here-reports">
            {near.map(({ report, place, distanceMi }) => (
              <li key={`${report.lat},${report.lng},${report.observedAt}`}>
                <span className="snow-here-amount">{report.amount}″</span>
                <span className="snow-here-place">
                  {place}
                  <span className="snow-here-note">
                    {' '}
                    · {report.kind === 'storm' ? 'storm total' : '24 h'} ·{' '}
                    {whenMeasured(report.observedAt)}
                  </span>
                </span>
                <span className="location-nearby-distance">{formatMiles(distanceMi)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
