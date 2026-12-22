/**
 * OutageIncidentDetail - individual Green Mountain Power active outage incident
 * with crew status, estimated restoration time, and affected area.
 */
import { ExternalLink } from 'lucide-react';
import type { DetailPanelContent } from '../../types/detailPanel';
import type { OutageIncidentView } from '../../services/powerOutageApi';
import { VT_UTILITY_BY_CODE } from '../../data/vtUtilities';
import { getObservationAge } from '../../utils/observationAge';
import {
  findTownCenter,
  findTownOutage,
  formatEtor,
  formatIncidentStatus,
  formatOutageCount,
  outageLevel,
  outageToneVars,
} from '../../utils/powerOutages';
import { SOURCES } from '../../utils/sourceLinks';
import LayerBadge from './LayerBadge';
import { DetailHeader, DetailSource } from './DetailParts';
import '../../styles/tone.css';
import './DetailViews.css';

interface OutageIncidentDetailProps {
  view: OutageIncidentView;
  onNavigate?: ((content: DetailPanelContent) => void) | undefined;
  isDark: boolean;
}

export default function OutageIncidentDetail({
  view,
  onNavigate,
  isDark,
}: OutageIncidentDetailProps) {
  const { incident, snapshot } = view;
  const level = outageLevel(incident.customersAffected);
  const status = formatIncidentStatus(incident.status);
  const etor = formatEtor(incident.etor);
  const age = getObservationAge(snapshot.summary.updatedAt);
  const gmpMeta = VT_UTILITY_BY_CODE.get('gmp');
  const townOutage = findTownOutage(incident.town, snapshot.towns);

  const locationParts = [
    incident.street,
    incident.county ? `${incident.county} County` : null,
  ].filter(Boolean);

  return (
    <div className={`detail-view outage-detail ${isDark ? 'dark' : ''}`}>
      <LayerBadge layer="powerOutages" label="Power outage · GMP" />
      <DetailHeader
        name={incident.town}
        location={locationParts.length > 0 ? locationParts.join(' · ') : 'Vermont'}
      />

      <div
        className="aq-headline status-tone"
        role="status"
        style={outageToneVars(incident.customersAffected)}
      >
        <span className="aq-headline-text">
          <span className="aq-headline-label">{status ?? `Active outage · ${level.name}`}</span>
          <span className="fire-danger-level">{formatOutageCount(incident.customersAffected)}</span>
        </span>
      </div>

      <div className="detail-section">
        <div className="section-label">Incident details</div>
        <ul className="location-forecast">
          {etor && (
            <li>
              <span className="location-forecast-name">Est. restoration</span>
              <span className="location-forecast-text">{etor}</span>
            </li>
          )}
          {incident.ageMinutes !== null && (
            <li>
              <span className="location-forecast-name">Duration</span>
              <span className="location-forecast-text">
                {incident.ageMinutes < 60
                  ? `${Math.round(incident.ageMinutes)} min`
                  : `${(incident.ageMinutes / 60).toFixed(1)} hr`}
              </span>
            </li>
          )}
          {status && (
            <li>
              <span className="location-forecast-name">Crew status</span>
              <span className="location-forecast-text">{status}</span>
            </li>
          )}
        </ul>
      </div>

      {townOutage && onNavigate && (
        <div className="detail-section">
          <button
            type="button"
            className="location-nearby-item"
            onClick={() => {
              const center = findTownCenter(townOutage.name);
              onNavigate({
                type: 'outageTown',
                data: {
                  id: townOutage.code,
                  name: center?.name ?? townOutage.name,
                  county: center?.county ?? null,
                  lat: center?.lat ?? incident.lat,
                  lng: center?.lng ?? incident.lng,
                  town: townOutage,
                  snapshot,
                },
              });
            }}
          >
            <span className="location-nearby-text">
              <span className="location-nearby-title">
                All outages in {townOutage.name} ({formatOutageCount(townOutage.customersOut)})
              </span>
              <span className="location-nearby-detail">
                Town summary across all serving utilities
              </span>
            </span>
          </button>
        </div>
      )}

      <div className="detail-section">
        <p className="detail-note">
          <a
            href={gmpMeta?.outageUrl ?? SOURCES.gmp.href}
            target="_blank"
            rel="noopener noreferrer"
          >
            Green Mountain Power Outage Center <ExternalLink size={12} aria-hidden="true" />
          </a>
          {gmpMeta?.phone ? ` · Report an outage: ${gmpMeta.phone}` : ''}
        </p>
      </div>

      <DetailSource sources={[SOURCES.gmp, SOURCES.vtOutages]}>
        {age.ago ? `Updated ${age.ago}` : 'Live GMP incident'}
      </DetailSource>
    </div>
  );
}
