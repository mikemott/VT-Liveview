/**
 * SkiDetail - a ski area's conditions from skivermont.com (VTL-64), with its
 * base-area camera (VTL-87)
 */
import { Route } from 'lucide-react';
import { layerColorVars } from '../../config/layers';
import { endpointFromPlace, findDrivePlace } from '../../data/drivePlaces';
import { SKI_AREAS } from '../../data/skiAreas';
import type { DetailPanelContent } from '../../types/detailPanel';
import type { SkiResort } from '../../services/skiApi';
import Temp from '../Temp';
import LayerBadge from './LayerBadge';
import { formatDateTime } from '../../utils/formatDateTime';
import { DetailHeader, DetailRows, DetailSource, DetailStatus } from './DetailParts';
import { isSkiReporting } from '../../utils/skiStatus';
import NearbyCameras from './NearbyCameras';
import SkiWebcam from './SkiWebcam';
import { useSkiWebcams } from '../../hooks/useSkiWebcams';
import { safeHttpsUrl, SOURCES } from '../../utils/sourceLinks';
import './DetailViews.css';

interface SkiDetailProps {
  resort: SkiResort;
  onNavigate?: ((content: DetailPanelContent) => void) | undefined;
  isDark: boolean;
}

const inches = (v: number | null): string | null => (v === null ? null : `${v}"`);

/** Upstream occasionally reports 0" season total even when recent snowfall is > 0" */
function seasonSnowfall(resort: SkiResort): number | null {
  if (resort.snowfallCumulative === null) return null;
  if (
    resort.snowfallCumulative === 0 &&
    ((resort.lastSnowfall ?? 0) > 0 || (resort.snowfall24hr ?? 0) > 0)
  ) {
    return null;
  }
  return resort.snowfallCumulative;
}

export default function SkiDetail({ resort, onNavigate, isDark }: SkiDetailProps) {
  const reporting = isSkiReporting(resort);
  const tone = resort.color === 'green' ? 'good' : resort.color === 'yellow' ? 'warn' : 'bad';
  const updated = formatDateTime(resort.lastUpdated);
  // Shared query with SkiWebcam: credit the resort's camera page when there is one
  const { data: webcams } = useSkiWebcams();
  const camPage = safeHttpsUrl(webcams?.resorts[resort.id]?.page);
  const skiPlace = findDrivePlace(`ski:${resort.id}`);
  const hasSkiPage = SKI_AREAS.some((a) => a.id === resort.id);
  const driveTarget = skiPlace
    ? endpointFromPlace(skiPlace)
    : Number.isFinite(resort.latitude) && Number.isFinite(resort.longitude)
      ? {
          id: `ski:${resort.id}`,
          name: resort.name,
          lat: resort.latitude,
          lng: resort.longitude,
        }
      : null;

  return (
    <div className={`detail-view ski-detail ${isDark ? 'dark' : ''}`}>
      <LayerBadge layer="skiResorts" label="Ski area" />
      {resort.logoUrl && (
        <img className="ski-detail-logo" src={resort.logoUrl} alt="" loading="lazy" />
      )}
      <DetailHeader name={resort.name} />
      <SkiWebcam resortId={resort.id} resortName={resort.name} />

      {reporting ? (
        <>
          <DetailStatus tone={tone}>
            {tone === 'good'
              ? 'Good conditions'
              : tone === 'warn'
                ? 'Decent conditions'
                : 'Limited conditions'}
          </DetailStatus>
          <DetailRows
            rows={[
              ['Fresh snow (24 h)', inches(resort.snowfall24hr)],
              ['Base depth', inches(resort.baseDepth)],
              ['Last snowfall', inches(resort.lastSnowfall)],
              ['Season snowfall', inches(seasonSnowfall(resort))],
              [
                'Trails open',
                resort.trailsTotal > 1 || resort.trailsOpen > 0
                  ? `${resort.trailsOpen} / ${resort.trailsTotal}`
                  : null,
              ],
              [
                'Lifts open',
                resort.liftsTotal > 1 || resort.liftsOpen > 0
                  ? `${resort.liftsOpen} / ${resort.liftsTotal}`
                  : null,
              ],
              [
                'Temperature',
                resort.tempCurrent === null ? null : <Temp value={resort.tempCurrent} />,
              ],
            ]}
          />
        </>
      ) : (
        <DetailStatus tone="neutral">
          Not reporting conditions yet
          <span className="detail-status-note">Check the resort's website for opening dates.</span>
        </DetailStatus>
      )}

      {driveTarget && onNavigate && (
        <section className="detail-section" aria-label="Road to the mountain">
          <div className="section-label">Getting there</div>
          <button
            type="button"
            className="location-nearby-item"
            style={layerColorVars('roadWeather')}
            onClick={() => onNavigate({ type: 'drive', to: driveTarget })}
          >
            <Route size={16} aria-hidden="true" className="location-nearby-icon" />
            <span className="location-nearby-text">
              <span className="location-nearby-title">Check drive to {resort.name}</span>
              <span className="location-nearby-detail">
                Drive time, road temps, alerts and cameras along your route
              </span>
            </span>
          </button>
        </section>
      )}

      {driveTarget && (
        <NearbyCameras
          lat={driveTarget.lat}
          lng={driveTarget.lng}
          label="Highway cameras nearby"
          onOpen={
            onNavigate &&
            ((camera, views) =>
              onNavigate({ type: 'camera', data: camera, ...(views.length ? { views } : {}) }))
          }
        />
      )}

      {hasSkiPage && (
        <p className="detail-note corridor-page-link">
          <a href={`/ski/${resort.id}`}>Full {resort.name} report page</a>, handy to bookmark or
          share.
        </p>
      )}

      <DetailSource
        sources={[
          SOURCES.skiVermont,
          ...(camPage ? [{ name: `${resort.name} webcams`, href: camPage }] : []),
        ]}
      >
        {updated ? `updated ${updated}` : null}
      </DetailSource>
    </div>
  );
}
