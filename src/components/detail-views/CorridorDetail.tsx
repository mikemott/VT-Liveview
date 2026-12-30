/**
 * CorridorDetail - "Check a road": one corridor's reports in one card.
 * What agencies report on the route right now, the coldest pavement and
 * lowest grip, the message signs, alerts, the snow outlook and pictures
 * along the way. Every line comes from a feed; nothing is inferred between
 * stations.
 */
import { AlertTriangle, ChevronLeft, MessageSquareWarning } from 'lucide-react';
import type { DetailPanelContent } from '../../types/detailPanel';
import type { CorridorReport } from '../../utils/corridors';
import type { CorridorKind } from '../../data/corridors';
import type { HighwaySign } from '../../services/highwaySignApi';
import { SIGN_CLOSED, signMessage } from '../../utils/highwaySigns';
import { describeFriction } from '../../utils/roadWeather';
import { getObservationAge } from '../../utils/observationAge';
import { LAYER_STYLES, layerColorVars } from '../../config/layers';
import { SOURCES } from '../../utils/sourceLinks';
import Temp from '../Temp';
import WinterOutlook from '../WinterOutlook';
import { CameraStrip } from './NearbyCameras';
import { DetailRows, DetailSource, DetailStatus } from './DetailParts';
import './DetailViews.css';
import './Corridor.css';

interface CorridorDetailProps {
  report: CorridorReport;
  onOpen?: ((content: DetailPanelContent) => void) | undefined;
  isDark: boolean;
}

const TONE = { bad: 'bad', warn: 'warn', ok: 'neutral' } as const;
const KIND_NAME: Record<CorridorKind, string> = {
  interstate: 'Interstate',
  highway: 'Highway',
  pass: 'Mountain pass',
};

/** One entry per message: the same words often run on five signs in a row */
function groupSigns(signs: HighwaySign[]): { text: string; signs: HighwaySign[] }[] {
  const groups = new Map<string, HighwaySign[]>();
  for (const sign of signs) {
    const text = signMessage(sign);
    groups.set(text, [...(groups.get(text) ?? []), sign]);
  }
  return [...groups].map(([text, list]) => ({ text, signs: list }));
}

export default function CorridorDetail({ report, onOpen, isDark }: CorridorDetailProps) {
  const { corridor, status, coldest, lowestGrip } = report;
  const coldestAge = coldest ? getObservationAge(coldest.observedAt) : null;

  return (
    <div className={`detail-view corridor-detail ${isDark ? 'dark' : ''}`}>
      {onOpen && (
        <button type="button" className="corridor-back" onClick={() => onOpen({ type: 'drive' })}>
          <ChevronLeft size={14} aria-hidden="true" /> Check a drive
        </button>
      )}
      <div className="corridor-heading">
        <span className="corridor-route">{corridor.route}</span>
        <span className="station-name">{corridor.name}</span>
      </div>
      <div className="station-location">
        {[KIND_NAME[corridor.kind], corridor.note].filter(Boolean).join(' · ')}
      </div>

      <DetailStatus tone={TONE[status.tone]}>{status.headline}</DetailStatus>
      {status.reasons.length > 0 && (
        <ul className="corridor-reasons">
          {status.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}

      {report.stations.length > 0 && (
        <DetailRows
          rows={[
            [
              'Coldest pavement',
              coldest && coldest.pavementTempC !== null ? (
                <>
                  <Temp value={coldest.pavementTempC} unit="C" /> at {coldest.name}
                  {coldestAge?.isStale ? ' (old reading)' : ''}
                </>
              ) : null,
            ],
            [
              'Lowest grip',
              lowestGrip && lowestGrip.friction !== null
                ? `${lowestGrip.friction.toFixed(2)} (${describeFriction(lowestGrip.friction)}) at ${lowestGrip.name}`
                : null,
            ],
            ['Road weather stations', `${report.stations.length} on this stretch`],
          ]}
        />
      )}

      <WinterOutlook
        lat={report.forecastPoint.lat}
        lng={report.forecastPoint.lng}
        className="location-winter-outlook corridor-outlook"
      />

      {report.signs.length > 0 && (
        <section className="detail-section" aria-label="Highway messages">
          <div className="section-label">Highway messages</div>
          <ul className="corridor-signs">
            {groupSigns(report.signs).map(({ text, signs }) => (
              <li key={text}>
                <button
                  type="button"
                  className="location-nearby-item"
                  style={layerColorVars('highwaySigns')}
                  onClick={() => onOpen?.({ type: 'highwaySign', data: signs[0]! })}
                  disabled={!onOpen}
                >
                  <MessageSquareWarning
                    size={16}
                    aria-hidden="true"
                    className="location-nearby-icon"
                  />
                  <span className="location-nearby-text">
                    <span className="location-nearby-title corridor-sign-text">{text}</span>
                    <span className="location-nearby-detail">
                      {signs.length > 1 ? `${signs.length} signs: ` : ''}
                      {signs.map((s) => s.name).join(', ')}
                    </span>
                    {SIGN_CLOSED.test(text) && (
                      <span className="location-nearby-detail">
                        Informational closure notice · location not verified by sign
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(report.incidents.length > 0 || report.alerts.length > 0) && (
        <section className="detail-section" aria-label="Reports">
          <div className="section-label">Reports</div>
          <ul className="corridor-signs">
            {report.alerts.map((a, i) => (
              <li key={a.properties.id ?? `alert-${i}`}>
                <button
                  type="button"
                  className="location-alert"
                  onClick={() => onOpen?.({ type: 'alert', data: a })}
                  disabled={!onOpen}
                >
                  <AlertTriangle size={16} aria-hidden="true" />
                  <span>{a.properties.event}</span>
                </button>
              </li>
            ))}
            {report.incidents.map((i) => (
              <li key={i.id}>
                <button
                  type="button"
                  className="location-nearby-item"
                  style={layerColorVars(i.type)}
                  onClick={() => onOpen?.({ type: 'incident', data: i })}
                  disabled={!onOpen}
                >
                  <AlertTriangle size={16} aria-hidden="true" className="location-nearby-icon" />
                  <span className="location-nearby-text">
                    <span className="location-nearby-title">{i.title}</span>
                    <span className="location-nearby-detail">
                      {LAYER_STYLES[i.type].label} · {i.roadName}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <CameraStrip
        label="Cameras along the way"
        items={report.cameras.map(({ camera, views }) => ({ camera, views }))}
        onOpen={
          onOpen &&
          ((camera, views) =>
            onOpen({ type: 'camera', data: camera, ...(views.length ? { views } : {}) }))
        }
      />

      {report.unavailable.length > 0 && (
        <p className="detail-note">
          Not loaded right now: {report.unavailable.join(' and ')}. This card may be missing
          reports.
        </p>
      )}
      <p className="detail-note">
        Shows what agencies report at their sensors, signs and cameras. Conditions between them can
        be worse, especially on bridges, in shade and at elevation.
      </p>

      <DetailSource
        sources={[SOURCES.vtrans, SOURCES.newEngland511, SOURCES.triState, SOURCES.nws]}
      />
    </div>
  );
}
