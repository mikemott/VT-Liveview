import { useId, useState, type CSSProperties } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, ChevronUp } from 'lucide-react';
import { LAYER_STYLES, layerColorVars } from '../../config/layers';
import type { DetailPanelContent } from '../../types/detailPanel';
import { severityColor } from '../../utils/alerts';
import { formatDateTime } from '../../utils/formatDateTime';
import { isFullClosure } from '../../utils/seasonalRoads';
import type { DriveReport } from '../../utils/driveReport';

const PREVIEW_LIMIT = 3;

interface ReportRow {
  id: string;
  priority: number;
  title: string;
  detail: string;
  area?: string;
  style: CSSProperties;
  content: NonNullable<DetailPanelContent>;
}

const ALERT_PRIORITY: Record<string, number> = {
  Extreme: 95,
  Severe: 90,
  Moderate: 55,
  Minor: 20,
};

/** Closures and severe hazards first, regardless of which feed reported them. */
function reportRows(report: DriveReport): ReportRow[] {
  const rows: ReportRow[] = [
    ...report.alerts.map((alert, i): ReportRow => ({
      id: `alert:${alert.properties.id ?? i}`,
      priority: ALERT_PRIORITY[alert.properties.severity ?? ''] ?? 10,
      title: alert.properties.event,
      detail: [
        alert.properties.severity,
        formatDateTime(alert.properties.expires) &&
          `Until ${formatDateTime(alert.properties.expires)}`,
      ]
        .filter(Boolean)
        .join(' · '),
      ...(alert.properties.areaDesc ? { area: alert.properties.areaDesc } : {}),
      style: { borderInlineStart: `3px solid ${severityColor(alert.properties.severity)}` },
      content: { type: 'alert', data: alert },
    })),
    ...report.seasonalWarnings.map(({ road, status }): ReportRow => ({
      id: `seasonal:${road.id}`,
      priority: status.status === 'closed511' || status.status === 'seasonal' ? 100 : 70,
      title: road.name,
      detail: `Seasonal road · ${status.label}`,
      style: layerColorVars('seasonalRoads'),
      content: { type: 'seasonalRoad', data: road, status },
    })),
    ...report.incidents.map((incident): ReportRow => ({
      id: `incident:${incident.id}`,
      priority: isFullClosure(incident)
        ? 100
        : incident.type === 'ACCIDENT'
          ? 90
          : incident.type === 'FLOODING' || incident.type === 'HAZARD'
            ? 80
            : incident.severity === 'MAJOR'
              ? 60
              : 30,
      title: incident.title,
      detail: `${LAYER_STYLES[incident.type].label} · ${incident.roadName}`,
      style: layerColorVars(incident.type),
      content: { type: 'incident', data: incident },
    })),
  ];
  return rows.sort((a, b) => b.priority - a.priority);
}

export default function DriveReports({
  report,
  onOpen,
}: {
  report: DriveReport;
  onOpen?: ((content: DetailPanelContent) => void) | undefined;
}) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const rows = reportRows(report);
  const canExpand = rows.length > PREVIEW_LIMIT;
  const shown = expanded ? rows : rows.slice(0, PREVIEW_LIMIT);
  const hiddenUrgent = rows.slice(PREVIEW_LIMIT).filter(({ priority }) => priority >= 80).length;

  return (
    <section className="detail-section" aria-label="Weather alerts and road reports">
      <h3 className="section-label">Weather alerts &amp; road reports</h3>
      <ul className="corridor-signs" id={listId}>
        {shown.map((row) => (
          <li key={row.id}>
            <button
              type="button"
              className={`location-nearby-item${row.content.type === 'alert' ? ' drive-alert-item' : ''}`}
              style={row.style}
              onClick={() => onOpen?.(row.content)}
              disabled={!onOpen}
            >
              <AlertTriangle size={16} aria-hidden="true" className="location-nearby-icon" />
              <span className="location-nearby-text">
                <span className="location-nearby-title">{row.title}</span>
                <span className="location-nearby-detail">{row.detail}</span>
                {row.area && <span className="location-nearby-detail">{row.area}</span>}
              </span>
              <ChevronRight size={16} aria-hidden="true" className="drive-report-chevron" />
            </button>
          </li>
        ))}
      </ul>
      {canExpand && (
        <button
          type="button"
          className="drive-reports-toggle"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded((open) => !open)}
        >
          <span>
            {expanded ? 'Show fewer reports' : `Show all ${rows.length} reports`}
            {!expanded && hiddenUrgent > 0 && ` · ${hiddenUrgent} more urgent`}
          </span>
          {expanded ? (
            <ChevronUp size={16} aria-hidden="true" />
          ) : (
            <ChevronDown size={16} aria-hidden="true" />
          )}
        </button>
      )}
    </section>
  );
}
