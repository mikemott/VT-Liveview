/**
 * How to present a highway message sign.
 */
import type { HighwaySign } from '../services/highwaySignApi';

/** The whole message on one line, pages separated: "LOW ROAD GRIP / REDUCE YOUR SPEED" */
export function signMessage(sign: Pick<HighwaySign, 'pages'>): string {
  return sign.pages.map((lines) => lines.join(' ')).join(' / ');
}

/** "I-91 · Northbound" from the sign's roadway and direction */
export function signRoad(sign: Pick<HighwaySign, 'roadway' | 'direction'>): string {
  return [sign.roadway, sign.direction && `${sign.direction}bound`].filter(Boolean).join(' · ');
}
