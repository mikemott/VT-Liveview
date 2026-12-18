/**
 * PlowDetail - a VTrans plow truck: where it's heading, when it last reported
 * and how far it has gone in the last hour
 */
import type { PlowTruck } from '../../services/plowApi';
import { getObservationAge } from '../../utils/observationAge';
import { PLOW_QUIET_MINUTES, headingName, minutesSinceReport, trailMiles } from '../../utils/plows';
import { SOURCES } from '../../utils/sourceLinks';
import LayerBadge from './LayerBadge';
import { DetailHeader, DetailRows, DetailSource, DetailStatus } from './DetailParts';
import './DetailViews.css';

interface PlowDetailProps {
  truck: PlowTruck;
  isDark: boolean;
}

export default function PlowDetail({ truck, isDark }: PlowDetailProps) {
  const reported = getObservationAge(truck.reportedAt);
  const quiet = minutesSinceReport(truck) > PLOW_QUIET_MINUTES;
  const heading = headingName(truck.heading);
  const miles = trailMiles(truck.trail);

  const rows: [string, string][] = [];
  if (heading && !quiet) rows.push(['Heading', heading[0]!.toUpperCase() + heading.slice(1)]);
  if (reported.ago) rows.push(['Last report', `${reported.ago} (${reported.asOf})`]);
  if (truck.trail.length > 1) {
    rows.push(['Last hour', `${miles < 10 ? miles.toFixed(1) : Math.round(miles)} miles driven`]);
  }

  return (
    <div className={`detail-view plow-detail ${isDark ? 'dark' : ''}`}>
      <LayerBadge layer="plowTrucks" label="Plow truck" />
      <DetailHeader name={`Truck ${truck.name}`} location="VTrans" />

      {quiet && (
        <DetailStatus tone="neutral">
          No report for a while: parked, between runs or out of signal.
        </DetailStatus>
      )}

      <DetailRows rows={rows} />

      <p className="detail-note">
        The line behind the truck is where it has been in the last hour. Only VTrans trucks with a
        GPS transmitter are shown; town and contractor plows aren&apos;t.
      </p>

      <DetailSource sources={[SOURCES.plowFinder]} />
    </div>
  );
}
