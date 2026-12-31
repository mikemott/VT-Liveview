/**
 * HighwaySignDetail - what a VTrans highway message sign says right now
 */
import type { HighwaySign } from '../../services/highwaySignApi';
import { getObservationAge } from '../../utils/observationAge';
import { signRoad } from '../../utils/highwaySigns';
import { SOURCES } from '../../utils/sourceLinks';
import { LIVEVIEW_STATE } from '../../utils/constants';
import LayerBadge from './LayerBadge';
import { DetailHeader, DetailSource } from './DetailParts';
import './DetailViews.css';
import './HighwaySignDetail.css';

interface HighwaySignDetailProps {
  sign: HighwaySign;
  isDark: boolean;
}

export default function HighwaySignDetail({ sign, isDark }: HighwaySignDetailProps) {
  const posted = getObservationAge(sign.postedAt);
  const pages = sign.pages.length;

  return (
    <div className={`detail-view highway-sign-detail ${isDark ? 'dark' : ''}`}>
      <LayerBadge layer="highwaySigns" label="Highway message" />
      <DetailHeader name={sign.name} location={signRoad(sign) || null} />

      {/* Drawn like the sign: one board per page, in the order it cycles */}
      <ol className="sign-pages" aria-label={pages > 1 ? `${pages} pages, shown in turn` : 'Sign'}>
        {sign.pages.map((lines, i) => (
          <li key={i} className="sign-board">
            {lines.map((line, j) => (
              <span key={j} className="sign-line">
                {line}
              </span>
            ))}
          </li>
        ))}
      </ol>

      <DetailSource
        sources={[
          ...(LIVEVIEW_STATE === 'VT' ? [SOURCES.vtrans] : []),
          SOURCES.newEngland511,
          SOURCES.triState,
        ]}
      >
        {posted.ago ? `message posted ${posted.ago} (${posted.asOf})` : null}
      </DetailSource>
    </div>
  );
}
