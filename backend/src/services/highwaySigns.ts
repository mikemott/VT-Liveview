/**
 * VTrans highway message signs (DMS) from the NE Compass C2C portal.
 *
 * dmsData (~80 KB) lists ~108 roadside signs. Only signs that are online and
 * showing something are kept: chain-up rules for trucks, low-grip warnings,
 * closures. A blank sign carries only formatting tags.
 *
 * Messages use NTCIP 1203 MULTI markup: [np] starts a new page, [nl] a new
 * line, and tags like [jl3] (justification) or [pt30o0] (page timing) only
 * affect layout, so they are dropped.
 */
import {
  cachedLoader,
  compassBounds,
  decodeXml,
  easternWallTimeToIso,
  fetchC2C,
  inCompassBounds,
  micro,
  tag,
  type CompassNetwork,
} from './c2c.js';

/** Signs change when operators post a message; match the road weather refresh */
const TTL_MS = 2 * 60 * 1000;

export interface HighwaySign {
  id: string;
  /** e.g. "I-91 NB MM 0 - Guilford" */
  name: string;
  lat: number;
  lng: number;
  roadway: string | null;
  direction: string | null;
  /** What the sign shows, page by page, line by line */
  pages: string[][];
  /** ISO time the current message was posted (UTC), or null if unparseable */
  postedAt: string | null;
}

/** MULTI markup → pages of non-empty lines. */
export function parseMulti(message: string): string[][] {
  return message
    .split(/\[np\]/i)
    .map((page) =>
      page
        .split(/\[nl\d*\]/i)
        .map((line) =>
          line
            .replace(/\[[^\]]*\]/g, '')
            .replace(/\s+/g, ' ')
            .trim(),
        )
        .filter(Boolean),
    )
    .filter((lines) => lines.length > 0);
}

/**
 * "2026-12-16T17:26:41" → ISO string. The digits are Vermont wall-clock time
 * (verified: polls stamped 17:53 were fetched at 22:55 UTC during EST).
 */
export function parsePostedAt(value: string | null): string | null {
  const m = value ? /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/.exec(value) : null;
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m;
  return easternWallTimeToIso(+y!, +mo!, +d!, +h!, +mi!, +s!);
}

export function parseDmsData(xml: string, network: CompassNetwork = 'Vermont'): HighwaySign[] {
  compassBounds(network);
  const signs: HighwaySign[] = [];
  for (const m of xml.matchAll(/<dms id="([^"]+)"[^>]*>([\s\S]*?)<\/dms>/g)) {
    const [, rawId, body] = m;
    if (!rawId || body === undefined) continue;
    // Offline signs keep showing their last message in the feed
    if (tag(body, 'status') !== 'Device Online') continue;
    const lat = micro(tag(body, 'lat'));
    const lng = micro(tag(body, 'lon'));
    if (lat === null || lng === null || !inCompassBounds(lat, lng, network)) continue;
    // tag() unescapes, so "&amp;" in a message arrives as "&"
    const pages = parseMulti(tag(body, 'message') ?? '');
    if (pages.length === 0) continue;
    signs.push({
      id: decodeXml(rawId),
      name: tag(body, 'name') ?? decodeXml(rawId),
      lat,
      lng,
      roadway: tag(body, 'roadway'),
      direction: tag(body, 'direction'),
      pages,
      postedAt: network === 'Vermont' ? parsePostedAt(tag(body, 'lastMessageTimestamp')) : null,
    });
  }
  return signs;
}

export function createHighwaySignService(userAgent: string, network: CompassNetwork = 'Vermont') {
  compassBounds(network);
  const signs = cachedLoader(
    TTL_MS,
    async () => parseDmsData(await fetchC2C('dmsData', userAgent, network), network),
    network === 'Vermont',
  );
  return {
    getSigns: () => signs.get(),
    /** For tests. */
    reset: () => signs.reset(),
  };
}
