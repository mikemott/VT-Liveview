/**
 * One line on the next 24 hours of snow, ice, wind chill and gusts at a point
 * (NWS gridpoint forecast). Shows nothing when the outlook is quiet or the
 * request fails, so it can sit in any panel.
 */
import { AlertTriangle, Snowflake } from 'lucide-react';
import { useWinterOutlook } from '../hooks/useWinterOutlook';
import { describeWinterOutlook } from '../utils/winterOutlook';
import { getObservationAge } from '../utils/observationAge';
import './WinterOutlook.css';

interface WinterOutlookProps {
  lat: number;
  lng: number;
  /** Extra class for where it sits (weather card, detail panel) */
  className?: string;
  as?: 'div' | 'span';
  /** Desktop minimized weather card: lead with the most important hazard. */
  compact?: boolean;
  /** Optional visible location of the forecast (for route reports). */
  contextLabel?: string;
}

export default function WinterOutlook({
  lat,
  lng,
  className = '',
  as: Tag = 'div',
  compact = false,
  contextLabel,
}: WinterOutlookProps) {
  const { data } = useWinterOutlook(lat, lng);
  if (!data) return null;
  const text = describeWinterOutlook(data);
  if (!text) return null;

  const updated = getObservationAge(data.updatedAt);
  const lead = text.headline ?? 'Next 24 hours';
  const Icon = compact ? AlertTriangle : Snowflake;
  return (
    <Tag
      className={`winter-outlook ${className}`}
      role="note"
      title={`National Weather Service forecast for the next ${data.hours} hours${
        updated.ago ? `, updated ${updated.ago}` : ''
      }`}
    >
      <Icon size={14} aria-hidden="true" className="winter-outlook-icon" />
      {compact ? (
        <span>
          <span className="winter-outlook-when">Next {data.hours} h: </span>
          <span className="winter-outlook-headline">
            {text.headline ?? text.details.join(' · ')}
          </span>
        </span>
      ) : (
        <span>
          <span className="winter-outlook-headline">{lead}</span>
          {text.headline && (
            <span className="winter-outlook-when"> in the next {data.hours} h</span>
          )}
          {text.details.length > 0 && (
            <span className="winter-outlook-details">
              {text.headline ? ', ' : ': '}
              {text.details.join(', ')}
            </span>
          )}
          {contextLabel && <span className="winter-outlook-when"> · {contextLabel}</span>}
        </span>
      )}
    </Tag>
  );
}
