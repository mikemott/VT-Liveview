/**
 * How to present a highway message sign.
 */
import type { HighwaySign } from '../services/highwaySignApi';

/** Chain-up requirements */
export const SIGN_CHAINS = /\bCHAIN/i;
/** A road or ramp closed */
export const SIGN_CLOSED = /\bCLOSED\b/i;
/** Winter road messages: "LOW ROAD GRIP", "SLIPPERY", "SLUSH AND SNOW", "ICY SPOTS" */
export const SIGN_WINTER =
  /\bLOW (ROAD )?GRIP\b|\bSLIPPERY\b|\bICY\b|\bICE\b|\bSLUSH\w*|\bSNOW\w*|\bWINTER COND/i;

/** The whole message on one line, pages separated: "LOW ROAD GRIP / REDUCE YOUR SPEED" */
export function signMessage(sign: Pick<HighwaySign, 'pages'>): string {
  return sign.pages.map((lines) => lines.join(' ')).join(' / ');
}

/** "I-91 · Northbound" from the sign's roadway and direction */
export function signRoad(sign: Pick<HighwaySign, 'roadway' | 'direction'>): string {
  return [sign.roadway, sign.direction && `${sign.direction}bound`].filter(Boolean).join(' · ');
}
