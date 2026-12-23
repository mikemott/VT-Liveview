/**
 * OutageTownDetail - town-level power outage breakdown across all serving
 * Vermont utilities, with GMP incident drill-down and planned maintenance.
 */
import { ExternalLink } from 'lucide-react';
import type { DetailPanelContent } from '../../types/detailPanel';
import type { OutageTownView } from '../../services/powerOutageApi';
import { VT_UTILITY_BY_CODE } from '../../data/vtUtilities';
import { getObservationAge } from '../../utils/observationAge';
import {
  formatEtor,
  formatIncidentStatus,
  formatOutageCount,
  incidentsForTown,
  isUtilityReportStale,
  outageLevel,
  outageToneVars,
  plannedForTown,
} from '../../utils/powerOutages';
import { safeHttpsUrl, SOURCES } from '../../utils/sourceLinks';
import LayerBadge from './LayerBadge';
import { DetailHeader, DetailSource } from './DetailParts';
import '../../styles/tone.css';
import './DetailViews.css';

interface OutageTownDetailProps {
  view: OutageTownView;
  onNavigate?: ((content: DetailPanelContent) => void) | undefined;
  isDark: boolean;
}

export default function OutageTownDetail({ view, onNavigate, isDark }: OutageTownDetailProps) {
  const { town, snapshot } = view;
  const level = outageLevel(town.customersOut);
  const age = getObservationAge(snapshot.summary.updatedAt);
  const gmpIncidents = incidentsForTown(town.name, snapshot.gmpIncidents);
  const planned = plannedForTown(town.name, snapshot.gmpPlanned);
  const utilityByCode = new Map(snapshot.utilities.map((u) => [u.code, u]));

  const sources = [
    SOURCES.vtOutages,
    ...(snapshot.summary.gmpEnriched &&
    (gmpIncidents.length > 0 || town.totalCustomers !== null || planned.length > 0)
      ? [SOURCES.gmp]
      : []),
  ];

  return (
    <div className={`detail-view outage-detail ${isDark ? 'dark' : ''}`}>
      <LayerBadge layer="powerOutages" label="Power outages" />
      <DetailHeader name={view.name} location={view.county ? `${view.county} County` : 'Vermont'} />

      <div
        className="aq-headline status-tone"
        role="status"
        style={outageToneVars(town.customersOut)}
      >
        <span className="aq-headline-text">
          <span className="aq-headline-label">Without power · {level.name}</span>
          <span className="fire-danger-level">{formatOutageCount(town.customersOut)}</span>
        </span>
      </div>

      {town.affectedPercent !== null && town.totalCustomers !== null && (
        <p className="detail-note">
          About {town.affectedPercent}% of {town.totalCustomers.toLocaleString('en-US')} tracked GMP
          customers in {view.name}.
        </p>
      )}

      {town.utilities.length > 0 && (
        <div className="detail-section">
          <div className="section-label">By utility</div>
          <ul className="location-forecast">
            {town.utilities.map((u) => {
              const summary = utilityByCode.get(u.code);
              const meta = VT_UTILITY_BY_CODE.get(u.code);
              const href = safeHttpsUrl(u.url) ?? safeHttpsUrl(meta?.outageUrl);
              const utilAge = summary?.asOfDate ? getObservationAge(summary.asOfDate) : null;
              const stale = summary ? isUtilityReportStale(summary.asOfDate) : false;
              return (
                <li key={u.code}>
                  <span className="location-forecast-name">
                    {href ? (
                      <a href={href} target="_blank" rel="noopener noreferrer">
                        {u.description} <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    ) : (
                      u.description
                    )}
                  </span>
                  <span className="location-forecast-temp">
                    {formatOutageCount(u.customersOut)}
                  </span>
                  {utilAge?.ago && (
                    <span className="location-forecast-text">
                      {stale ? `Last reported ${utilAge.ago}` : `Updated ${utilAge.ago}`}
                      {meta?.phone ? ` · Report: ${meta.phone}` : ''}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {gmpIncidents.length > 0 && (
        <div className="detail-section">
          <div className="section-label">GMP incidents in {view.name}</div>
          <ul className="location-nearby">
            {gmpIncidents.map((inc) => {
              const status = formatIncidentStatus(inc.status);
              const etor = formatEtor(inc.etor);
              return (
                <li key={inc.id}>
                  <button
                    type="button"
                    className="location-nearby-item"
                    onClick={() =>
                      onNavigate?.({
                        type: 'outageIncident',
                        data: {
                          id: inc.id,
                          name: `${inc.town} power outage`,
                          lat: inc.lat,
                          lng: inc.lng,
                          incident: inc,
                          snapshot,
                        },
                      })
                    }
                  >
                    <span className="location-nearby-text">
                      <span className="location-nearby-title">
                        {formatOutageCount(inc.customersAffected)}
                        {inc.street ? ` · ${inc.street}` : ''}
                      </span>
                      <span className="location-nearby-detail">
                        {[status, etor ? `Est. restore ${etor}` : null]
                          .filter(Boolean)
                          .join(' · ') || 'Active GMP incident'}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {planned.length > 0 && (
        <div className="detail-section">
          <div className="section-label">Scheduled maintenance (GMP)</div>
          {planned.map((p) => (
            <p key={p.id} className="detail-note">
              <strong>{p.reason ?? 'Planned outage'}</strong>
              {p.description ? ` — ${p.description}` : ''}
              {p.duration ? ` (${p.duration})` : ''}
              {p.additionalInfo ? ` · ${p.additionalInfo}` : ''}
            </p>
          ))}
        </div>
      )}

      <div className="detail-section">
        <div className="section-label">Statewide right now</div>
        <p className="detail-note">
          {formatOutageCount(snapshot.summary.totalCustomersOut)} out across{' '}
          {snapshot.summary.affectedTowns} Vermont town
          {snapshot.summary.affectedTowns === 1 ? '' : 's'}.
          {snapshot.summary.gmpOutlook ? ` GMP outlook: ${snapshot.summary.gmpOutlook}` : ''}
        </p>
      </div>

      <DetailSource sources={sources}>
        {age.ago ? `Updated ${age.ago}` : 'Live utility reports'}
      </DetailSource>
    </div>
  );
}
