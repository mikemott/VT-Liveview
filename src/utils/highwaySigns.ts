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

/** Explicit numbered roads mentioned by a sign, including common VTrans abbreviations. */
function referencedRoutes(text: string): { system: string; number: string }[] {
  return Array.from(
    text
      .toUpperCase()
      .matchAll(
        /\b(I(?:NTERSTATE)?|U\.?S\.?|VT|VERMONT|RTE?|ROUTE)\s*[-.]?\s*(?:(?:RT|RTE|ROUTE)\.?\s*)?(\d+[A-Z]?)\b/g,
      ),
    ([, prefix, number]) => ({
      system: prefix!.startsWith('I')
        ? 'I'
        : prefix!.startsWith('U')
          ? 'US'
          : prefix === 'VT' || prefix === 'VERMONT'
            ? 'VT'
            : '',
      number: number!,
    }),
  );
}
const SIGN_VISIBILITY = /\b(?:LOW|POOR|REDUCED|ZERO) VISIBILITY\b|\bWHITEOUT\b|\bFREEZING RAIN\b/i;

/**
 * A sign's coordinates locate the sign, not the road segment being described.
 * Closure notices stay informational: 511 reports and seasonal geometry supply
 * closure evidence. Targeted weather/chain messages must name the relevant road;
 * generic local driving warnings still count.
 */
export function routeSignRisk(
  sign: Pick<HighwaySign, 'pages' | 'roadway'>,
  route: string | null = sign.roadway,
): 'bad' | 'warn' | null {
  const text = signMessage(sign);
  if (SIGN_CLOSED.test(text)) return null;
  const mentioned = referencedRoutes(text);
  const relevant = referencedRoutes(route ?? '');
  if (
    mentioned.length > 0 &&
    !mentioned.some((target) =>
      relevant.some(
        (road) =>
          road.number === target.number && (!target.system || road.system === target.system),
      ),
    )
  )
    return null;
  if (SIGN_CHAINS.test(text)) return 'bad';
  return SIGN_WINTER.test(text) || SIGN_VISIBILITY.test(text) ? 'warn' : null;
}
